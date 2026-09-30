const { HttpError } = require('./http');

async function assertAllowed(decide, { actor, action, resource }) {
  if (typeof decide !== 'function') {
    throw new TypeError('An authorization decision function is required');
  }
  const allowed = await decide({ actor, action, resource });
  if (!allowed) throw new HttpError(403, 'Forbidden');
}

module.exports = { assertAllowed };
