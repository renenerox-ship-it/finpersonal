// ============================================================
//  FINPERSONAL — APP JAVASCRIPT COMPLETO
// ============================================================

// ── STATE ────────────────────────────────────────────────────
let state = {
  user: null,
  accounts: [],
  categories: [],
  selectedColor: '#7C6EF7',
  selectedType: 'expense',
  currentPage: 'dashboard',
};

// ── INIT ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  // Register service worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  // Set default date inputs to today
  const today = new Date().toISOString().split('T')[0];
  document.getElementById('tx-date').value = today;
  document.getElementById('msi-date').value = today;

  // Set month filter to current month
  const now = new Date();
  document.getElementById('tx-month-filter').value =
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  // MSI preview live calc
  ['msi-amount', 'msi-months'].forEach(id => {
    document.getElementById(id).addEventListener('input', updateMSIPreview);
  });

  // Check session
  const { data: { session } } = await db.auth.getSession();
  if (session) {
    state.user = session.user;
    await bootApp();
  } else {
    showScreen('auth');
  }

  // Auth state changes
  db.auth.onAuthStateChange(async (event, session) => {
    if (event === 'SIGNED_IN' && session) {
      state.user = session.user;
      await bootApp();
    } else if (event === 'SIGNED_OUT') {
      state.user = null;
      showScreen('auth');
    }
  });
});

async function bootApp() {
  showScreen('app');
  await Promise.all([loadAccounts(), loadCategories()]);
  await loadDashboard();
}

// ── AUTH ─────────────────────────────────────────────────────
function switchAuthTab(tab) {
  document.querySelectorAll('.auth-tab').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.auth-form').forEach(f => f.classList.add('hidden'));
  event.target.classList.add('active');
  document.getElementById(`auth-form-${tab}`).classList.remove('hidden');
  hideError();
}

async function doLogin() {
  const email = document.getElementById('login-email').value.trim();
  const pass  = document.getElementById('login-pass').value;
  if (!email || !pass) return showError('Completa todos los campos');

  setLoading('login', true);
  const { error } = await db.auth.signInWithPassword({ email, password: pass });
  setLoading('login', false);
  if (error) showError(error.message);
}

async function doSignup() {
  const name  = document.getElementById('signup-name').value.trim();
  const email = document.getElementById('signup-email').value.trim();
  const pass  = document.getElementById('signup-pass').value;
  if (!name || !email || !pass) return showError('Completa todos los campos');
  if (pass.length < 6) return showError('La contraseña debe tener al menos 6 caracteres');

  setLoading('signup', true);
  const { data, error } = await db.auth.signUp({
    email, password: pass,
    options: { data: { full_name: name } }
  });
  setLoading('signup', false);

  if (error) { showError(error.message); return; }
  if (data.user) {
    // Seed default categories after signup
    await db.rpc('seed_default_categories', { p_user_id: data.user.id });
    showToast('¡Cuenta creada! Revisa tu correo para confirmar.', 'success');
  }
}

async function doLogout() {
  await db.auth.signOut();
}

function setLoading(form, loading) {
  document.getElementById(`${form}-btn-text`).classList.toggle('hidden', loading);
  document.getElementById(`${form}-spinner`).classList.toggle('hidden', !loading);
}

function showError(msg) {
  const el = document.getElementById('auth-error');
  el.textContent = msg;
  el.classList.remove('hidden');
}

function hideError() {
  document.getElementById('auth-error').classList.add('hidden');
}

// ── NAVIGATION ───────────────────────────────────────────────
function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => {
    s.classList.toggle('active', false);
    s.classList.toggle('hidden', true);
  });
  const screen = document.getElementById(`screen-${name}`);
  screen.classList.remove('hidden');
  screen.classList.add('active');
}

function switchPage(name) {
  state.currentPage = name;

  // Update pages
  document.querySelectorAll('.page').forEach(p => {
    p.classList.remove('active');
    p.classList.add('hidden');
  });
  const page = document.getElementById(`page-${name}`);
  page.classList.add('active');
  page.classList.remove('hidden');

  // Update nav
  document.querySelectorAll('.nav-item').forEach(b => {
    b.classList.toggle('active', b.dataset.page === name);
  });

  // Update topbar title
  const titles = { dashboard: 'Dashboard', transactions: 'Movimientos', accounts: 'Cuentas', msi: 'Meses sin intereses' };
  document.getElementById('topbar-title').textContent = titles[name] || name;

  // Load page data
  if (name === 'dashboard')    loadDashboard();
  if (name === 'transactions') loadTransactions();
  if (name === 'accounts')     renderAccounts();
  if (name === 'msi')          loadMSI();
}

