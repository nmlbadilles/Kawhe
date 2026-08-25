const { mutate } = require('./_lib/blobDb');

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L to avoid confusion

function generateCode(length = 6) {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  let body = req.body;
  if (!body || typeof body === 'string') {
    try { body = JSON.parse(body || '{}'); } catch { body = {}; }
  }

  const { order, cartLines } = body || {};

  if (!order || typeof order !== 'object' || !Array.isArray(cartLines) || cartLines.length === 0) {
    res.status(400).json({ error: 'Invalid order payload' });
    return;
  }

  try {
    const { state, result } = await mutate((s) => {
      if (!Array.isArray(s.items)) s.items = [];
      if (!Array.isArray(s.materials)) s.materials = [];
      if (!Array.isArray(s.orders)) s.orders = [];
      if (!s.nextIds) s.nextIds = {};
      if (!s.nextIds.orders) s.nextIds.orders = 1;

      // Deduct recipe materials for every item in the order, same as a POS checkout.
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

      // Make sure the order code is actually unique among existing orders.
      let orderCode = generateCode();
      let attempts = 0;
      while (s.orders.some((o) => o.orderCode === orderCode) && attempts < 10) {
        orderCode = generateCode();
        attempts++;
      }

      const now = new Date().toISOString();
      const newOrder = {
        ...order,
        id: s.nextIds.orders++,
        orderCode,
        status: 'pending',
        customerName: String(order.customerName || '').trim().slice(0, 80),
        notes: String(order.notes || '').trim().slice(0, 300),
        createdAt: now,
        updatedAt: now,
      };
      s.orders.push(newOrder);

      return { id: newOrder.id, orderCode: newOrder.orderCode };
    });

    res.status(200).json({ state, orderId: result.id, orderCode: result.orderCode });
  } catch (err) {
    res.status(500).json({ error: 'Could not place order', details: String(err && err.message ? err.message : err) });
  }
};
