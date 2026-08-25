/* Pricing / Food Cost module */

let pricingItems = [];
let materialsById = {};
let defaultTargetPercent = 30;

async function initPricing() {
  const [items, materials, defaultPercentSetting] = await Promise.all([
    dbGetAll('items'),
    dbGetAll('materials'),
    getSetting('defaultFoodCostPercent', 30),
  ]);

  defaultTargetPercent = Number(defaultPercentSetting) || 30;
  document.getElementById('defaultTargetInput').value = defaultTargetPercent;

  materialsById = {};
  materials.forEach(m => { materialsById[m.id] = m; });

  pricingItems = items;

  renderPricingTable();

  document.getElementById('saveDefaultBtn').addEventListener('click', saveDefaultTarget);
}

// Sums (qtyPerUnit × material cost per unit) across the item's recipe.
// Returns null if the item has no recipe at all; flags `incomplete` if any
// linked material is missing a cost-per-unit value (so the total is a
// floor, not the real number).
function computeFoodCost(item) {
  if (!Array.isArray(item.recipe) || item.recipe.length === 0) return null;

  let cost = 0;
  let incomplete = false;

  item.recipe.forEach(ing => {
    const material = materialsById[ing.materialId];
    if (!material) { incomplete = true; return; }
    if (!material.costPerUnit) incomplete = true;
    cost += (ing.qtyPerUnit || 0) * (material.costPerUnit || 0);
  });

  return { cost, incomplete };
}

function renderPricingTable() {
  const tbody = document.getElementById('pricingTableBody');
  const withRecipe = pricingItems.filter(i => Array.isArray(i.recipe) && i.recipe.length > 0);

  if (withRecipe.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="muted">No items have a recipe yet. Add one in Admin → edit an item → Recipe.</td></tr>';
    return;
  }

  tbody.innerHTML = '';

  withRecipe.forEach(item => {
    const { cost, incomplete } = computeFoodCost(item);
    const target = item.targetFoodCostPercent ?? defaultTargetPercent;
    const suggestedPrice = target > 0 ? cost / (target / 100) : 0;
    const currentPrice = item.price || 0;
    const currentFoodCostPct = currentPrice > 0 ? (cost / currentPrice) * 100 : 0;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHTML(item.name)}${incomplete ? ' <span class="low-stock-badge" title="Some materials are missing a Cost per Unit in Materials">INCOMPLETE COST</span>' : ''}</td>
      <td>${fmtCur(cost)}</td>
      <td>${fmtCur(currentPrice)}<br><span class="muted">${currentPrice > 0 ? currentFoodCostPct.toFixed(1) + '% food cost' : 'no price set'}</span></td>
      <td><input type="number" class="target-pct-input" step="0.1" min="1" max="95" value="${target.toFixed(1)}"></td>
      <td><input type="number" class="suggested-price-input" step="0.01" min="0" value="${suggestedPrice.toFixed(2)}"></td>
      <td class="margin-cell">${(100 - target).toFixed(1)}%</td>
      <td><button class="link-btn apply-price-btn">Apply Price</button></td>
    `;

    const targetInput = tr.querySelector('.target-pct-input');
    const priceInput = tr.querySelector('.suggested-price-input');
    const marginCell = tr.querySelector('.margin-cell');

    // Editing the target % recalculates the suggested price.
    targetInput.addEventListener('input', () => {
      const t = parseFloat(targetInput.value) || 0;
      if (t > 0) {
        priceInput.value = (cost / (t / 100)).toFixed(2);
      }
      marginCell.textContent = (100 - t).toFixed(1) + '%';
    });

    // Editing the price recalculates the resulting food cost % (and margin).
    priceInput.addEventListener('input', () => {
      const p = parseFloat(priceInput.value) || 0;
      if (p > 0 && cost >= 0) {
        const pct = (cost / p) * 100;
        targetInput.value = pct.toFixed(1);
        marginCell.textContent = (100 - pct).toFixed(1) + '%';
      }
    });

    tr.querySelector('.apply-price-btn').addEventListener('click', () => applyPrice(item, targetInput, priceInput));

    tbody.appendChild(tr);
  });
}

async function applyPrice(item, targetInput, priceInput) {
  const newPrice = parseFloat(priceInput.value) || 0;
  const newTarget = parseFloat(targetInput.value) || null;

  if (newPrice <= 0) {
    alert('Enter a valid price first.');
    return;
  }
  if (!confirm(`Set ${item.name}'s price to ${fmtCur(newPrice)}? This updates it on the POS terminal immediately.`)) return;

  const updated = { ...item, price: newPrice, targetFoodCostPercent: newTarget };

  try {
    await dbPut('items', updated);
  } catch (err) {
    alert('Could not update the price: ' + err.message);
    return;
  }

  const idx = pricingItems.findIndex(i => i.id === item.id);
  if (idx >= 0) pricingItems[idx] = updated;

  renderPricingTable();
  alert(`${item.name}'s price is now ${fmtCur(newPrice)}.`);
}

async function saveDefaultTarget() {
  const val = parseFloat(document.getElementById('defaultTargetInput').value) || 30;
  try {
    await setSetting('defaultFoodCostPercent', val);
  } catch (err) {
    alert('Could not save the default: ' + err.message);
    return;
  }
  defaultTargetPercent = val;
  renderPricingTable();
  alert('Default target food cost % saved.');
}

function fmtCur(n) {
  return `${CURRENCY_SYMBOL}${Number(n).toFixed(2)}`;
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

// initPricing() is called by pricing.html after the /api/check auth gate passes.