// ── DASHBOARD ────────────────────────────────────────────────
async function loadDashboard() {
  const now   = new Date();
  const year  = now.getFullYear();
  const month = now.getMonth() + 1;
  const start = `${year}-${String(month).padStart(2,'0')}-01`;
  const end   = new Date(year, month, 0).toISOString().split('T')[0];

  const monthNames = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  document.getElementById('dash-period').textContent = `${monthNames[month-1]} ${year}`;
  document.getElementById('cat-period-label').textContent = `${monthNames[month-1]} ${year}`;

  const { data: txs } = await db
    .from('transactions')
    .select('*, categories(name,color,icon)')
    .gte('date', start).lte('date', end)
    .order('date', { ascending: false });

  if (!txs) return;

  const income  = txs.filter(t => t.type === 'income').reduce((s,t) => s + +t.amount, 0);
  const expense = txs.filter(t => t.type === 'expense').reduce((s,t) => s + +t.amount, 0);
  const balance = income - expense;

  document.getElementById('dash-balance').textContent = fmt(balance);
  document.getElementById('dash-balance').style.color =
    balance >= 0 ? 'var(--acc2)' : 'var(--acc3)';
  document.getElementById('dash-income').textContent  = fmt(income);
  document.getElementById('dash-expense').textContent = fmt(expense);

  // MSI count
  const { count } = await db.from('installment_plans').select('id', { count: 'exact', head: true }).eq('is_active', true);
  document.getElementById('dash-msi').textContent = count || 0;

  // Category breakdown
  renderCategoryBreakdown(txs.filter(t => t.type === 'expense'), expense);

  // Recent transactions (last 8)
  renderTxList(document.getElementById('recent-transactions'), txs.slice(0, 8));
}

function renderCategoryBreakdown(txs, total) {
  const el = document.getElementById('category-breakdown');
  if (!txs.length) { el.innerHTML = '<div class="empty-state-sm">Sin gastos este mes</div>'; return; }

  const bycat = {};
  txs.forEach(t => {
    const key  = t.category_id || '__none__';
    const name = t.categories?.name || 'Sin categoría';
    const color = t.categories?.color || '#5A5A78';
    if (!bycat[key]) bycat[key] = { name, color, amount: 0 };
    bycat[key].amount += +t.amount;
  });

  const sorted = Object.values(bycat).sort((a,b) => b.amount - a.amount).slice(0, 6);
  const max    = sorted[0]?.amount || 1;

  el.innerHTML = sorted.map(c => `
    <div class="category-item">
      <div class="cat-dot" style="background:${c.color}"></div>
      <div class="cat-name">${c.name}</div>
      <div class="cat-bar-wrap">
        <div class="cat-bar" style="background:${c.color};width:${Math.round(c.amount/max*100)}%"></div>
      </div>
      <div class="cat-amount" style="color:${c.color}">${fmt(c.amount)}</div>
    </div>
  `).join('');
}

