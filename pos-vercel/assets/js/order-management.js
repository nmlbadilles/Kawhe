/* Order Management (staff view) */

const fmtCur = (n) => `${CURRENCY_SYMBOL}${Number(n).toFixed(2)}`;
const STATUS_FLOW = ['pending', 'preparing', 'ready', 'completed'];
const STATUS_LABELS = { pending: 'Pending', preparing: 'Preparing', ready: 'Ready', completed: 'Completed', cancelled: 'Cancelled' };
const NEXT_STATUS_LABEL = { pending: 'Start Preparing', preparing: 'Mark Ready', ready: 'Mark Completed' };

let allOrders = [];
let currentFilter = 'active';
let pollTimer = null;

async function initOrderManagement() {
  await loadOrders();

  document.querySelectorAll('.order-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.order-filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.dataset.filter;
      renderOrders();
    });
  });

  document.getElementById('refreshOrdersBtn').addEventListener('click', loadOrders);

  // Keep the queue fresh without requiring a manual refresh.
  pollTimer = setInterval(loadOrders, 15000);
}

async function loadOrders() {
  try {
    allOrders = await dbGetAll('orders');
    renderOrders();
  } catch (err) {
    document.getElementById('ordersList').innerHTML = `<p class="muted">Could not load orders: ${escapeHTML(err.message)}</p>`;
  }
}

function renderOrders() {
  const container = document.getElementById('ordersList');

  let filtered;
  if (currentFilter === 'active') {
    filtered = allOrders.filter(o => ['pending', 'preparing', 'ready'].includes(o.status));
  } else if (currentFilter === 'completed') {
    filtered = allOrders.filter(o => o.status === 'completed');
  } else if (currentFilter === 'cancelled') {
    filtered = allOrders.filter(o => o.status === 'cancelled');
  } else {
    filtered = allOrders;
  }

  filtered = [...filtered].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  if (filtered.length === 0) {
    container.innerHTML = '<p class="muted">No orders here.</p>';
    return;
  }

  container.innerHTML = '';
  filtered.forEach(order => {
    const card = document.createElement('div');
    card.className = 'order-card';

    const itemsSummary = order.items.map(i => `${i.name} x${i.qty}`).join(', ');
    const nextLabel = NEXT_STATUS_LABEL[order.status];

    card.innerHTML = `
      <div class="order-card-header">
        <div>
          <span class="order-code-badge">${escapeHTML(order.orderCode)}</span>
          <span class="order-status-badge status-${order.status}">${STATUS_LABELS[order.status]}</span>
        </div>
        <div class="muted">${new Date(order.createdAt).toLocaleTimeString()}</div>
      </div>
      ${order.customerName ? `<div class="order-customer">For: ${escapeHTML(order.customerName)}</div>` : ''}
      <div class="order-items-summary">${escapeHTML(itemsSummary)}</div>
      ${order.notes ? `<div class="muted">Note: ${escapeHTML(order.notes)}</div>` : ''}
      <div class="order-card-footer">
        <div class="order-total">${fmtCur(order.total)}</div>
        <div class="order-actions"></div>
      </div>
    `;

    const actions = card.querySelector('.order-actions');
    if (nextLabel) {
      const advanceBtn = document.createElement('button');
      advanceBtn.className = 'btn-primary';
      advanceBtn.textContent = nextLabel;
      advanceBtn.addEventListener('click', () => advanceOrder(order));
      actions.appendChild(advanceBtn);
    }
    if (order.status !== 'completed' && order.status !== 'cancelled') {
      const cancelBtn = document.createElement('button');
      cancelBtn.className = 'link-btn danger';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.addEventListener('click', () => cancelOrder(order));
      actions.appendChild(cancelBtn);
    }

    container.appendChild(card);
  });
}

async function advanceOrder(order) {
  const idx = STATUS_FLOW.indexOf(order.status);
  const nextStatus = STATUS_FLOW[idx + 1];
  if (!nextStatus) return;

  const updated = { ...order, status: nextStatus, updatedAt: new Date().toISOString() };
  try {
    await dbPut('orders', updated);
    const localIdx = allOrders.findIndex(o => o.id === order.id);
    if (localIdx >= 0) allOrders[localIdx] = updated;
    renderOrders();
  } catch (err) {
    alert('Could not update the order: ' + err.message);
  }
}

async function cancelOrder(order) {
  if (!confirm(`Cancel order ${order.orderCode}?`)) return;

  const updated = { ...order, status: 'cancelled', updatedAt: new Date().toISOString() };
  try {
    await dbPut('orders', updated);
    const localIdx = allOrders.findIndex(o => o.id === order.id);
    if (localIdx >= 0) allOrders[localIdx] = updated;
    renderOrders();
  } catch (err) {
    alert('Could not cancel the order: ' + err.message);
  }
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

// initOrderManagement() is called by order-management.html after the /api/check auth gate passes.
