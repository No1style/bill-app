import { getCategories } from './categories.js';
import {
  getRecords,
  addRecord,
  updateRecord,
  deleteRecord,
  bulkAdd,
  getBudget,
  setBudget,
  exportJSON,
  importJSON,
  clearAll
} from './store.js';
import { decodeFile, parseBill } from './importer.js';
import { iconSvg } from './icons.js';
import {
  getPrefs,
  updatePrefs,
  setThemePref,
  isDarkActive,
  toggleFixedCategory,
  dismissAdviceForMonth,
  restoreDismissedAdvice
} from './prefs.js';
import { analyzeSavings } from './savings.js';
import { createPinLockController } from './lock.js';
import {
  formatMonthLabel,
  getMonthTotals,
  getOverBudgetAlerts,
  renderLedgerRows,
  renderListView,
  renderStatsView,
  renderBudgetView,
  renderBudgetLiveCard,
  renderSettingsView
} from './views.js';

function twoDigit(n) {
  return String(n).padStart(2, '0'); // taste-skill-ignore
}

function localMonthNow() {
  const d = new Date();
  return `${d.getFullYear()}-${twoDigit(d.getMonth() + 1)}`;
}

function localDateTimeOffset(dayDelta = 0) {
  const d = new Date();
  d.setDate(d.getDate() + dayDelta);
  return `${d.getFullYear()}-${twoDigit(d.getMonth() + 1)}-${twoDigit(d.getDate())}T${twoDigit(d.getHours())}:${twoDigit(d.getMinutes())}`;
}

function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${twoDigit(d.getMonth() + 1)}`;
}

const state = {
  tab: 'list',
  month: localMonthNow(),
  search: '',
  filterType: 'all',
  filterCategory: 'all',
  editingId: null,
  dialogType: 'expense',
  dialogCategory: '餐饮',
  pendingImport: null
};

const els = {
  headerMonthLabel: document.getElementById('headerMonthLabel'),
  privacyBtn: document.getElementById('privacyToggleBtn'),
  themeBtn: document.getElementById('themeToggleBtn'),
  mainView: document.getElementById('mainView'),
  fabAdd: document.getElementById('fabAdd'),
  dialog: document.getElementById('recordDialog'),
  dialogTitle: document.getElementById('dialogTitle'),
  form: document.getElementById('recordForm'),
  closeDialogBtn: document.getElementById('closeDialogBtn'),
  amountInput: document.getElementById('amountInput'),
  amountKeypad: document.getElementById('amountKeypad'),
  categoryGrid: document.getElementById('categoryGrid'),
  dateInput: document.getElementById('dateInput'),
  noteInput: document.getElementById('noteInput'),
  formError: document.getElementById('formError'),
  deleteBtn: document.getElementById('deleteRecordBtn'),
  toast: document.getElementById('toast')
};

let toastTimer = null;
function showToast(msg, duration = 3000) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, duration);
}

const pinLock = createPinLockController({
  onDone: () => render(),
  onToast: (msg) => showToast(msg)
});

function syncHeaderControls() {
  const prefs = getPrefs();
  els.headerMonthLabel.textContent = formatMonthLabel(state.month);
  els.privacyBtn.innerHTML = iconSvg(prefs.hideAmounts ? 'eyeOff' : 'eye', 18);
  els.privacyBtn.setAttribute('aria-pressed', String(prefs.hideAmounts));
  els.privacyBtn.title = prefs.hideAmounts ? '当前已隐藏金额，点击显示' : '点击一键隐藏金额';

  const dark = isDarkActive();
  els.themeBtn.innerHTML = iconSvg(dark ? 'sun' : 'moon', 18);
  els.themeBtn.title = dark ? '切换到浅色纸面' : '切换到深色墨黑';
}

function getFilteredMonthRecords(monthRecs) {
  const kw = state.search.trim().toLowerCase();
  return monthRecs.filter((r) => {
    if (state.filterType !== 'all' && r.type !== state.filterType) return false;
    if (state.filterCategory !== 'all' && r.category !== state.filterCategory) return false;
    if (kw) {
      const hay = `${r.note} ${r.category} ${r.amount.toFixed(2)}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
}

