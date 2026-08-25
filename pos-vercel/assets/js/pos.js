/* POS Terminal logic */

let allItems = [];
let cart = []; // { itemId, name, price, qty }

const fmt = (n) => `${CURRENCY_SYMBOL}${Number(n).toFixed(2)}`;

async function initPOS() {
  await seedItemsIfEmpty();
  allItems = (await dbGetAll('items')).filter(i => i.active !== false);
  populateCategoryFilter();
  renderItemsGrid();

  document.getElementById('itemSearch').addEventListener('input', renderItemsGrid);
  document.getElementById('categoryFilter').addEventListener('change', renderItemsGrid);
  document.getElementById('clearCartBtn').addEventListener('click', clearCart);
  document.getElementById('checkoutBtn').addEventListener('click', openPaymentMethodModal);
  document.getElementById('tenderedInput').addEventListener('input', updateChange);
  document.getElementById('closeReceiptBtn').addEventListener('click', () => {
    document.getElementById('receiptModal').classList.add('hidden');
    clearCart();
  });

  // Payment method step
  document.getElementById('cancelPaymentMethodBtn').addEventListener('click', () => {
    document.getElementById('paymentMethodModal').classList.add('hidden');
  });
  document.getElementById('chooseCashBtn').addEventListener('click', openCashModal);
  document.getElementById('chooseQrBtn').addEventListener('click', openQrModal);

  // Cash step
  document.getElementById('backFromCashBtn').addEventListener('click', () => {
    document.getElementById('cashPaymentModal').classList.add('hidden');
    openPaymentMethodModal();
  });
  document.getElementById('confirmCashBtn').addEventListener('click', confirmCashPayment);

  // QR step
  document.getElementById('backFromQrBtn').addEventListener('click', () => {
    document.getElementById('qrPaymentModal').classList.add('hidden');
    openPaymentMethodModal();
  });
  document.getElementById('qrPaidOkBtn').addEventListener('click', () => {
    document.getElementById('qrPaymentModal').classList.add('hidden');
    openReceiptCaptureModal();
  });

  // Receipt capture step
  document.getElementById('backFromReceiptBtn').addEventListener('click', () => {
    document.getElementById('receiptCaptureModal').classList.add('hidden');
    openQrModal();
  });
  document.getElementById('receiptCameraInput').addEventListener('change', handleReceiptFileSelected);
  document.getElementById('receiptUploadInput').addEventListener('change', handleReceiptFileSelected);
  document.getElementById('confirmQrPaymentBtn').addEventListener('click', confirmQrPayment);

  document.getElementById('taxRateLabel').textContent = (TAX_RATE * 100).toFixed(0);
}

function populateCategoryFilter() {
  const cats = [...new Set(allItems.map(i => i.category).filter(Boolean))];
  const sel = document.getElementById('categoryFilter');
  cats.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c;
    opt.textContent = c;
    sel.appendChild(opt);
  });
}

function renderItemsGrid() {
  const search = document.getElementById('itemSearch').value.toLowerCase();
  const cat = document.getElementById('categoryFilter').value;
  const grid = document.getElementById('itemsGrid');

  const filtered = allItems.filter(i => {
    const matchesSearch = i.name.toLowerCase().includes(search) || (i.sku || '').toLowerCase().includes(search);
    const matchesCat = !cat || i.category === cat;
    return matchesSearch && matchesCat;
  });

  if (filtered.length === 0) {
    grid.innerHTML = '<p class="muted">No items found.</p>';
    return;
  }

  grid.innerHTML = '';
  filtered.forEach(item => {
    const card = document.createElement('button');
    card.className = 'item-card';
    card.innerHTML = `
      <div class="item-name">${escapeHTML(item.name)}</div>
      <div class="item-price">${fmt(item.price)}</div>
      <div class="item-cat">${escapeHTML(item.category || '')}</div>
    `;
    card.addEventListener('click', () => addToCart(item));
    grid.appendChild(card);
  });
}

function addToCart(item) {
  const existing = cart.find(c => c.itemId === item.id);
  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({ itemId: item.id, name: item.name, price: item.price, qty: 1 });
  }
  renderCart();
}

function changeQty(itemId, delta) {
  const line = cart.find(c => c.itemId === itemId);
  if (!line) return;
  line.qty += delta;
  if (line.qty <= 0) {
    cart = cart.filter(c => c.itemId !== itemId);
  }
  renderCart();
}

function removeLine(itemId) {
  cart = cart.filter(c => c.itemId !== itemId);
  renderCart();
}

function clearCart() {
  cart = [];
  pendingReceiptFile = null;
  document.getElementById('tenderedInput').value = '';
  renderCart();
}

