/* Customer Order page (standalone, no admin/POS access needed) */

let allItems = [];
let cart = []; // { itemId, name, price, qty }

const fmt = (n) => `${CURRENCY_SYMBOL}${Number(n).toFixed(2)}`;

async function initOrderPage() {
  allItems = (await dbGetAll('items')).filter(i => i.active !== false);
  populateCategoryFilter();
  renderItemsGrid();

  document.getElementById('itemSearch').addEventListener('input', renderItemsGrid);
  document.getElementById('categoryFilter').addEventListener('change', renderItemsGrid);
  document.getElementById('clearCartBtn').addEventListener('click', clearCart);
  document.getElementById('placeOrderBtn').addEventListener('click', placeOrder);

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
    const matchesSearch = i.name.toLowerCase().includes(search);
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
  if (existing) existing.qty += 1;
  else cart.push({ itemId: item.id, name: item.name, price: item.price, qty: 1 });
  renderCart();
}

function changeQty(itemId, delta) {
  const line = cart.find(c => c.itemId === itemId);
  if (!line) return;
  line.qty += delta;
  if (line.qty <= 0) cart = cart.filter(c => c.itemId !== itemId);
  renderCart();
}

function removeLine(itemId) {
  cart = cart.filter(c => c.itemId !== itemId);
  renderCart();
}

function clearCart() {
  cart = [];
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

  const { subtotal, tax, total } = computeTotals();
  document.getElementById('subtotalVal').textContent = fmt(subtotal);
  document.getElementById('taxVal').textContent = fmt(tax);
  document.getElementById('totalVal').textContent = fmt(total);
}

function computeTotals() {
  const subtotal = cart.reduce((s, l) => s + l.price * l.qty, 0);
  const tax = subtotal * TAX_RATE;
  const total = subtotal + tax;
  return { subtotal, tax, total };
}

async function placeOrder() {
  if (cart.length === 0) {
    alert('Your cart is empty — add something from the menu first.');
    return;
  }

  const btn = document.getElementById('placeOrderBtn');
  btn.disabled = true;
  btn.textContent = 'Placing order...';

  const { subtotal, tax, total } = computeTotals();

  const order = {
    items: cart.map(l => ({ itemId: l.itemId, name: l.name, price: l.price, qty: l.qty, subtotal: l.price * l.qty })),
    subtotal,
    tax,
    total,
    customerName: document.getElementById('customerNameInput').value,
    notes: document.getElementById('orderNotesInput').value,
  };
  const cartLines = cart.map(l => ({ itemId: l.itemId, qty: l.qty }));

  try {
    const res = await fetch('/api/place-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order, cartLines }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not place order.');

    location.href = `order-status.html?code=${encodeURIComponent(data.orderCode)}`;
  } catch (err) {
    alert('Could not place your order: ' + err.message);
    btn.disabled = false;
    btn.textContent = 'Place Order';
  }
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

initOrderPage();
