const { HttpError } = require('./http');

async function assertAllowed(decide, { actor, action, resource }) {
  if (typeof decide !== 'function') {
    throw new TypeError('An authorization decision function is required');
  }
  const allowed = await decide({ actor, action, resource });
  if (!allowed) throw new HttpError(403, 'Forbidden');
}

async function allowedActions(decide, { actor, resource, actions }) {
  if (typeof decide !== 'function') {
    throw new TypeError('An authorization decision function is required');
  }
  if (!Array.isArray(actions) || actions.some((action) => typeof action !== 'string' || !action)) {
    throw new TypeError('Actions must be an array of nonempty strings');
  }

  const result = Object.create(null);
  for (const action of actions) {
    result[action] = Boolean(await decide({ actor, action, resource }));
  }
  return result;
}

module.exports = { assertAllowed, allowedActions };