function renderTxList(el, txs) {
  if (!txs?.length) {
    el.innerHTML = `<div class="empty-state">
      <div class="empty-icon">💸</div>
      <div class="empty-text">Sin movimientos aún</div>
      <button class="btn-secondary" onclick="showAddTransaction()">Agregar primero</button>
    </div>`;
    return;
  }

  const categoryEmojis = {
    'Comida':'🍔','Restaurantes':'🍽️','Cafeterías':'☕','Supermercado':'🛒','Delivery':'📦',
    'Transporte':'🚗','Uber / Didi':'🚙','Gasolina':'⛽','Metro / Metrobús':'🚇',
    'Entretenimiento':'🎬','Streaming':'📺','Cine':'🎥','Videojuegos':'🎮',
    'Salud':'❤️','Médico':'👨‍⚕️','Farmacia':'💊','Gym':'💪',
    'Hogar':'🏠','Renta':'🏡','Servicios':'⚡','Internet':'📶',
    'Compras':'🛍️','Educación':'📚','Ingresos':'💰','Nómina':'💼','Freelance':'💻',
  };

  el.innerHTML = txs.map(t => {
    const isIncome = t.type === 'income';
    const catName  = t.categories?.name || '';
    const emoji    = categoryEmojis[catName] || (isIncome ? '💰' : '💸');
    const color    = t.categories?.color || (isIncome ? 'var(--acc2)' : 'var(--acc3)');
    const sign     = isIncome ? '+' : '−';
    const cls      = isIncome ? 'pos' : 'neg';
    const dateStr  = new Date(t.date + 'T12:00:00').toLocaleDateString('es-MX', { day:'numeric', month:'short' });

    return `<div class="tx-item">
      <div class="tx-icon" style="background:${color}22">${emoji}</div>
      <div class="tx-info">
        <div class="tx-name">${t.merchant || catName || 'Sin descripción'}</div>
        <div class="tx-meta">${catName}${catName ? ' · ' : ''}${dateStr}</div>
      </div>
      <div class="tx-right">
        <div class="tx-amount ${cls}">${sign}${fmt(t.amount)}</div>
      </div>
    </div>`;
  }).join('');
}

// ── TRANSACTIONS PAGE ─────────────────────────────────────────
async function loadTransactions() {
  const monthVal = document.getElementById('tx-month-filter').value;
  const typeVal  = document.getElementById('tx-type-filter').value;

  let query = db.from('transactions')
    .select('*, categories(name,color)')
    .order('date', { ascending: false });

  if (monthVal) {
    const [y, m] = monthVal.split('-');
    const start = `${y}-${m}-01`;
    const end   = new Date(+y, +m, 0).toISOString().split('T')[0];
    query = query.gte('date', start).lte('date', end);
  }
  if (typeVal) query = query.eq('type', typeVal);

  const { data: txs } = await query;
  renderTxList(document.getElementById('all-transactions'), txs || []);
}

// ── ACCOUNTS ─────────────────────────────────────────────────
async function loadAccounts() {
  const { data } = await db.from('accounts').select('*').eq('is_active', true).order('sort_order');
  state.accounts = data || [];
  renderAccounts();
  populateAccountSelects();
}

function renderAccounts() {
  const el = document.getElementById('accounts-list');
  if (!state.accounts.length) {
    el.innerHTML = `<div class="empty-state">
      <div class="empty-icon">💳</div>
      <div class="empty-text">Sin cuentas aún</div>
      <button class="btn-secondary" onclick="showAddAccount()">Agregar primera cuenta</button>
    </div>`;
    return;
  }

  const typeLabels = { cash:'Efectivo', debit:'Cuenta débito', credit:'Tarjeta de crédito', savings:'Ahorro', investment:'Inversión' };

  el.innerHTML = state.accounts.map(a => `
    <div class="account-card" style="background:${a.color}22;border-color:${a.color}44">
      <div class="acc-type-label" style="color:${a.color}">${typeLabels[a.type] || a.type}</div>
      <div class="acc-name">${a.name}</div>
      <div class="acc-balance-label">Balance</div>
      <div class="acc-balance" style="color:${a.color}">${fmt(a.balance)}</div>
    </div>
  `).join('');
}

function populateAccountSelects() {
  const selects = ['tx-account', 'msi-account'];
  selects.forEach(id => {
    const el = document.getElementById(id);
    const current = el.value;
    el.innerHTML = '<option value="">Selecciona una cuenta</option>' +
      state.accounts.map(a => `<option value="${a.id}">${a.name}</option>`).join('');
    if (current) el.value = current;
  });
}

// ── CATEGORIES ───────────────────────────────────────────────
async function loadCategories() {
  const { data } = await db.from('categories').select('*').order('sort_order');
  state.categories = data || [];
  populateCategorySelect();
}

function populateCategorySelect() {
  const el = document.getElementById('tx-category');
  const type = state.selectedType;
  const isIncome = type === 'income';

  const filtered = state.categories.filter(c => c.is_income === isIncome);
  const roots    = filtered.filter(c => !c.parent_id);
  const subs     = filtered.filter(c => c.parent_id);

  let html = '<option value="">Sin categoría</option>';
  roots.forEach(r => {
    html += `<option value="${r.id}">${r.name}</option>`;
    subs.filter(s => s.parent_id === r.id).forEach(s => {
      html += `<option value="${s.id}">  ↳ ${s.name}</option>`;
    });
  });
  el.innerHTML = html;
}

