function normalizeEmail(value = '') {
  return String(value).trim().toLowerCase();
}

function isEmail(value = '') {
  return /^\S+@\S+\.\S+$/.test(String(value));
}

function validPrice(value) {
  const price = Number(value);
  return Number.isInteger(price) && price >= 20 && price <= 500;
}

function validDuration(value) {
  const duration = Number(value);
  return Number.isInteger(duration) && duration >= 15 && duration <= 180;
}

function parseTags(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((tag) => String(tag).trim().slice(0, 30)).filter(Boolean))].slice(0, 8);
}

function isHttpsUrl(value = '') {
  try {
    return new URL(String(value)).protocol === 'https:';
  } catch {
    return false;
  }
}

function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

module.exports = { normalizeEmail, isEmail, validPrice, validDuration, parseTags, isHttpsUrl, detectImageType };
