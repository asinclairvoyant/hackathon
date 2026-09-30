const { parsePositiveInteger } = require('./validation');

function pagination(query = {}, { defaultSize = 20, maxSize = 100 } = {}) {
  const page = parsePositiveInteger(query.page) || 1;
  const requestedSize = parsePositiveInteger(query.pageSize) || defaultSize;
  const pageSize = Math.min(requestedSize, maxSize);
  return { page, pageSize, offset: (page - 1) * pageSize };
}

module.exports = { pagination };
