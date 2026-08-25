const { mutate } = require('./_lib/blobDb');
const { verifyToken, parseCookies } = require('./_lib/auth');

// Which field identifies a record within each store.
const KEY_FIELD = { items: 'id', sales: 'id', materials: 'id', settings: 'key', orders: 'id' };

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

  const { store, action, record, records, id } = body || {};
  const keyField = KEY_FIELD[store];

  if (!keyField) {
    res.status(400).json({ error: `Unknown store: ${store}` });
    return;
  }
  if (!['add', 'put', 'putMany', 'delete', 'clear'].includes(action)) {
    res.status(400).json({ error: `Unknown action: ${action}` });
    return;
  }

  try {
    const { state, result } = await mutate((s) => {
      if (!Array.isArray(s[store])) s[store] = [];

      if (action === 'add') {
        const rec = { ...record };
        if (keyField === 'id') {
          if (!s.nextIds) s.nextIds = {};
          if (!s.nextIds[store]) s.nextIds[store] = 1;
          rec.id = s.nextIds[store]++;
        }
        s[store].push(rec);
        return rec[keyField];
      }

      if (action === 'put') {
        const idx = s[store].findIndex((r) => r[keyField] === record[keyField]);
        if (idx >= 0) s[store][idx] = record;
        else s[store].push(record);
        return record[keyField];
      }

      if (action === 'putMany') {
        // Upserts several records in ONE read-modify-write cycle, so a batch
        // of related saves (e.g. all the Payment Settings fields at once)
        // can't partially clobber each other across separate requests.
        const list = Array.isArray(records) ? records : [];
        for (const rec of list) {
          const idx = s[store].findIndex((r) => r[keyField] === rec[keyField]);
          if (idx >= 0) s[store][idx] = rec;
          else s[store].push(rec);
        }
        return list.map((r) => r[keyField]);
      }

      if (action === 'delete') {
        s[store] = s[store].filter((r) => r[keyField] !== id);
        return id;
      }

      if (action === 'clear') {
        s[store] = [];
        return null;
      }

      return null;
    });

    res.status(200).json({ state, result });
  } catch (err) {
    res.status(500).json({ error: 'Mutation failed', details: String(err && err.message ? err.message : err) });
  }
};
