/* Reporting module */

let filteredSales = [];
const fmt = (n) => `${CURRENCY_SYMBOL}${Number(n).toFixed(2)}`;

async function initReports() {
  const today = todayDateOnly();
  document.getElementById('fromDate').value = today;
  document.getElementById('toDate').value = today;

  document.getElementById('filterBtn').addEventListener('click', loadReport);
  document.getElementById('todayBtn').addEventListener('click', () => {
    const t = todayDateOnly();
    document.getElementById('fromDate').value = t;
    document.getElementById('toDate').value = t;
    loadReport();
  });
  document.getElementById('exportCsvBtn').addEventListener('click', exportFilteredCSV);
  document.getElementById('exportBackupBtn').addEventListener('click', exportFullBackup);
  document.getElementById('closeDayBtn').addEventListener('click', closeDay);

  await loadReport();
}

async function loadReport() {
  const from = document.getElementById('fromDate').value;
  const to = document.getElementById('toDate').value;

  const allSales = await dbGetAll('sales');
  filteredSales = allSales.filter(s => {
    if (from && s.dateOnly < from) return false;
    if (to && s.dateOnly > to) return false;
    return true;
  });
  filteredSales.sort((a, b) => new Date(b.datetime) - new Date(a.datetime));

  renderSummary();
  renderTopItems();
  renderSalesTable();
  await renderLowStock();
}

async function renderLowStock() {
  const lowStock = await getLowStockMaterials();
  const tbody = document.querySelector('#lowStockTable tbody');

  if (lowStock.length === 0) {
    tbody.innerHTML = '<tr><td colspan="3" class="muted">All materials are above their alert threshold.</td></tr>';
    return;
  }

  tbody.innerHTML = '';
  lowStock.forEach(m => {
    const tr = document.createElement('tr');
    tr.style.background = '#fef2f2';
    tr.innerHTML = `<td>${escapeHTML(m.name)}</td><td>${Number(m.stock).toFixed(2)} ${escapeHTML(m.unit)}</td><td>${Number(m.lowStockThreshold).toFixed(2)} ${escapeHTML(m.unit)}</td>`;
    tbody.appendChild(tr);
  });
}

function renderSummary() {
  const activeSales = filteredSales.filter(s => !s.voided);
  const count = activeSales.length;
  const revenue = activeSales.reduce((s, sale) => s + sale.total, 0);
  const tax = activeSales.reduce((s, sale) => s + sale.tax, 0);
  const itemsSold = activeSales.reduce((s, sale) => s + sale.items.reduce((a, i) => a + i.qty, 0), 0);

  document.getElementById('sumCount').textContent = count;
  document.getElementById('sumRevenue').textContent = fmt(revenue);
  document.getElementById('sumTax').textContent = fmt(tax);
  document.getElementById('sumItems').textContent = itemsSold;
}

