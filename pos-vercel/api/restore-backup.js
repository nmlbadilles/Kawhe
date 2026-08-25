const { mutate, defaultState } = require('./_lib/blobDb');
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

  const data = body || {};

  try {
    const { state } = await mutate((s) => {
      const base = defaultState();
      s.items = Array.isArray(data.items) ? data.items : base.items;
      s.sales = Array.isArray(data.sales) ? data.sales : base.sales;
      s.materials = Array.isArray(data.materials) ? data.materials : base.materials;
      s.settings = Array.isArray(data.settings) ? data.settings : base.settings;
      s.nextIds = {
        items: Math.max(base.nextIds.items, ...s.items.map((i) => (i.id || 0) + 1), 1),
        sales: Math.max(base.nextIds.sales, ...s.sales.map((i) => (i.id || 0) + 1), 1),
        materials: Math.max(base.nextIds.materials, ...s.materials.map((i) => (i.id || 0) + 1), 1),
      };
    });

    res.status(200).json({ state });
  } catch (err) {
    res.status(500).json({ error: 'Restore failed', details: String(err && err.message ? err.message : err) });
  }
};
