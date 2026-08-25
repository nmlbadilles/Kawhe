/* Admin: item & pricing management */

let allMaterials = [];

async function initAdmin() {
  await seedItemsIfEmpty();
  allMaterials = await dbGetAll('materials');
  await renderItemsTable();
  await loadPaymentSettings();

  document.getElementById('addItemBtn').addEventListener('click', () => openItemModal());
  document.getElementById('cancelItemBtn').addEventListener('click', closeItemModal);
  document.getElementById('itemForm').addEventListener('submit', saveItem);
  document.getElementById('exportItemsBtn').addEventListener('click', exportItems);
  document.getElementById('importItemsInput').addEventListener('change', importItems);
  document.getElementById('addRecipeRowBtn').addEventListener('click', () => addRecipeRow());

  document.getElementById('qrImageInput').addEventListener('change', handleQrImageSelected);
  document.getElementById('removeQrBtn').addEventListener('click', removeQrImage);
  document.getElementById('savePaymentSettingsBtn').addEventListener('click', savePaymentSettings);
}

async function renderItemsTable() {
  const items = await dbGetAll('items');
  const tbody = document.getElementById('itemsTableBody');

  if (items.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="muted">No items yet. Click "Add Item" to create one.</td></tr>';
    return;
  }

  items.sort((a, b) => a.name.localeCompare(b.name));

  tbody.innerHTML = '';
  items.forEach(item => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHTML(item.name)}</td>
      <td>${escapeHTML(item.category || '')}</td>
      <td>${escapeHTML(item.sku || '')}</td>
      <td>${Number(item.price).toFixed(2)}</td>
      <td>${item.active !== false ? '✅' : '—'}</td>
      <td>
        <button class="link-btn edit-btn">Edit</button>
        <button class="link-btn danger delete-btn">Delete</button>
      </td>
    `;
    tr.querySelector('.edit-btn').addEventListener('click', () => openItemModal(item));
    tr.querySelector('.delete-btn').addEventListener('click', () => deleteItem(item.id));
    tbody.appendChild(tr);
  });
}

function openItemModal(item = null) {
  document.getElementById('itemModalTitle').textContent = item ? 'Edit Item' : 'Add Item';
  document.getElementById('itemId').value = item ? item.id : '';
  document.getElementById('itemName').value = item ? item.name : '';
  document.getElementById('itemCategory').value = item ? (item.category || '') : '';
  document.getElementById('itemSku').value = item ? (item.sku || '') : '';
  document.getElementById('itemPrice').value = item ? item.price : '';
  document.getElementById('itemActive').checked = item ? item.active !== false : true;

  document.getElementById('recipeRows').innerHTML = '';
  if (item && Array.isArray(item.recipe)) {
    item.recipe.forEach(row => addRecipeRow(row.materialId, row.qtyPerUnit));
  }
  if (!item || !item.recipe || item.recipe.length === 0) {
    // start with no rows; user clicks "+ Add material to recipe"
  }

  document.getElementById('itemModal').classList.remove('hidden');
}

function addRecipeRow(selectedMaterialId = null, qty = '') {
  const container = document.getElementById('recipeRows');
  const row = document.createElement('div');
  row.className = 'recipe-row';

  const options = allMaterials.map(m =>
    `<option value="${m.id}" ${String(m.id) === String(selectedMaterialId) ? 'selected' : ''}>${escapeHTML(m.name)} (${escapeHTML(m.unit)})</option>`
  ).join('');

  row.innerHTML = `
    <select class="recipe-material-select">
      <option value="">${allMaterials.length ? 'Select material...' : 'No materials yet — add some on the Materials page'}</option>
      ${options}
    </select>
    <input type="number" class="recipe-qty-input" step="0.01" min="0" placeholder="Qty per unit" value="${qty}">
    <button type="button" class="link-btn danger remove-recipe-row">&times;</button>
  `;
  row.querySelector('.remove-recipe-row').addEventListener('click', () => row.remove());
  container.appendChild(row);
}

function closeItemModal() {
  document.getElementById('itemModal').classList.add('hidden');
}

async function saveItem(e) {
  e.preventDefault();

  const idVal = document.getElementById('itemId').value;

  const recipe = [];
  document.querySelectorAll('#recipeRows .recipe-row').forEach(row => {
    const materialId = row.querySelector('.recipe-material-select').value;
    const qtyPerUnit = parseFloat(row.querySelector('.recipe-qty-input').value);
    if (materialId && qtyPerUnit > 0) {
      recipe.push({ materialId: parseInt(materialId, 10), qtyPerUnit });
    }
  });

  const record = {
    name: document.getElementById('itemName').value.trim(),
    category: document.getElementById('itemCategory').value.trim(),
    sku: document.getElementById('itemSku').value.trim(),
    price: parseFloat(document.getElementById('itemPrice').value) || 0,
    active: document.getElementById('itemActive').checked,
    recipe,
  };

  if (idVal) {
    record.id = parseInt(idVal, 10);
    await dbPut('items', record);
  } else {
    await dbAdd('items', record);
  }

  closeItemModal();
  await renderItemsTable();
}

async function deleteItem(id) {
  if (!confirm('Delete this item? This cannot be undone.')) return;
  await dbDelete('items', id);
  await renderItemsTable();
}

async function exportItems() {
  const items = await dbGetAll('items');
  downloadJSON(items, `items-export-${todayDateOnly()}.json`);
}

async function importItems(e) {
  const file = e.target.files[0];
  if (!file) return;

  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!Array.isArray(data)) throw new Error('File must contain an array of items.');

    const mode = confirm('Click OK to ADD these items to the existing catalog, or Cancel to REPLACE the entire catalog.') ? 'add' : 'replace';

    if (mode === 'replace') {
      await dbClear('items');
    }
    for (const item of data) {
      const clone = { ...item };
      delete clone.id; // let the server assign fresh ids
      await dbAdd('items', clone);
    }

    alert('Items imported successfully.');
    await renderItemsTable();
  } catch (err) {
    alert('Import failed: ' + err.message);
  } finally {
    e.target.value = '';
  }
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

// Payment Settings (GCash / QR) ----------------------------------------

async function loadPaymentSettings() {
  const qrImage = await getSetting('gcashQrImage', null);
  const gcashName = await getSetting('gcashName', '');
  const gcashNumber = await getSetting('gcashNumber', '');

  document.getElementById('gcashNameInput').value = gcashName || '';
  document.getElementById('gcashNumberInput').value = gcashNumber || '';

  if (qrImage) {
    document.getElementById('currentQrPreview').src = qrImage;
    document.getElementById('currentQrPreview').style.display = 'block';
    document.getElementById('currentQrLabel').style.display = 'none';
    document.getElementById('removeQrBtn').style.display = 'inline';
  } else {
    document.getElementById('currentQrPreview').style.display = 'none';
    document.getElementById('currentQrLabel').style.display = 'block';
    document.getElementById('removeQrBtn').style.display = 'none';
  }
}

let pendingQrFile = null;

function handleQrImageSelected(e) {
  const file = e.target.files[0];
  if (!file) return;
  pendingQrFile = file;

  const reader = new FileReader();
  reader.onload = () => {
    document.getElementById('currentQrPreview').src = reader.result;
    document.getElementById('currentQrPreview').style.display = 'block';
    document.getElementById('currentQrLabel').style.display = 'none';
    document.getElementById('removeQrBtn').style.display = 'inline';
  };
  reader.readAsDataURL(file);
}

function removeQrImage() {
  const preview = document.getElementById('currentQrPreview');
  preview.src = '';
  pendingQrFile = 'REMOVE';
  preview.style.display = 'none';
  document.getElementById('currentQrLabel').style.display = 'block';
  document.getElementById('removeQrBtn').style.display = 'none';
}

async function savePaymentSettings() {
  const btn = document.getElementById('savePaymentSettingsBtn');
  btn.disabled = true;
  btn.textContent = 'Saving...';

  try {
    let qrImageValue; // undefined = leave unchanged
    if (pendingQrFile === 'REMOVE') {
      qrImageValue = null;
    } else if (pendingQrFile) {
      qrImageValue = await uploadQrImage(pendingQrFile);
    }

    const records = [
      { key: 'gcashName', value: document.getElementById('gcashNameInput').value.trim() },
      { key: 'gcashNumber', value: document.getElementById('gcashNumberInput').value.trim() },
    ];
    if (qrImageValue !== undefined) {
      records.push({ key: 'gcashQrImage', value: qrImageValue });
    }

    // Saved as one batch (single read-modify-write) instead of separate
    // sequential requests, so they can't partially clobber each other.
    await dbPutMany('settings', records);

    pendingQrFile = null;
    alert('Payment settings saved.');
  } catch (err) {
    alert('Could not save payment settings: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save Payment Settings';
  }
}

// initAdmin() is called by admin.html after the /api/check auth gate passes.
