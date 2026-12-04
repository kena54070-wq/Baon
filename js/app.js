/** app.js — BAON single-page app: routing, views, events. MIT */
import * as calc from './budget.js';
import * as db from './db.js';

const view = document.getElementById('view');
const toastEl = document.getElementById('toast');

/* ---------- state: the data the screens show ---------- */
const DEFAULT_BUDGET = {
  amount: 1000, period: 'weekly', startDate: calc.toISODate(new Date()),
};
const state = { budget: DEFAULT_BUDGET, expenses: [] };

async function loadState() {
  state.budget = await db.getSetting('budget', DEFAULT_BUDGET);
  state.expenses = await db.getAllExpenses();
}

/* ---------- helpers ---------- */
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ESC[ch]);

function toast(msg, action) {
  toastEl.innerHTML = `<span>${esc(msg)}</span>`;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.onclick = action.run;
    toastEl.append(b);
  }
  toastEl.hidden = false;
  clearTimeout(toast.timer);
  const hide = () => { toastEl.hidden = true; };
  if (!action) toast.timer = setTimeout(hide, 2500);
}

/* ---------- Home pieces (FR-03) ---------- */
const STATUS_MSG = {
  ok: 'Chill ka lang, on track! ✅',
  warning: 'Hinay-hinay, 80% used ⚠️',
  over: 'Over budget na 😬',
};

function heroCard(s) {
  return `
    <section class="card hero status-${s.status}">
      <p class="muted">Remaining ${state.budget.period} baon</p>
      <p class="big">${calc.peso(s.remaining)}</p>
      <div class="bar" role="progressbar" aria-valuemin="0"
           aria-valuemax="100" aria-valuenow="${s.percentUsed}">
        <i style="width:${s.percentUsed}%"></i></div>
      <p class="muted">${STATUS_MSG[s.status]}</p>
    </section>`;
}

function statsRow(s) {
  const stat = (label, value) => `
    <div class="card stat"><span class="muted">${label}</span>
    <b>${value}</b></div>`;
  return `<section class="stats">
    ${stat('Safe to spend / day', calc.peso(s.safePerDay))}
    ${stat('Days left', s.daysLeft)}
    ${stat('Spent', calc.peso(s.spent))}
  </section>`;
}

const pct = (part, whole) =>
  Math.round((part / Math.max(whole, 1)) * 100);

function categoryCard(s) {
  const row = (c) => `
    <li><div class="item">
      <span class="emoji" aria-hidden="true">${c.emoji}</span>
      <span class="grow">${c.label}</span>
      <span class="amt">${calc.peso(c.total)}</span></div>
      <div class="catbar">
        <i style="width:${pct(c.total, s.spent)}%"></i></div></li>`;
  const body = s.byCategory.length
    ? `<ul class="list">${s.byCategory.map(row).join('')}</ul>`
    : '<p class="muted">No expenses yet. Tap + to log one.</p>';
  return `<section class="card">
    <h2>Where did my baon go?</h2>${body}</section>`;
}

/* ---------- views ---------- */
function renderHome() {
  const s = calc.summarize(state.budget, state.expenses);
  view.innerHTML = heroCard(s) + statsRow(s) + categoryCard(s);
}

function renderAdd() {
  const today = calc.toISODate(new Date());
  const cat = (c, i) => `
    <input type="radio" name="category" id="c-${c.id}"
           value="${c.id}" ${i === 0 ? 'checked' : ''}>
    <label for="c-${c.id}">${c.emoji}<br>${c.label}</label>`;
  view.innerHTML = `
    <section class="card">
      <h2>Add expense</h2>
      <form id="addForm" novalidate>
        <label>Amount (₱)
          <input class="amount-input" name="amount" type="number"
                 inputmode="decimal" step="0.01" placeholder="0.00">
        </label>
        <fieldset><legend>Category</legend>
          <div class="cats">${calc.CATEGORIES.map(cat).join('')}</div>
        </fieldset>
        <label>Note
          <input name="note" maxlength="60"
                 placeholder="e.g. Lunch sa canteen"></label>
        <label>Date
          <input name="date" type="date"
                 value="${today}" max="${today}"></label>
        <ul class="errors" id="errors"></ul>
        <button class="btn lime" type="submit">Save expense</button>
      </form>
    </section>`;
  document.getElementById('addForm').onsubmit = saveExpense;
}

async function saveExpense(ev) {
  ev.preventDefault();
  const data = Object.fromEntries(new FormData(ev.target));
  const errors = calc.validateExpense(data);
  document.getElementById('errors').innerHTML =
    errors.map((e) => `<li>${esc(e)}</li>`).join('');
  if (errors.length) return;            // stay on the form

  await db.addExpense({ ...data, amount: Number(data.amount) });
  await loadState();
  toast('Saved! 💸');
  location.hash = '#/home';
}

function renderHistory() {
  view.innerHTML = `<section class="card"><h2>History</h2>
    <p class="muted">Your expenses will be listed here.</p></section>`;
}

function renderSettings() {
  const b = state.budget;
  const opt = (p) =>
    `<option ${p === b.period ? 'selected' : ''}>${p}</option>`;
  view.innerHTML = `
    <section class="card">
      <h2>My baon</h2>
      <form id="budgetForm">
        <label>Allowance amount (₱)
          <input name="amount" type="number" min="1" step="0.01"
                 value="${b.amount}" required></label>
        <label>Every
          <select name="period">
            ${['daily', 'weekly', 'monthly'].map(opt).join('')}
          </select></label>
        <label>Starting
          <input name="startDate" type="date"
                 value="${b.startDate}" required></label>
        <button class="btn lime">Save budget</button>
      </form>
    </section>`;
  document.getElementById('budgetForm').onsubmit = saveBudget;
}

async function saveBudget(ev) {
  ev.preventDefault();
  const d = Object.fromEntries(new FormData(ev.target));
  state.budget = {
    amount: Number(d.amount), period: d.period, startDate: d.startDate,
  };
  await db.setSetting('budget', state.budget);
  toast('Budget saved ✅');
}

/* ---------- router ---------- */
const routes = {
  home: renderHome, add: renderAdd,
  history: renderHistory, settings: renderSettings,
};

async function router() {
  const name = location.hash.replace('#/', '') || 'home';
  const render = routes[name] ?? renderHome;
  document.querySelectorAll('.tabbar a').forEach((a) =>
    a.classList.toggle('active', a.dataset.route === name));
  await render();
  window.scrollTo(0, 0);
  view.focus({ preventScroll: true });
}

/* ---------- start ---------- */
window.addEventListener('hashchange', router);
await loadState();
router();