function render() {
  syncHeaderControls();
  document.querySelectorAll('.nav-item').forEach((link) => {
    link.classList.toggle('active', link.dataset.tab === state.tab);
  });

  const allRecords = getRecords();
  const monthRecs = allRecords.filter((r) => r.date.startsWith(state.month));
  const budget = getBudget();
  const prefs = getPrefs();
  const savings = analyzeSavings({
    allRecords,
    month: state.month,
    budget,
    config: {
      savingGoal: prefs.savingGoal,
      fixedCategories: prefs.fixedCategories,
      dismissedIds: prefs.dismissedAdvice?.[state.month] || []
    },
    hideAmounts: prefs.hideAmounts
  });

  if (state.tab === 'list') {
    els.mainView.innerHTML = renderListView({ state, allRecords, monthRecs, budget, prefs, savings });
  } else if (state.tab === 'stats') {
    els.mainView.innerHTML = renderStatsView({ state, allRecords, monthRecs, prefs, shiftMonth, savings });
  } else if (state.tab === 'budget') {
    els.mainView.innerHTML = renderBudgetView({ state, monthRecs, budget, prefs });
  } else if (state.tab === 'settings') {
    els.mainView.innerHTML = renderSettingsView({ state, allRecords, prefs });
  }
}

function renderCategoryGrid() {
  const cats = getCategories(state.dialogType);
  if (!cats.some((c) => c.name === state.dialogCategory)) {
    state.dialogCategory = cats[0].name;
  }
  els.categoryGrid.innerHTML = cats
    .map(
      (c) => `
        <button type="button" class="cat-btn ${c.name === state.dialogCategory ? 'active' : ''}" data-cat="${c.name}" style="border-top-color:${c.color}">
          ${iconSvg(c.icon, 18)}
          <span>${c.name}</span>
        </button>
      `
    )
    .join('');

  document.querySelectorAll('.type-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.type === state.dialogType);
  });
}

function openRecordDialog(record = null) {
  els.formError.hidden = true;
  if (record) {
    state.editingId = record.id;
    state.dialogType = record.type;
    state.dialogCategory = record.category;
    els.dialogTitle.textContent = '编辑账单';
    els.amountInput.value = record.amount.toFixed(2);
    els.dateInput.value = record.date || localDateTimeOffset(0);
    els.noteInput.value = record.note || '';
    els.deleteBtn.hidden = false;
  } else {
    state.editingId = null;
    state.dialogType = 'expense';
    state.dialogCategory = '餐饮';
    els.dialogTitle.textContent = '记一笔';
    els.amountInput.value = '';
    els.dateInput.value = localDateTimeOffset(0);
    els.noteInput.value = '';
    els.deleteBtn.hidden = true;
  }
  renderCategoryGrid();
  els.dialog.showModal();
  setTimeout(() => els.amountInput.focus(), 40);
}