function renderTopItems() {
  const tally = {}; // name -> { qty, revenue }
  filteredSales.filter(s => !s.voided).forEach(sale => {
    sale.items.forEach(i => {
      if (!tally[i.name]) tally[i.name] = { qty: 0, revenue: 0 };
      tally[i.name].qty += i.qty;
      tally[i.name].revenue += i.subtotal;
    });
  });

  const rows = Object.entries(tally).sort((a, b) => b[1].qty - a[1].qty).slice(0, 10);
  const tbody = document.querySelector('#topItemsTable tbody');

  if (rows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="3" class="muted">No data for this period</td></tr>';
    return;
  }

  tbody.innerHTML = '';
  rows.forEach(([name, data]) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${escapeHTML(name)}</td><td>${data.qty}</td><td>${fmt(data.revenue)}</td>`;
    tbody.appendChild(tr);
  });
}

function renderSalesTable() {
  const tbody = document.querySelector('#salesTable tbody');

  if (filteredSales.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" class="muted">No sales for this period</td></tr>';
    return;
  }

  tbody.innerHTML = '';
  filteredSales.forEach(sale => {
    const itemsSummary = sale.items.map(i => `${i.name} x${i.qty}`).join(', ');
    const paymentLabel = sale.paymentMethod === 'qr' ? 'QR/GCash' : 'Cash';
    const tr = document.createElement('tr');
    if (sale.voided) tr.style.opacity = '0.55';

    const statusHTML = sale.voided
      ? '<span class="voided-badge">VOIDED</span>'
      : (sale.closed ? 'Closed' : 'Open');

    tr.innerHTML = `
      <td>${sale.id}</td>
      <td>${new Date(sale.datetime).toLocaleString()}</td>
      <td>${escapeHTML(itemsSummary)}</td>
      <td>${fmt(sale.subtotal)}</td>
      <td>${fmt(sale.tax)}</td>
      <td>${fmt(sale.total)}</td>
      <td>${paymentLabel}${sale.paymentMethod === 'qr' ? ' <button class="link-btn view-receipt-btn">View Receipt</button>' : ''}</td>
      <td>${statusHTML}</td>
      <td>${sale.voided ? `<span class="muted" title="${escapeHTML(sale.voidReason || '')}">${sale.voidReason ? 'Reason noted' : '—'}</span>` : '<button class="link-btn danger void-btn">Void</button>'}</td>
    `;
    if (sale.paymentMethod === 'qr') {
      tr.querySelector('.view-receipt-btn').addEventListener('click', () => viewReceipt(sale.id));
    }
    if (!sale.voided) {
      tr.querySelector('.void-btn').addEventListener('click', () => openVoidModal(sale));
    }
    tbody.appendChild(tr);
  });
}

async function viewReceipt(saleId) {
  const url = await getReceiptPhotoURL(saleId);
  if (!url) {
    alert('No receipt photo found for this sale.');
    return;
  }
  window.open(url, '_blank');
}

// ---- Void transaction ----

let pendingVoidSale = null;

function openVoidModal(sale) {
  pendingVoidSale = sale;
  document.getElementById('voidSaleLabel').textContent =
    `Sale #${sale.id} — ${new Date(sale.datetime).toLocaleString()} — ${fmt(sale.total)}`;
  document.getElementById('voidReasonInput').value = '';
  document.getElementById('voidModal').classList.remove('hidden');
}

function closeVoidModal() {
  pendingVoidSale = null;
  document.getElementById('voidModal').classList.add('hidden');
}

async function confirmVoid() {
  if (!pendingVoidSale) return;
  const sale = pendingVoidSale;
  const reason = document.getElementById('voidReasonInput').value.trim();

  try {
    await performVoidSale(sale.id, reason);
  } catch (err) {
    alert('Could not void this sale: ' + err.message);
    return;
  }

  closeVoidModal();
  await loadReport();
}

function exportFilteredCSV() {
  if (filteredSales.length === 0) {
    alert('No sales to export for this period.');
    return;
  }

  const rows = [['Sale ID', 'Date/Time', 'Items', 'Subtotal', 'Tax', 'Total', 'Payment', 'Tendered', 'Change', 'Status']];
  filteredSales.forEach(sale => {
    rows.push([
      sale.id,
      new Date(sale.datetime).toLocaleString(),
      sale.items.map(i => `${i.name} x${i.qty}`).join('; '),
      sale.subtotal.toFixed(2),
      sale.tax.toFixed(2),
      sale.total.toFixed(2),
      sale.paymentMethod === 'qr' ? 'QR/GCash' : 'Cash',
      (sale.tendered ?? 0).toFixed(2),
      (sale.change ?? 0).toFixed(2),
      sale.voided ? 'Voided' : (sale.closed ? 'Closed' : 'Open'),
    ]);
  });

  const from = document.getElementById('fromDate').value;
  const to = document.getElementById('toDate').value;
  downloadCSV(rows, `sales-${from}_to_${to}.csv`);
}

async function exportFullBackup() {
  const data = await exportFullDatabase();
  downloadJSON(data, `pos-backup-${todayDateOnly()}.json`);
}

async function closeDay() {
  const today = todayDateOnly();
  const allSales = await dbGetAll('sales');
  const allOpenToday = allSales.filter(s => s.dateOnly === today && !s.closed);
  const todaysSales = allOpenToday.filter(s => !s.voided); // voided sales are excluded from the revenue export
  const voidedCount = allOpenToday.length - todaysSales.length;

  if (allOpenToday.length === 0) {
    alert("No open sales for today to close.");
    return;
  }

  const voidedNote = voidedCount > 0 ? ` (${voidedCount} voided sale(s) will be marked closed but excluded from the export)` : '';
  if (!confirm(`This will export ${todaysSales.length} sale(s) for ${today} and mark today's sales as closed.${voidedNote} Continue?`)) {
    return;
  }

  // 1. Export CSV of today's sales (voided sales excluded from revenue export)
  const rows = [['Sale ID', 'Date/Time', 'Items', 'Subtotal', 'Tax', 'Total', 'Payment', 'Tendered', 'Change']];
  todaysSales.forEach(sale => {
    rows.push([
      sale.id,
      new Date(sale.datetime).toLocaleString(),
      sale.items.map(i => `${i.name} x${i.qty}`).join('; '),
      sale.subtotal.toFixed(2),
      sale.tax.toFixed(2),
      sale.total.toFixed(2),
      sale.paymentMethod === 'qr' ? 'QR/GCash' : 'Cash',
      (sale.tendered ?? 0).toFixed(2),
      (sale.change ?? 0).toFixed(2),
    ]);
  });
  downloadCSV(rows, `end-of-day-${today}.csv`);

  // 2. Export a full JSON backup (items + all sales + settings) as safety net
  const backup = await exportFullDatabase();
  downloadJSON(backup, `pos-backup-${today}.json`);

  // 3. Mark all of today's open sales as closed (including voided ones, so they stop showing as "open")
  for (const sale of allOpenToday) {
    sale.closed = true;
    await dbPut('sales', sale);
  }

  alert('End of day complete. CSV and JSON backup downloaded, sales marked as closed.');
  await loadReport();
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

// initReports() is called by reports.html after the /api/check auth gate passes.
