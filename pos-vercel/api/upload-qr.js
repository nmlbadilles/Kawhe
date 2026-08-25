const { put } = require('@vercel/blob');
const { TOKEN } = require('./_lib/blobDb');
const { verifyToken, parseCookies } = require('./_lib/auth');

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const cookies = parseCookies(req.headers.cookie);
  if (!verifyToken(cookies.pos_admin)) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }

  let body = req.body;
  if (!body || typeof body === 'string') {
    try { body = JSON.parse(body || '{}'); } catch { body = {}; }
  }

  const { dataBase64, contentType } = body || {};
  if (!dataBase64) {
    res.status(400).json({ error: 'Missing image data' });
    return;
  }

  try {
    const base64 = String(dataBase64).split(',').pop();
    const buffer = Buffer.from(base64, 'base64');

    const blob = await put('settings/gcash-qr.jpg', buffer, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: contentType || 'image/jpeg',
      token: TOKEN,
    });

    res.status(200).json({ url: `/api/image?path=${encodeURIComponent(blob.pathname)}` });
  } catch (err) {
    console.error('upload-qr failed:', err);
    res.status(500).json({
      error: 'Upload failed',
      details: String(err && err.message ? err.message : err),
      errorName: err && err.name,
      errorConstructor: err && err.constructor && err.constructor.name,
    });
  }
};