// ── MSI ──────────────────────────────────────────────────────
async function loadMSI() {
  const { data: plans } = await db.from('installment_plans')
    .select('*').eq('is_active', true).order('start_date', { ascending: false });

  const el = document.getElementById('msi-list');

  if (!plans?.length) {
    document.getElementById('msi-summary').classList.add('hidden');
    el.innerHTML = `<div class="empty-state">
      <div class="empty-icon">📅</div>
      <div class="empty-text">Sin compras a meses registradas</div>
      <button class="btn-secondary" onclick="showAddMSI()">Agregar primera</button>
    </div>`;
    return;
  }

  const totalDebt    = plans.reduce((s,p) => s + ((p.installments - p.paid_count) * +p.monthly_amount), 0);
  const totalMonthly = plans.reduce((s,p) => s + +p.monthly_amount, 0);

  document.getElementById('msi-summary').classList.remove('hidden');
  document.getElementById('msi-total').textContent = fmt(totalDebt);
  document.getElementById('msi-monthly-label').textContent = `${fmt(totalMonthly)}/mes en compromisos`;

  el.innerHTML = plans.map(p => {
    const pct      = Math.round((p.paid_count / p.installments) * 100);
    const remaining = p.installments - p.paid_count;
    const nextDate  = new Date(p.start_date);
    nextDate.setMonth(nextDate.getMonth() + p.paid_count);

    return `<div class="msi-card">
      <div class="msi-card-header">
        <div>
          <div class="msi-merchant">${p.merchant}</div>
          ${p.description ? `<div style="font-size:12px;color:var(--txt3);margin-top:2px">${p.description}</div>` : ''}
        </div>
        <div class="msi-total-badge">${fmt(p.total_amount)}</div>
      </div>
      <div class="msi-progress-wrap">
        <div class="msi-progress-bar" style="width:${pct}%"></div>
      </div>
      <div class="msi-footer">
        <span>${p.paid_count} de ${p.installments} pagados (${pct}%)</span>
        <span>Quedan <strong>${fmt(remaining * +p.monthly_amount)}</strong></span>
      </div>
      <div class="msi-footer" style="margin-top:6px">
        <span>Mensualidad: <strong>${fmt(p.monthly_amount)}</strong></span>
        <span>${remaining} pagos restantes</span>
      </div>
    </div>`;
  }).join('');
}

function updateMSIPreview() {
  const amount = parseFloat(document.getElementById('msi-amount').value) || 0;
  const months = parseInt(document.getElementById('msi-months').value) || 12;
  const monthly = amount / months;

  const preview = document.getElementById('msi-preview');
  if (amount > 0) {
    preview.classList.remove('hidden');
    document.getElementById('msi-preview-amount').textContent = fmt(monthly) + '/mes';
  } else {
    preview.classList.add('hidden');
  }
}

// ── MODALS ───────────────────────────────────────────────────
function showAddTransaction() {
  populateAccountSelects();
  populateCategorySelect();
  document.getElementById('modal-transaction').classList.remove('hidden');
}

function showAddAccount() {
  document.getElementById('modal-account').classList.remove('hidden');
}

