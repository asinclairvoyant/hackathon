const { HttpError } = require('./http');

function normalizeText(value, { trim = true } = {}) {
  const text = value == null ? '' : String(value);
  return trim ? text.trim() : text;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function createValidation() {
  const errors = {};

  return {
    add(field, valid, message) {
      if (!valid && errors[field] === undefined) errors[field] = message;
      return valid;
    },
    hasErrors() {
      return Object.keys(errors).length > 0;
    },
    errors() {
      return { ...errors };
    },
    assert() {
      if (this.hasErrors()) throw new HttpError(400, 'Invalid input', this.errors());
    },
  };
}

function parsePositiveInteger(value) {
  const text = normalizeText(value);
  if (!/^[1-9]\d*$/.test(text)) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) ? number : null;
}

module.exports = { normalizeText, isPlainObject, createValidation, parsePositiveInteger };
