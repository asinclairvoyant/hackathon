class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.details = details;
  }
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
    ? error.status
    : 500;
  if (status >= 500) console.error('Request failed:', error);

  const body = {
    code: status,
    message: status >= 500 ? 'Internal server error' : error.message,
  };
  if (status < 500 && error.details !== undefined) body.errors = error.details;
  return res.status(status).json(body);
}

module.exports = { HttpError, asyncRoute, errorHandler };