function showAddMSI() {
  populateAccountSelects();
  document.getElementById('modal-msi').classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

function selectType(type, btn) {
  state.selectedType = type;
  document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  populateCategorySelect();
}

function selectColor(color, btn) {
  state.selectedColor = color;
  document.querySelectorAll('.color-opt').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

// ── SAVE TRANSACTION ─────────────────────────────────────────
async function saveTransaction() {
  const amount   = parseFloat(document.getElementById('tx-amount').value);
  const date     = document.getElementById('tx-date').value;
  const account  = document.getElementById('tx-account').value;
  const category = document.getElementById('tx-category').value;
  const merchant = document.getElementById('tx-merchant').value.trim();
  const notes    = document.getElementById('tx-notes').value.trim();

  if (!amount || amount <= 0) return showToast('Ingresa un monto válido', 'error');
  if (!date)    return showToast('Selecciona una fecha', 'error');
  if (!account) return showToast('Selecciona una cuenta', 'error');

  document.getElementById('save-tx-text').classList.add('hidden');
  document.getElementById('save-tx-spinner').classList.remove('hidden');

  const { error } = await db.from('transactions').insert({
    user_id:     state.user.id,
    account_id:  account,
    category_id: category || null,
    type:        state.selectedType,
    amount,
    date,
    merchant:    merchant || null,
    notes:       notes || null,
  });

  document.getElementById('save-tx-text').classList.remove('hidden');
  document.getElementById('save-tx-spinner').classList.add('hidden');

  if (error) { showToast('Error al guardar: ' + error.message, 'error'); return; }

  // Update account balance
  const acc = state.accounts.find(a => a.id === account);
  if (acc) {
    const delta = state.selectedType === 'income' ? +amount : -amount;
    await db.from('accounts').update({ balance: +acc.balance + delta }).eq('id', account);
    await loadAccounts();
  }

  closeModal('modal-transaction');
  resetTransactionForm();
  showToast('Movimiento guardado ✓', 'success');

  if (state.currentPage === 'dashboard')    loadDashboard();
  if (state.currentPage === 'transactions') loadTransactions();
}

function resetTransactionForm() {
  document.getElementById('tx-amount').value   = '';
  document.getElementById('tx-merchant').value = '';
  document.getElementById('tx-notes').value    = '';
  document.getElementById('tx-date').value     = new Date().toISOString().split('T')[0];
  document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
  document.querySelector('.type-btn[data-type="expense"]').classList.add('active');
  state.selectedType = 'expense';
}

// ── SAVE ACCOUNT ─────────────────────────────────────────────
async function saveAccount() {
  const name    = document.getElementById('acc-name').value.trim();
  const type    = document.getElementById('acc-type').value;
  const balance = parseFloat(document.getElementById('acc-balance').value) || 0;

  if (!name) return showToast('Ingresa un nombre para la cuenta', 'error');

  const { error } = await db.from('accounts').insert({
    user_id: state.user.id,
    name, type, balance,
    color: state.selectedColor,
  });

  if (error) { showToast('Error: ' + error.message, 'error'); return; }

  closeModal('modal-account');
  document.getElementById('acc-name').value    = '';
  document.getElementById('acc-balance').value = '';
  showToast('Cuenta creada ✓', 'success');
  await loadAccounts();
}

// ── SAVE MSI ─────────────────────────────────────────────────
async function saveMSI() {
  const merchant    = document.getElementById('msi-merchant').value.trim();
  const totalAmount = parseFloat(document.getElementById('msi-amount').value);
  const installments = parseInt(document.getElementById('msi-months').value);
  const accountId   = document.getElementById('msi-account').value;
  const startDate   = document.getElementById('msi-date').value;

  if (!merchant)          return showToast('Ingresa una descripción', 'error');
  if (!totalAmount || totalAmount <= 0) return showToast('Ingresa un monto válido', 'error');
  if (!accountId)         return showToast('Selecciona una cuenta', 'error');
  if (!startDate)         return showToast('Selecciona una fecha de inicio', 'error');

  const { error } = await db.rpc('create_installment_plan', {
    p_user_id:      state.user.id,
    p_account_id:   accountId,
    p_category_id:  null,
    p_merchant:     merchant,
    p_description:  null,
    p_total_amount: totalAmount,
    p_installments: installments,
    p_interest_rate: 0,
    p_start_date:   startDate,
  });

  if (error) { showToast('Error: ' + error.message, 'error'); return; }

  closeModal('modal-msi');
  document.getElementById('msi-merchant').value = '';
  document.getElementById('msi-amount').value   = '';
  document.getElementById('msi-preview').classList.add('hidden');
  showToast(`Plan MSI creado — ${installments} cuotas ✓`, 'success');
  await loadMSI();
}

// ── TOAST ─────────────────────────────────────────────────────
let toastTimer;
function showToast(msg, type = '') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className   = `toast ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3000);
}

// ── FORMAT ───────────────────────────────────────────────────
function fmt(n) {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency', currency: 'MXN', minimumFractionDigits: 2
  }).format(+n || 0);
}
