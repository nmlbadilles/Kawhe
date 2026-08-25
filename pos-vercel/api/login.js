const { createToken } = require('./_lib/auth');

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  let body = req.body;
  if (!body || typeof body === 'string') {
    try { body = JSON.parse(body || '{}'); } catch { body = {}; }
  }

  const { username, password } = body || {};

  // Hardcoded credentials (used if env vars aren't set in Vercel).
  // Change these to your real username/password before deploying.
  const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'kawhe';
  const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Kiaora26!';

  if (username === ADMIN_USERNAME && password === ADMIN_PASSWORD) {
    const token = createToken(8); // 8 hour session
    res.setHeader(
      'Set-Cookie',
      `pos_admin=${encodeURIComponent(token)}; HttpOnly; Path=/; Max-Age=${8 * 60 * 60}; SameSite=Lax; Secure`
    );
    res.status(200).json({ ok: true });
  } else {
    res.status(401).json({ ok: false, error: 'Invalid username or password' });
  }
};
