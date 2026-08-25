const { readState } = require('./_lib/blobDb');

module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const code = req.query && req.query.code;
  if (!code || typeof code !== 'string') {
    res.status(400).json({ error: 'Missing order code' });
    return;
  }

  try {
    const { state } = await readState();
    const order = (state.orders || []).find(
      (o) => o.orderCode && o.orderCode.toUpperCase() === code.toUpperCase()
    );

    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    // Only return the fields a customer needs — not the whole database.
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      orderCode: order.orderCode,
      status: order.status,
      items: order.items,
      subtotal: order.subtotal,
      tax: order.tax,
      total: order.total,
      customerName: order.customerName,
      notes: order.notes,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to look up order', details: String(err && err.message ? err.message : err) });
  }
};