function renderCart() {
  const container = document.getElementById('cartItems');
  if (cart.length === 0) {
    container.innerHTML = '<p class="muted">Cart is empty</p>';
  } else {
    container.innerHTML = '';
    cart.forEach(line => {
      const row = document.createElement('div');
      row.className = 'cart-line';
      row.innerHTML = `
        <div class="cart-line-name">${escapeHTML(line.name)}</div>
        <div class="cart-line-qty">
          <button class="qty-btn" data-action="dec">-</button>
          <span>${line.qty}</span>
          <button class="qty-btn" data-action="inc">+</button>
        </div>
        <div class="cart-line-total">${fmt(line.price * line.qty)}</div>
        <button class="remove-btn" title="Remove">&times;</button>
      `;
      row.querySelector('[data-action="dec"]').addEventListener('click', () => changeQty(line.itemId, -1));
      row.querySelector('[data-action="inc"]').addEventListener('click', () => changeQty(line.itemId, 1));
      row.querySelector('.remove-btn').addEventListener('click', () => removeLine(line.itemId));
      container.appendChild(row);
    });
  }

  const subtotal = cart.reduce((s, l) => s + l.price * l.qty, 0);
  const tax = subtotal * TAX_RATE;
  const total = subtotal + tax;

  document.getElementById('subtotalVal').textContent = fmt(subtotal);
  document.getElementById('taxVal').textContent = fmt(tax);
  document.getElementById('totalVal').textContent = fmt(total);
  updateChange();
}

function updateChange() {
  const subtotal = cart.reduce((s, l) => s + l.price * l.qty, 0);
  const total = subtotal * (1 + TAX_RATE);
  const tendered = parseFloat(document.getElementById('tenderedInput').value) || 0;
  const change = tendered - total;
  document.getElementById('changeVal').textContent = fmt(change > 0 ? change : 0);
}

let pendingReceiptFile = null;
let qrCodeInstance = null;

function computeTotals() {
  const subtotal = cart.reduce((s, l) => s + l.price * l.qty, 0);
  const tax = subtotal * TAX_RATE;
  const total = subtotal + tax;
  return { subtotal, tax, total };
}

// ---- Step 1: payment method ----

function openPaymentMethodModal() {
  if (cart.length === 0) {
    alert('Cart is empty.');
    return;
  }
  const { total } = computeTotals();
  document.getElementById('pmTotalLabel').textContent = fmt(total);
  document.getElementById('paymentMethodModal').classList.remove('hidden');
}

// ---- Step 2a: cash ----

function openCashModal() {
  document.getElementById('paymentMethodModal').classList.add('hidden');
  const { total } = computeTotals();
  document.getElementById('cashTotalLabel').textContent = fmt(total);
  document.getElementById('tenderedInput').value = '';
  updateChange();
  document.getElementById('cashPaymentModal').classList.remove('hidden');
  document.getElementById('tenderedInput').focus();
}

async function confirmCashPayment() {
  const { subtotal, tax, total } = computeTotals();
  const tendered = parseFloat(document.getElementById('tenderedInput').value) || 0;

  if (tendered < total) {
    if (!confirm('Cash tendered is less than total. Record as sale anyway?')) return;
  }

  const sale = await buildSaleRecord({
    subtotal, tax, total,
    paymentMethod: 'cash',
    tendered,
    change: tendered - total,
  });

  const cartLines = cart.map(l => ({ itemId: l.itemId, qty: l.qty }));
  let id;
  try {
    id = await performCheckout(sale, cartLines);
  } catch (err) {
    alert('Could not record the sale: ' + err.message);
    return;
  }

  document.getElementById('cashPaymentModal').classList.add('hidden');
  showReceipt(id, sale);
}

// ---- Step 2b: QR / GCash ----

async function openQrModal() {
  document.getElementById('paymentMethodModal').classList.add('hidden');
  const { total } = computeTotals();
  document.getElementById('qrTotalLabel').textContent = fmt(total);

  const qrImage = await getSetting('gcashQrImage', null);
  const gcashName = await getSetting('gcashName', '');
  const gcashNumber = await getSetting('gcashNumber', '');

  document.getElementById('qrAccountLabel').textContent =
    gcashName || gcashNumber ? `Pay to: ${gcashName}${gcashNumber ? ' — ' + gcashNumber : ''}` : '';

  const wrap = document.getElementById('qrImageWrap');
  wrap.innerHTML = '';

  if (qrImage) {
    // Store's real uploaded merchant QR (from the GCash app)
    const img = document.createElement('img');
    img.src = qrImage;
    img.className = 'qr-uploaded-image';
    wrap.appendChild(img);
  } else {
    // No merchant QR uploaded yet — generate a fallback reference QR
    // (not a real scannable GCash payment QR, just a readable reference).
    const rawText = `Pay ${fmt(total)} to ${gcashName || STORE_NAME}${gcashNumber ? ' (' + gcashNumber + ')' : ''}`;
    const qrText = rawText.length > 100 ? rawText.slice(0, 100) : rawText;

    if (typeof QRCode !== 'undefined') {
      const qrOptions = { text: qrText, width: 220, height: 220, typeNumber: 10 };
      if (QRCode.CorrectLevel && QRCode.CorrectLevel.L !== undefined) {
        qrOptions.correctLevel = QRCode.CorrectLevel.L;
      }
      try {
        new QRCode(wrap, qrOptions);
        const note = document.createElement('p');
        note.className = 'muted';
        note.style.marginTop = '8px';
        note.textContent = 'No merchant QR uploaded yet — showing a reference code. Upload your real GCash QR in Admin → Payment Settings.';
        wrap.appendChild(note);
      } catch (err) {
        console.error('Reference QR generation failed:', err);
        wrap.innerHTML = '<p class="muted">Upload a GCash QR image in Admin → Payment Settings to display it here.</p>';
      }
    } else {
      wrap.innerHTML = '<p class="muted">Upload a GCash QR image in Admin → Payment Settings to display it here.</p>';
    }
  }

  document.getElementById('qrPaymentModal').classList.remove('hidden');
}

