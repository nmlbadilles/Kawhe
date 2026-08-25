const { mutate } = require('./_lib/blobDb');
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

  const { saleId, reason } = body || {};
  if (!saleId) {
    res.status(400).json({ error: 'Missing saleId' });
    return;
  }

  try {
    const { state, result } = await mutate((s) => {
      const sale = (s.sales || []).find((sl) => sl.id === saleId);
      if (!sale) throw new Error('Sale not found');
      if (sale.voided) return sale.id; // already voided, nothing to do

      sale.voided = true;
      sale.voidReason = reason || '';
      sale.voidedAt = new Date().toISOString();

      // Give back any recipe materials this sale used.
      for (const line of sale.items) {
        const item = (s.items || []).find((i) => i.id === line.itemId);
        if (!item || !Array.isArray(item.recipe)) continue;

        for (const ing of item.recipe) {
          const material = (s.materials || []).find((m) => m.id === ing.materialId);
          if (!material) continue;
          const used = (ing.qtyPerUnit || 0) * (line.qty || 0);
          material.stock = (material.stock || 0) + used;
        }
      }

      return sale.id;
    });

    res.status(200).json({ state, saleId: result });
  } catch (err) {
    res.status(500).json({ error: 'Void failed', details: String(err && err.message ? err.message : err) });
  }
};
