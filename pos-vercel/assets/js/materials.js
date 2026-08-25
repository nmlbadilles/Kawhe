/* Materials / ingredient stock control */

const fmtCur = (n) => `${CURRENCY_SYMBOL}${Number(n).toFixed(2)}`;

async function initMaterials() {
  await renderMaterialsTable();

  document.getElementById('addMaterialBtn').addEventListener('click', () => openMaterialModal());
  document.getElementById('cancelMaterialBtn').addEventListener('click', closeMaterialModal);
  document.getElementById('materialForm').addEventListener('submit', saveMaterial);
  document.getElementById('exportMaterialsBtn').addEventListener('click', exportMaterials);

  document.getElementById('cancelRestockBtn').addEventListener('click', closeRestockModal);
  document.getElementById('restockForm').addEventListener('submit', applyRestock);
}

async function renderMaterialsTable() {
  const materials = await dbGetAll('materials');
  const tbody = document.getElementById('materialsTableBody');

  if (materials.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="muted">No materials yet. Click "Add Material" to create one.</td></tr>';
    return;
  }

  materials.sort((a, b) => a.name.localeCompare(b.name));

  tbody.innerHTML = '';
  materials.forEach(m => {
    const isLow = (m.stock ?? 0) <= (m.lowStockThreshold ?? 0) && (m.lowStockThreshold ?? 0) > 0;
    const tr = document.createElement('tr');
    if (isLow) tr.style.background = '#fef2f2';
    tr.innerHTML = `
      <td>${escapeHTML(m.name)}</td>
      <td>${escapeHTML(m.unit)}</td>
      <td>${Number(m.stock).toFixed(2)} ${isLow ? '<span class="low-stock-badge">LOW</span>' : ''}</td>
      <td>${m.lowStockThreshold ? Number(m.lowStockThreshold).toFixed(2) : '—'}</td>
      <td>${m.costPerUnit ? fmtCur(m.costPerUnit) : '—'}</td>
      <td>
        <button class="link-btn restock-btn">Adjust Stock</button>
        <button class="link-btn edit-btn">Edit</button>
        <button class="link-btn danger delete-btn">Delete</button>
      </td>
    `;
    tr.querySelector('.restock-btn').addEventListener('click', () => openRestockModal(m));
    tr.querySelector('.edit-btn').addEventListener('click', () => openMaterialModal(m));
    tr.querySelector('.delete-btn').addEventListener('click', () => deleteMaterial(m.id));
    tbody.appendChild(tr);
  });
}

function openMaterialModal(material = null) {
  document.getElementById('materialModalTitle').textContent = material ? 'Edit Material' : 'Add Material';
  document.getElementById('materialId').value = material ? material.id : '';
  document.getElementById('materialName').value = material ? material.name : '';
  document.getElementById('materialUnit').value = material ? material.unit : '';
  document.getElementById('materialStock').value = material ? material.stock : 0;
  document.getElementById('materialThreshold').value = material ? (material.lowStockThreshold ?? '') : '';
  document.getElementById('materialCost').value = material ? (material.costPerUnit ?? '') : '';
  document.getElementById('materialModal').classList.remove('hidden');
}

function closeMaterialModal() {
  document.getElementById('materialModal').classList.add('hidden');
}

async function saveMaterial(e) {
  e.preventDefault();
  const idVal = document.getElementById('materialId').value;

  const record = {
    name: document.getElementById('materialName').value.trim(),
    unit: document.getElementById('materialUnit').value.trim(),
    stock: parseFloat(document.getElementById('materialStock').value) || 0,
    lowStockThreshold: parseFloat(document.getElementById('materialThreshold').value) || 0,
    costPerUnit: parseFloat(document.getElementById('materialCost').value) || 0,
  };

  if (idVal) {
    record.id = parseInt(idVal, 10);
    await dbPut('materials', record);
  } else {
    await dbAdd('materials', record);
  }

  closeMaterialModal();
  await renderMaterialsTable();
}

async function deleteMaterial(id) {
  if (!confirm('Delete this material? Items with a recipe referencing it will keep the reference, but it will no longer match anything.')) return;
  await dbDelete('materials', id);
  await renderMaterialsTable();
}

function openRestockModal(material) {
  document.getElementById('restockMaterialId').value = material.id;
  document.getElementById('restockMaterialLabel').textContent = `${material.name} — current stock: ${Number(material.stock).toFixed(2)} ${material.unit}`;
  document.getElementById('restockAmount').value = '';
  document.getElementById('restockModal').classList.remove('hidden');
}

function closeRestockModal() {
  document.getElementById('restockModal').classList.add('hidden');
}

async function applyRestock(e) {
  e.preventDefault();
  const id = parseInt(document.getElementById('restockMaterialId').value, 10);
  const amount = parseFloat(document.getElementById('restockAmount').value) || 0;

  const material = await dbGet('materials', id);
  if (!material) return;

  material.stock = Math.max(0, (material.stock || 0) + amount);
  await dbPut('materials', material);

  closeRestockModal();
  await renderMaterialsTable();
}

async function exportMaterials() {
  const materials = await dbGetAll('materials');
  downloadJSON(materials, `materials-export-${todayDateOnly()}.json`);
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

// initMaterials() is called by materials.html after the /api/check auth gate passes.