function downloadFile(filename, content) {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function handleCsvFile(file) {
  if (!file) return;
  if (/\.xlsx?$/i.test(file.name)) {
    showToast('请先用 Excel 或 WPS 将账单另存为 CSV 后导入', 4000);
    return;
  }
  try {
    const buf = await file.arrayBuffer();
    const text = decodeFile(buf);
    state.pendingImport = parseBill(text);
    render();
  } catch (err) {
    showToast(err.message || 'CSV 解析失败', 4000);
  }
}

function loadSampleRecords() {
  const ym = state.month;
  const prevYm = shiftMonth(ym, -1);
  const samples = [
    { type: 'expense', amount: 180, category: '购物', note: '日用收纳', date: `${prevYm}-12T15:00`, source: 'wechat', extId: `demo-${prevYm}-1` },
    { type: 'expense', amount: 2600, category: '住房', note: '上月房租', date: `${prevYm}-01T10:30`, source: 'alipay', extId: `demo-${prevYm}-2` },
    { type: 'income', amount: 12800, category: '工资', note: '月度薪资入账', date: `${ym}-01T10:00`, source: 'manual', extId: `demo-${ym}-1` },
    { type: 'expense', amount: 2600, category: '住房', note: '本月房租与物业费', date: `${ym}-01T10:30`, source: 'alipay', extId: `demo-${ym}-2` },
    { type: 'expense', amount: 19.9, category: '餐饮', note: '瑞幸咖啡 · 生椰拿铁', date: `${ym}-01T09:10`, source: 'wechat', extId: `demo-${ym}-3` },
    { type: 'expense', amount: 42.5, category: '餐饮', note: '美团外卖 · 牛肉饭套餐', date: `${ym}-02T12:20`, source: 'wechat', extId: `demo-${ym}-4` },
    { type: 'expense', amount: 18.0, category: '交通', note: '地铁通勤往返', date: `${ym}-02T18:45`, source: 'alipay', extId: `demo-${ym}-5` },
    { type: 'expense', amount: 19.9, category: '餐饮', note: '瑞幸咖啡 · 冰美式', date: `${ym}-03T09:05`, source: 'wechat', extId: `demo-${ym}-6` },
    { type: 'expense', amount: 349.0, category: '购物', note: '蓝牙耳机与家居补货', date: `${ym}-03T20:15`, source: 'wechat', extId: `demo-${ym}-7` },
    { type: 'expense', amount: 22.0, category: '餐饮', note: '瑞幸咖啡 · 丝绒拿铁', date: `${ym}-04T09:10`, source: 'wechat', extId: `demo-${ym}-8` },
    { type: 'income', amount: 88.0, category: '红包', note: '好友聚餐回款', date: `${ym}-04T14:20`, source: 'wechat', extId: `demo-${ym}-9` },
    { type: 'expense', amount: 64.0, category: '娱乐', note: '周末电影票', date: `${ym}-04T19:30`, source: 'manual', extId: `demo-${ym}-10` }
  ];
  const { added } = bulkAdd(samples);
  if (!getBudget().monthly) {
    setBudget({ monthly: 4000, byCategory: { 餐饮: 1200 } });
  }
  showToast(added ? `已载入 ${added} 条示例账单` : '示例账单已存在');
  render();
}

function applyKeypadKey(key) {
  let val = String(els.amountInput.value || '');
  if (key === 'back') {
    els.amountInput.value = val.slice(0, -1);
    return;
  }
  if (key === '.') {
    if (val.includes('.')) return;
    els.amountInput.value = val ? `${val}.` : '0.';
    return;
  }
  if (/^\d$/.test(key)) {
    const [, dec] = val.split('.');
    if (dec && dec.length >= 2) return;
    if (val.replace('.', '').length >= 9) return;
    els.amountInput.value = val === '0' ? key : `${val}${key}`;
  }
}

function syncTabFromHash() {
  const raw = (window.location.hash || '#list').replace(/^#/, '');
  state.tab = ['list', 'stats', 'budget', 'settings'].includes(raw) ? raw : 'list';
  render();
}

// Header controls
document.querySelectorAll('[data-month-nav]').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.month = shiftMonth(state.month, btn.dataset.monthNav === 'prev' ? -1 : 1);
    render();
  });
});

els.privacyBtn.addEventListener('click', () => {
  const next = !getPrefs().hideAmounts;
  updatePrefs({ hideAmounts: next });
  showToast(next ? '已开启金额隐私遮罩' : '已恢复显示真实金额', 2000);
  render();
});

els.themeBtn.addEventListener('click', () => {
  const next = isDarkActive() ? 'light' : 'dark';
  setThemePref(next);
  syncHeaderControls();
});

els.fabAdd.addEventListener('click', () => openRecordDialog());
els.closeDialogBtn.addEventListener('click', () => els.dialog.close());

els.amountInput.addEventListener('input', () => {
  const cleaned = els.amountInput.value
    .replace(/[^\d.]/g, '')
    .replace(/(\..*)\./g, '$1')
    .replace(/^(\d{0,9})(?:\.(\d{0,2}))?.*$/, (_, intPart, decPart) =>
      decPart !== undefined ? `${intPart}.${decPart}` : intPart
    );
  if (cleaned !== els.amountInput.value) {
    els.amountInput.value = cleaned;
  }
});

