const { put } = require('@vercel/blob');
const { TOKEN } = require('./_lib/blobDb');

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  let body = req.body;
  if (!body || typeof body === 'string') {
    try { body = JSON.parse(body || '{}'); } catch { body = {}; }
  }

  const { dataBase64, filename, contentType } = body || {};
  if (!dataBase64) {
    res.status(400).json({ error: 'Missing image data' });
    return;
  }

  try {
    const base64 = String(dataBase64).split(',').pop();
    const buffer = Buffer.from(base64, 'base64');
    const safeName = (filename || 'receipt.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');
    const pathname = `receipts/${Date.now()}-${safeName}`;

    const blob = await put(pathname, buffer, {
      access: 'private',
      addRandomSuffix: true,
      contentType: contentType || 'image/jpeg',
      token: TOKEN,
    });

    res.status(200).json({ url: `/api/image?path=${encodeURIComponent(blob.pathname)}` });
  } catch (err) {
    console.error('upload-receipt failed:', err);
    res.status(500).json({
      error: 'Upload failed',
      details: String(err && err.message ? err.message : err),
      errorName: err && err.name,
      errorConstructor: err && err.constructor && err.constructor.name,
    });
  }
};
