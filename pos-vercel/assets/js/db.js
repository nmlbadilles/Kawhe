/* ============================================================
   POS DATA LAYER (v2 — shared, server-side)
   Previously this used IndexedDB, which meant every browser/device
   had its own separate copy of the data. Now all reads/writes go
   through small Vercel serverless functions (/api/*) that store a
   single shared JSON database in Vercel Blob storage — so every
   device sees the same items, sales, and materials.

   Function names are kept the same as the old IndexedDB version
   (dbGetAll, dbAdd, dbPut, dbDelete, getSetting, etc.) so the rest
   of the app (pos.js, admin.js, materials.js, reports.js) barely
   had to change.
   ============================================================ */

// Short-lived cache so a burst of reads on the same page (e.g. loading
// several settings in a row) doesn't trigger a separate network request
// each time. Any write immediately refreshes this cache from the
// server's response, and it naturally resets on every page navigation,
// so other devices' changes show up within a couple of seconds.
let _stateCache = null;
let _stateCacheAt = 0;
const STATE_CACHE_MS = 2000;

async function getState() {
  const now = Date.now();
  if (_stateCache && (now - _stateCacheAt) < STATE_CACHE_MS) {
    return _stateCache;
  }
  const res = await fetch('/api/state', { cache: 'no-store' });
  if (!res.ok) throw new Error('Failed to load data from the server.');
  _stateCache = await res.json();
  _stateCacheAt = Date.now();
  return _stateCache;
}

function setCachedState(state) {
  _stateCache = state;
  _stateCacheAt = Date.now();
}

// Generic CRUD helpers ------------------------------------------------
// (mirrors the old IndexedDB dbGetAll/dbGet/dbAdd/dbPut/dbDelete/dbClear)

async function dbGetAll(storeName) {
  const state = await getState();
  return state[storeName] || [];
}

async function dbGet(storeName, idOrKey) {
  const state = await getState();
  const keyField = storeName === 'settings' ? 'key' : 'id';
  return (state[storeName] || []).find((r) => r[keyField] === idOrKey) || null;
}

async function _mutateRequest(store, action, payload) {
  const res = await fetch('/api/mutate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ store, action, ...payload }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed.');
  setCachedState(data.state);
  return data.result;
}

async function dbAdd(storeName, record) {
  return _mutateRequest(storeName, 'add', { record });
}

async function dbPut(storeName, record) {
  return _mutateRequest(storeName, 'put', { record });
}

async function dbPutMany(storeName, records) {
  return _mutateRequest(storeName, 'putMany', { records });
}

async function dbDelete(storeName, idOrKey) {
  return _mutateRequest(storeName, 'delete', { id: idOrKey });
}

async function dbClear(storeName) {
  return _mutateRequest(storeName, 'clear', {});
}

// Settings helpers ------------------------------------------------------

async function getSetting(key, fallback = null) {
  const rec = await dbGet('settings', key);
  return rec ? rec.value : fallback;
}

async function setSetting(key, value) {
  await dbPut('settings', { key, value });
}

// Seed sample items on first run -----------------------------------------

async function seedItemsIfEmpty() {
  const items = await dbGetAll('items');
  if (items.length > 0) return;

  const samples = [
    { name: 'Bottled Water', category: 'Beverages', price: 20, sku: 'BEV-001', active: true },
    { name: 'Coffee (Hot)', category: 'Beverages', price: 55, sku: 'BEV-002', active: true },
    { name: 'Iced Tea', category: 'Beverages', price: 45, sku: 'BEV-003', active: true },
    { name: 'Cheeseburger', category: 'Food', price: 120, sku: 'FOOD-001', active: true },
    { name: 'Fries (Regular)', category: 'Food', price: 60, sku: 'FOOD-002', active: true },
    { name: 'Chicken Sandwich', category: 'Food', price: 110, sku: 'FOOD-003', active: true },
    { name: 'Chocolate Cookie', category: 'Snacks', price: 35, sku: 'SNK-001', active: true },
    { name: 'Potato Chips', category: 'Snacks', price: 40, sku: 'SNK-002', active: true },
  ];

  for (const s of samples) {
    await dbAdd('items', s);
  }
}

// Checkout / void — atomic server-side operations ------------------------
// (creates the sale AND deducts/restores recipe materials in one request,
// so two devices checking out at the same moment can't silently clobber
// each other's stock updates)

async function performCheckout(sale, cartLines) {
  const res = await fetch('/api/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sale, cartLines }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Checkout failed.');
  setCachedState(data.state);
  return data.saleId;
}

async function performVoidSale(saleId, reason) {
  const res = await fetch('/api/void-sale', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ saleId, reason }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Void failed.');
  setCachedState(data.state);
  return data.saleId;
}

// Materials / recipe helpers ----------------------------------------------

async function getLowStockMaterials() {
  const materials = await dbGetAll('materials');
  return materials.filter((m) => (m.stock ?? 0) <= (m.lowStockThreshold ?? 0) && (m.lowStockThreshold ?? 0) > 0);
}

// Image upload helpers (receipt photos + GCash QR) ------------------------
// Images are resized/compressed client-side before upload so phone-camera
// photos stay well under the request size limit and upload quickly.

function resizeImageFile(file, maxDim = 1280, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const reader = new FileReader();
    reader.onload = () => { img.src = reader.result; };
    reader.onerror = reject;
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width > height) { height = Math.round(height * (maxDim / width)); width = maxDim; }
        else { width = Math.round(width * (maxDim / height)); height = maxDim; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function saveReceiptPhoto(file, filename) {
  const dataBase64 = await resizeImageFile(file);
  const res = await fetch('/api/upload-receipt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataBase64, filename: filename || file.name, contentType: 'image/jpeg' }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Photo upload failed.');
  return data.url;
}

async function uploadQrImage(file) {
  const dataBase64 = await resizeImageFile(file, 800, 0.85);
  const res = await fetch('/api/upload-qr', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataBase64, contentType: 'image/jpeg' }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'QR image upload failed.');
  return data.url;
}

async function getReceiptPhotoURL(saleId) {
  const state = await getState();
  const sale = (state.sales || []).find((s) => s.id === saleId);
  return sale ? sale.receiptUrl || null : null;
}

// Full database export / import (backup) -----------------------------------

async function exportFullDatabase() {
  _stateCacheAt = 0; // force a fresh read so the export is up to date
  const state = await getState();
  return { exportedAt: new Date().toISOString(), ...state };
}

async function importFullDatabase(data) {
  const res = await fetch('/api/restore-backup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || 'Restore failed.');
  setCachedState(result.state);
}

// Download helpers (unchanged, purely client-side) --------------------------

function downloadJSON(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function downloadCSV(rows, filename) {
  const csv = rows.map(r => r.map(cell => {
    const s = String(cell ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }).join(',')).join('\r\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function todayDateOnly(d = new Date()) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}