// Record dialog controls
document.querySelector('.type-switch').addEventListener('click', (e) => {
  const btn = e.target.closest('.type-btn');
  if (!btn) return;
  state.dialogType = btn.dataset.type;
  renderCategoryGrid();
});

els.categoryGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('.cat-btn');
  if (!btn) return;
  state.dialogCategory = btn.dataset.cat;
  renderCategoryGrid();
});

els.form.addEventListener('click', (e) => {
  const quickDate = e.target.closest('[data-quick-date]');
  if (quickDate) {
    els.dateInput.value = localDateTimeOffset(quickDate.dataset.quickDate === 'yesterday' ? -1 : 0);
    return;
  }
  const kp = e.target.closest('[data-kp]');
  if (kp) {
    applyKeypadKey(kp.dataset.kp);
  }
});

els.form.addEventListener('submit', (e) => {
  e.preventDefault();
  const amount = Math.round(parseFloat(els.amountInput.value) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    els.formError.textContent = '请输入大于 0 的金额';
    els.formError.hidden = false;
    return;
  }
  const date = els.dateInput.value || localDateTimeOffset(0);
  const payload = {
    type: state.dialogType,
    amount,
    category: state.dialogCategory,
    date,
    note: els.noteInput.value.trim(),
    source: 'manual'
  };

  if (state.editingId) {
    updateRecord(state.editingId, payload);
    showToast('已更新账单');
  } else {
    addRecord(payload);
    const targetMonth = date.slice(0, 7);
    const monthRecs = getRecords().filter((r) => r.date.startsWith(targetMonth));
    const alerts = getOverBudgetAlerts(monthRecs, getBudget());
    if (alerts.length && payload.type === 'expense') {
      showToast(`预算超支提醒：${alerts[0]}`, 4200);
    } else {
      showToast('已保存');
    }
  }

  state.month = date.slice(0, 7);
  els.dialog.close();
  render();
});

els.deleteBtn.addEventListener('click', () => {
  if (!state.editingId) return;
  if (!window.confirm('确认删除这条账单记录？')) return;
  deleteRecord(state.editingId);
  els.dialog.close();
  showToast('已删除');
  render();
});