// ---- Step 3: receipt photo capture ----

function openReceiptCaptureModal() {
  pendingReceiptFile = null;
  document.getElementById('receiptPreviewWrap').style.display = 'none';
  document.getElementById('receiptPreviewImg').src = '';
  document.getElementById('confirmQrPaymentBtn').disabled = true;
  document.getElementById('receiptCameraInput').value = '';
  document.getElementById('receiptUploadInput').value = '';
  document.getElementById('receiptCaptureModal').classList.remove('hidden');
}

function handleReceiptFileSelected(e) {
  const file = e.target.files[0];
  if (!file) return;
  pendingReceiptFile = file;

  const reader = new FileReader();
  reader.onload = () => {
    document.getElementById('receiptPreviewImg').src = reader.result;
    document.getElementById('receiptPreviewWrap').style.display = 'block';
    document.getElementById('confirmQrPaymentBtn').disabled = false;
  };
  reader.readAsDataURL(file);
}

async function confirmQrPayment() {
  if (!pendingReceiptFile) {
    alert('Please attach a photo of the GCash receipt first.');
    return;
  }

  const btn = document.getElementById('confirmQrPaymentBtn');
  btn.disabled = true;
  btn.textContent = 'Uploading...';

  let receiptUrl;
  try {
    receiptUrl = await saveReceiptPhoto(pendingReceiptFile, pendingReceiptFile.name);
  } catch (err) {
    alert('Could not upload the receipt photo: ' + err.message);
    btn.disabled = false;
    btn.textContent = 'Confirm Payment';
    return;
  }

  const { subtotal, tax, total } = computeTotals();

  const sale = await buildSaleRecord({
    subtotal, tax, total,
    paymentMethod: 'qr',
    tendered: total,
    change: 0,
  });
  sale.receiptUrl = receiptUrl;

  const cartLines = cart.map(l => ({ itemId: l.itemId, qty: l.qty }));
  let id;
  try {
    id = await performCheckout(sale, cartLines);
  } catch (err) {
    alert('Could not record the sale: ' + err.message);
    btn.disabled = false;
    btn.textContent = 'Confirm Payment';
    return;
  }

  btn.textContent = 'Confirm Payment';
  document.getElementById('receiptCaptureModal').classList.add('hidden');
  pendingReceiptFile = null;
  showReceipt(id, sale);
}

// ---- shared ----

async function buildSaleRecord({ subtotal, tax, total, paymentMethod, tendered, change }) {
  const now = new Date();
  return {
    datetime: now.toISOString(),
    dateOnly: todayDateOnly(now),
    items: cart.map(l => ({ itemId: l.itemId, name: l.name, price: l.price, qty: l.qty, subtotal: l.price * l.qty })),
    subtotal,
    tax,
    total,
    paymentMethod,
    tendered,
    change,
    closed: false,
  };
}

function showReceipt(id, sale) {
  const lines = [];
  lines.push(`Receipt #${id}`);
  lines.push(new Date(sale.datetime).toLocaleString());
  lines.push('-'.repeat(32));
  sale.items.forEach(l => {
    lines.push(`${l.name} x${l.qty}`.padEnd(24) + fmt(l.subtotal).padStart(8));
  });
  lines.push('-'.repeat(32));
  lines.push('Subtotal'.padEnd(24) + fmt(sale.subtotal).padStart(8));
  lines.push('Tax'.padEnd(24) + fmt(sale.tax).padStart(8));
  lines.push('TOTAL'.padEnd(24) + fmt(sale.total).padStart(8));
  lines.push('Payment'.padEnd(24) + (sale.paymentMethod === 'qr' ? 'QR/GCash' : 'Cash').padStart(8));
  lines.push('Tendered'.padEnd(24) + fmt(sale.tendered).padStart(8));
  lines.push('Change'.padEnd(24) + fmt(sale.change > 0 ? sale.change : 0).padStart(8));

  document.getElementById('receiptText').textContent = lines.join('\n');
  document.getElementById('receiptModal').classList.remove('hidden');
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

initPOS();
