const crypto = require('crypto');

// Set ADMIN_SECRET as a Vercel environment variable if you can.
// If not, replace the fallback string below with your own long random
// value (e.g. output of: openssl rand -hex 32) before deploying —
// don't leave this as a guessable default on a public deployment.
const SECRET = process.env.ADMIN_SECRET || 'REPLACE_THIS_WITH_YOUR_OWN_RANDOM_STRING';

function sign(value) {
  return crypto.createHmac('sha256', SECRET).update(value).digest('hex');
}

function safeEqual(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createToken(hours = 8) {
  const expires = Date.now() + hours * 60 * 60 * 1000;
  const payload = String(expires);
  const sig = sign(payload);
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = sign(payload);
  if (!safeEqual(sig, expectedSig)) return false;
  const expires = parseInt(payload, 10);
  if (Number.isNaN(expires) || Date.now() > expires) return false;
  return true;
}

function parseCookies(header) {
  const cookies = {};
  if (!header) return cookies;
  header.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx === -1) return;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    cookies[k] = decodeURIComponent(v);
  });
  return cookies;
}

module.exports = { createToken, verifyToken, parseCookies };