// Main view delegated interactions
els.mainView.addEventListener('click', (e) => {
  const gotoSavings = e.target.closest('[data-goto-savings]');
  if (gotoSavings) {
    window.location.hash = '#stats';
    setTimeout(() => {
      document.getElementById('savingsSection')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    return;
  }

  const dismissBtn = e.target.closest('[data-dismiss-advice]');
  if (dismissBtn) {
    dismissAdviceForMonth(state.month, dismissBtn.dataset.dismissAdvice);
    showToast('本月已忽略该建议', 2400);
    render();
    return;
  }

  const fixedBtn = e.target.closest('[data-toggle-fixed-cat]');
  if (fixedBtn) {
    const cat = fixedBtn.dataset.toggleFixedCat;
    const updated = toggleFixedCategory(cat);
    const isNowFixed = updated.fixedCategories.includes(cat);
    showToast(`已将「${cat}」标记为${isNowFixed ? '刚性' : '弹性'}支出`, 2000);
    render();
    return;
  }

  const adviceBtn = e.target.closest('[data-advice-action]');
  if (adviceBtn) {
    const act = adviceBtn.dataset.adviceAction;
    if (act === 'filter') {
      state.filterType = 'expense';
      state.filterCategory = adviceBtn.dataset.adviceCat || 'all';
      state.search = adviceBtn.dataset.adviceKw || '';
      window.location.hash = '#list';
      return;
    }
    if (act === 'set-budget') {
      const cat = adviceBtn.dataset.adviceCat;
      const limit = Number(adviceBtn.dataset.adviceBudget) || 0;
      if (cat && limit > 0) {
        const cur = getBudget();
        setBudget({
          monthly: cur.monthly,
          byCategory: { ...cur.byCategory, [cat]: limit }
        });
        showToast(`已将「${cat}」月预算设为 ¥${limit}`, 3000);
        render();
      }
      return;
    }
  }

  const gotoBtn = e.target.closest('[data-goto]');
  if (gotoBtn) {
    window.location.hash = `#${gotoBtn.dataset.goto}`;
    return;
  }

  const segBtn = e.target.closest('[data-filter-type]');
  if (segBtn) {
    state.filterType = segBtn.dataset.filterType;
    render();
    return;
  }

  const jumpCat = e.target.closest('[data-jump-cat]');
  if (jumpCat) {
    state.filterType = 'expense';
    state.filterCategory = jumpCat.dataset.jumpCat;
    window.location.hash = '#list';
    return;
  }

  const themeBtn = e.target.closest('[data-set-theme]');
  if (themeBtn) {
    setThemePref(themeBtn.dataset.setTheme);
    render();
    return;
  }

  const row = e.target.closest('[data-edit-id]');
  if (row) {
    const rec = getRecords().find((r) => r.id === row.dataset.editId);
    if (rec) openRecordDialog(rec);
    return;
  }

  const targetId = e.target.closest('button')?.id;
  if (!targetId) return;

  if (targetId === 'emptyAddBtn') {
    openRecordDialog();
  } else if (targetId === 'loadSampleBtn' || targetId === 'loadSampleSettingsBtn') {
    loadSampleRecords();
  } else if (targetId === 'resetFilterBtn') {
    state.search = '';
    state.filterType = 'all';
    state.filterCategory = 'all';
    render();
  } else if (targetId === 'setupPinBtn' || targetId === 'changePinBtn') {
    pinLock.startSetup();
  } else if (targetId === 'disablePinBtn') {
    pinLock.startDisable();
  } else if (targetId === 'settingsPrivacyBtn') {
    const next = !getPrefs().hideAmounts;
    updatePrefs({ hideAmounts: next });
    showToast(next ? '已开启金额隐私遮罩' : '已恢复显示真实金额');
    render();
  } else if (targetId === 'confirmImportBtn' && state.pendingImport) {
    const { added, skipped } = bulkAdd(state.pendingImport.records);
    const firstDate = state.pendingImport.records[0]?.date;
    if (firstDate) state.month = firstDate.slice(0, 7);
    const monthRecs = getRecords().filter((r) => r.date.startsWith(state.month));
    const alerts = getOverBudgetAlerts(monthRecs, getBudget());
    state.pendingImport = null;
    render();
    if (alerts.length) {
      showToast(`新增 ${added} 条，重复 ${skipped} 条 · ${alerts[0]}`, 4500);
    } else {
      showToast(`新增 ${added} 条，重复 ${skipped} 条`);
    }
  } else if (targetId === 'cancelImportBtn') {
    state.pendingImport = null;
    render();
  } else if (targetId === 'restoreAdviceBtn') {
    restoreDismissedAdvice(state.month);
    showToast('已恢复本月所有省钱建议');
    render();
  } else if (targetId === 'exportJsonBtn') {
    const d = new Date();
    const stamp = `${d.getFullYear()}${twoDigit(d.getMonth() + 1)}${twoDigit(d.getDate())}`;
    const prefs = getPrefs();
    downloadFile(
      `bill-backup-${stamp}.json`,
      exportJSON({ savingGoal: prefs.savingGoal, fixedCategories: prefs.fixedCategories })
    );
    updatePrefs({ lastBackupAt: Date.now() });
    showToast('已导出 JSON 备份文件');
    render();
  } else if (targetId === 'clearAllBtn') {
    if (!window.confirm('确定要清空所有账单与预算数据吗？')) return;
    if (!window.confirm('此操作不可恢复，请再次确认清空全部数据！')) return;
    clearAll();
    state.pendingImport = null;
    showToast('已清空所有数据');
    render();
  }
});

// Live search (partial DOM update preserves IME & focus) and live budget meter preview
els.mainView.addEventListener('input', (e) => {
  if (e.target.id === 'searchInput') {
    state.search = e.target.value;
    const monthRecs = getRecords().filter((r) => r.date.startsWith(state.month));
    const filtered = getFilteredMonthRecords(monthRecs);
    const stream = document.getElementById('ledgerStream');
    if (stream) {
      stream.innerHTML = renderLedgerRows(filtered, getPrefs().hideAmounts, monthRecs.length > 0);
    }
    const countLabel = document.getElementById('filterCountLabel');
    if (countLabel) {
      countLabel.textContent = `当前显示 ${filtered.length} / ${monthRecs.length} 笔`;
    }
    return;
  }

  if (e.target.id === 'monthlyBudgetInput') {
    const liveCard = document.getElementById('budgetLiveCard');
    if (liveCard) {
      const monthRecs = getRecords().filter((r) => r.date.startsWith(state.month));
      const { expenseCents } = getMonthTotals(monthRecs);
      liveCard.outerHTML = renderBudgetLiveCard(
        expenseCents,
        Number(e.target.value) || 0,
        getPrefs().hideAmounts
      );
    }
  }
});

els.mainView.addEventListener('change', async (e) => {
  if (e.target.id === 'filterCatSelect') {
    state.filterCategory = e.target.value;
    render();
    return;
  }
  if (e.target.id === 'csvFileInput') {
    const file = e.target.files?.[0];
    await handleCsvFile(file);
    e.target.value = '';
    return;
  }
  if (e.target.id === 'restoreJsonInput') {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { count, savingsConfig } = importJSON(text);
      if (savingsConfig) {
        updatePrefs({
          savingGoal: savingsConfig.savingGoal,
          fixedCategories: savingsConfig.fixedCategories
        });
      }
      showToast(`已恢复 ${count} 条账单记录`);
      render();
    } catch (err) {
      showToast(err.message || 'JSON 备份格式无效', 4000);
    }
    e.target.value = '';
  }
});

// CSV drag-and-drop in Settings
els.mainView.addEventListener('dragover', (e) => {
  const zone = e.target.closest('#csvDropzone');
  if (!zone) return;
  e.preventDefault();
  zone.classList.add('is-dragover');
});

els.mainView.addEventListener('dragleave', (e) => {
  const zone = e.target.closest('#csvDropzone');
  if (!zone) return;
  zone.classList.remove('is-dragover');
});

els.mainView.addEventListener('drop', async (e) => {
  const zone = e.target.closest('#csvDropzone');
  if (!zone) return;
  e.preventDefault();
  zone.classList.remove('is-dragover');
  const file = e.dataTransfer?.files?.[0];
  await handleCsvFile(file);
});

els.mainView.addEventListener('submit', (e) => {
  if (e.target.id === 'budgetForm') {
    e.preventDefault();
    const monthly = Number(document.getElementById('monthlyBudgetInput')?.value) || 0;
    const byCategory = {};
    document.querySelectorAll('[data-cat-budget]').forEach((input) => {
      const val = Number(input.value);
      if (val > 0) byCategory[input.dataset.catBudget] = val;
    });
    setBudget({ monthly, byCategory });
    showToast('预算设置已保存');
    render();
    return;
  }

  if (e.target.id === 'nicknameForm') {
    e.preventDefault();
    const nickname = (document.getElementById('nicknameInput')?.value || '').trim().slice(0, 20);
    updatePrefs({ nickname });
    showToast(nickname ? `已设置首页称呼为「${nickname}」` : '已清空称呼');
    render();
    return;
  }

  if (e.target.id === 'savingGoalForm') {
    e.preventDefault();
    const goal = Math.max(0, Number(document.getElementById('savingGoalInput')?.value) || 0);
    updatePrefs({ savingGoal: goal });
    showToast(goal > 0 ? `已设定本月存钱目标 ¥${goal}` : '已取消存钱目标');
    render();
  }
});

// Desktop shortcut: press N to open quick record dialog
window.addEventListener('keydown', (e) => {
  if (pinLock.isLocked() || els.dialog.open) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = (document.activeElement?.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  if (e.key === 'n' || e.key === 'N') {
    e.preventDefault();
    openRecordDialog();
  }
});

// Request persistent browser storage for offline phone durability
if (navigator.storage?.persist) {
  navigator.storage.persist().catch(() => {});
}

window.addEventListener('hashchange', syncTabFromHash);
syncTabFromHash();
pinLock.lockIfEnabled();
