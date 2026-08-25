/* Order tracking page */

const fmt = (n) => `${CURRENCY_SYMBOL}${Number(n).toFixed(2)}`;
const STATUS_STEPS = ['pending', 'preparing', 'ready', 'completed'];
const STATUS_LABELS = { pending: 'Pending', preparing: 'Preparing', ready: 'Ready for Pickup', completed: 'Completed', cancelled: 'Cancelled' };

let pollTimer = null;
let currentCode = null;

function init() {
  document.getElementById('lookupBtn').addEventListener('click', () => {
    const code = document.getElementById('orderCodeInput').value.trim();
    if (code) lookupOrder(code);
  });

  document.getElementById('orderCodeInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') document.getElementById('lookupBtn').click();
  });

  const params = new URLSearchParams(location.search);
  const codeFromUrl = params.get('code');
  if (codeFromUrl) {
    document.getElementById('orderCodeInput').value = codeFromUrl;
    lookupOrder(codeFromUrl);
  }
}

async function lookupOrder(code) {
  currentCode = code;
  if (pollTimer) clearInterval(pollTimer);

  try {
    const res = await fetch(`/api/order-status?code=${encodeURIComponent(code)}`, { cache: 'no-store' });
    const data = await res.json();

    if (!res.ok) {
      document.getElementById('orderResult').classList.add('hidden');
      document.getElementById('notFoundMsg').classList.remove('hidden');
      return;
    }

    document.getElementById('notFoundMsg').classList.add('hidden');
    renderOrder(data);

    // Keep the status fresh while the customer has this page open.
    if (data.status !== 'completed' && data.status !== 'cancelled') {
      pollTimer = setInterval(() => lookupOrder(currentCode), 6000);
    }
  } catch (err) {
    document.getElementById('orderResult').classList.add('hidden');
    document.getElementById('notFoundMsg').classList.remove('hidden');
    document.getElementById('notFoundMsg').textContent = 'Could not check your order right now — try again in a moment.';
  }
}

function renderOrder(order) {
  const container = document.getElementById('orderResult');
  container.classList.remove('hidden');

  const itemsHTML = order.items.map(i => `<div class="row"><span>${escapeHTML(i.name)} x${i.qty}</span><span>${fmt(i.subtotal)}</span></div>`).join('');

  let stepperHTML;
  if (order.status === 'cancelled') {
    stepperHTML = `<div class="order-cancelled-badge">Order Cancelled</div>`;
  } else {
    const currentIdx = STATUS_STEPS.indexOf(order.status);
    stepperHTML = `<div class="status-stepper">` + STATUS_STEPS.map((step, idx) => {
      const state = idx < currentIdx ? 'done' : idx === currentIdx ? 'active' : 'upcoming';
      return `
        <div class="status-step ${state}">
          <div class="status-dot"></div>
          <div class="status-label">${STATUS_LABELS[step]}</div>
        </div>
      `;
    }).join('<div class="status-connector"></div>') + `</div>`;
  }

  container.innerHTML = `
    <div class="track-result-card">
      <div class="track-order-code">Order <strong>${escapeHTML(order.orderCode)}</strong></div>
      ${stepperHTML}
      ${order.customerName ? `<p class="muted">For: ${escapeHTML(order.customerName)}</p>` : ''}
      <div class="track-items">${itemsHTML}</div>
      <div class="row total"><span>Total</span><span>${fmt(order.total)}</span></div>
      ${order.notes ? `<p class="muted">Note: ${escapeHTML(order.notes)}</p>` : ''}
      <p class="muted track-updated">Last updated: ${new Date(order.updatedAt).toLocaleTimeString()}</p>
    </div>
  `;
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

init();
