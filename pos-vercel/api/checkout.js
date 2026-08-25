const { mutate } = require('./_lib/blobDb');

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  let body = req.body;
  if (!body || typeof body === 'string') {
    try { body = JSON.parse(body || '{}'); } catch { body = {}; }
  }

  const { sale, cartLines } = body || {};

  if (!sale || typeof sale !== 'object' || !Array.isArray(cartLines)) {
    res.status(400).json({ error: 'Invalid checkout payload' });
    return;
  }

  try {
    const { state, result } = await mutate((s) => {
      if (!Array.isArray(s.sales)) s.sales = [];
      if (!Array.isArray(s.materials)) s.materials = [];
      if (!Array.isArray(s.items)) s.items = [];
      if (!s.nextIds) s.nextIds = {};
      if (!s.nextIds.sales) s.nextIds.sales = 1;

      const newSale = { ...sale, id: s.nextIds.sales++, closed: false, voided: false };
      s.sales.push(newSale);

      // Deduct recipe materials for every item in the cart.
      for (const line of cartLines) {
        const item = s.items.find((i) => i.id === line.itemId);
        if (!item || !Array.isArray(item.recipe)) continue;

        for (const ing of item.recipe) {
          const material = s.materials.find((m) => m.id === ing.materialId);
          if (!material) continue;
          const used = (ing.qtyPerUnit || 0) * (line.qty || 0);
          material.stock = Math.max(0, (material.stock || 0) - used);
        }
      }

      return newSale.id;
    });

    res.status(200).json({ state, saleId: result });
  } catch (err) {
    res.status(500).json({ error: 'Checkout failed', details: String(err && err.message ? err.message : err) });
  }
};
