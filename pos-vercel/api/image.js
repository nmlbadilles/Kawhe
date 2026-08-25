const { head } = require('@vercel/blob');
const { TOKEN } = require('./_lib/blobDb');

// Only ever serve files we ourselves uploaded under these prefixes —
// this keeps the endpoint from being usable as an open file proxy.
const ALLOWED_PREFIXES = ['settings/', 'receipts/'];

module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    res.status(405).send('Method not allowed');
    return;
  }

  const pathname = req.query && req.query.path;
  if (!pathname || typeof pathname !== 'string') {
    res.status(400).send('Missing path');
    return;
  }

  const isAllowed = ALLOWED_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  if (!isAllowed) {
    res.status(403).send('Not allowed');
    return;
  }

  try {
    const meta = await head(pathname, { token: TOKEN });
    const blobRes = await fetch(meta.url, {
      headers: { Authorization: `Bearer ${TOKEN}` },
    });
    if (!blobRes.ok) {
      res.status(404).send('Not found');
      return;
    }

    const buffer = Buffer.from(await blobRes.arrayBuffer());
    res.setHeader('Content-Type', meta.contentType || 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.status(200).send(buffer);
  } catch (err) {
    res.status(404).send('Not found');
  }
};
