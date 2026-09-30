function readCookies(header = '') {
  const cookies = {};
  for (const part of String(header).split(';')) {
    const separator = part.indexOf('=');
    if (separator < 1) continue;
    const name = part.slice(0, separator).trim();
    if (!name) continue;
    const rawValue = part.slice(separator + 1).trim();
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }
  return cookies;
}

function cookieHeader(name, value, { maxAge, secure = false, sameSite = 'Lax' } = {}) {
  if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name)) {
    throw new TypeError('Invalid cookie name');
  }
  if (!['Strict', 'Lax', 'None'].includes(sameSite)) {
    throw new TypeError('Invalid SameSite value');
  }
  const parts = [`${name}=${encodeURIComponent(String(value))}`, 'Path=/', 'HttpOnly', `SameSite=${sameSite}`];
  if (secure) parts.push('Secure');
  if (Number.isInteger(maxAge) && maxAge >= 0) parts.push(`Max-Age=${maxAge}`);
  return parts.join('; ');
}

module.exports = { readCookies, cookieHeader };
