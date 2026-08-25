const { readState } = require('./_lib/blobDb');

module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const { state } = await readState();
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(state);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load data', details: String(err && err.message ? err.message : err) });
  }
};
