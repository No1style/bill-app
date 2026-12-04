const RECORDS_KEY = 'bill.records';
const BUDGET_KEY = 'bill.budget';

function genId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function toCents(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function formatYuan(cents) {
  return (cents / 100).toFixed(2);
}

function normalizeRecord(raw) {
  const type = raw?.type === 'income' ? 'income' : 'expense';
  const amount = Math.round(Number(raw?.amount || 0) * 100) / 100;
  return {
    id: String(raw?.id || genId()),
    type,
    amount,
    category: String(raw?.category || (type === 'income' ? '其他收入' : '其他')),
    note: String(raw?.note || '').trim(),
    date: String(raw?.date || ''),
    source: ['manual', 'wechat', 'alipay', 'csv'].includes(raw?.source) ? raw.source : 'manual',
    ...(raw?.extId ? { extId: String(raw.extId).trim() } : {}),
    createdAt: Number(raw?.createdAt) || Date.now()
  };
}

function saveRecords(records) {
  localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
}

export function getRecords() {
  try {
    const raw = localStorage.getItem(RECORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeRecord)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export function addRecord(record) {
  const list = getRecords();
  const next = normalizeRecord({ ...record, id: genId(), createdAt: Date.now() });
  list.unshift(next);
  saveRecords(list);
  return next;
}

export function updateRecord(id, patch) {
  const list = getRecords();
  const idx = list.findIndex((item) => item.id === id);
  if (idx === -1) return null;
  const updated = normalizeRecord({ ...list[idx], ...patch, id });
  list[idx] = updated;
  saveRecords(list);
  return updated;
}

export function deleteRecord(id) {
  const list = getRecords();
  const filtered = list.filter((item) => item.id !== id);
  if (filtered.length === list.length) return false;
  saveRecords(filtered);
  return true;
}

function fallbackKey(r) {
  return `${r.date}|${toCents(r.amount)}|${r.note}`;
}

export function bulkAdd(items) {
  const existing = getRecords();
  const extIds = new Set(existing.filter((r) => r.extId).map((r) => r.extId));
  const fallbackKeys = new Set(existing.map(fallbackKey));

  let added = 0;
  let skipped = 0;
  const toInsert = [];

  for (const raw of items) {
    const rec = normalizeRecord({ ...raw, id: genId(), createdAt: Date.now() });
    if (rec.amount <= 0 || !rec.date) {
      skipped += 1;
      continue;
    }
    const fKey = fallbackKey(rec);
    const dupByExt = rec.extId && extIds.has(rec.extId);
    const dupByFallback = !rec.extId && fallbackKeys.has(fKey);
    if (dupByExt || dupByFallback) {
      skipped += 1;
      continue;
    }
    if (rec.extId) extIds.add(rec.extId);
    fallbackKeys.add(fKey);
    toInsert.push(rec);
    added += 1;
  }

  if (toInsert.length > 0) {
    saveRecords([...toInsert, ...existing]);
  }
  return { added, skipped };
}

export function getBudget() {
  try {
    const raw = localStorage.getItem(BUDGET_KEY);
    if (!raw) return { monthly: 0, byCategory: {} };
    const parsed = JSON.parse(raw);
    const monthly = Math.max(0, Number(parsed?.monthly) || 0);
    const byCategory = {};
    if (parsed?.byCategory && typeof parsed.byCategory === 'object') {
      for (const [k, v] of Object.entries(parsed.byCategory)) {
        const val = Number(v);
        if (val > 0) byCategory[k] = Math.round(val * 100) / 100;
      }
    }
    return { monthly, byCategory };
  } catch {
    return { monthly: 0, byCategory: {} };
  }
}

export function setBudget(budget) {
  const normalized = {
    monthly: Math.max(0, Math.round((Number(budget?.monthly) || 0) * 100) / 100),
    byCategory: {}
  };
  if (budget?.byCategory && typeof budget.byCategory === 'object') {
    for (const [k, v] of Object.entries(budget.byCategory)) {
      const val = Number(v);
      if (val > 0) normalized.byCategory[k] = Math.round(val * 100) / 100;
    }
  }
  localStorage.setItem(BUDGET_KEY, JSON.stringify(normalized));
  return normalized;
}

export function exportJSON(savingsConfig = null) {
  const payload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    records: getRecords(),
    budget: getBudget()
  };
  if (savingsConfig && typeof savingsConfig === 'object') {
    payload.savingsConfig = {
      savingGoal: Math.max(0, Number(savingsConfig.savingGoal) || 0),
      fixedCategories: Array.isArray(savingsConfig.fixedCategories)
        ? savingsConfig.fixedCategories
        : []
    };
  }
  return JSON.stringify(payload, null, 2);
}

export function importJSON(text) {
  const parsed = JSON.parse(text);
  const incomingRecords = Array.isArray(parsed) ? parsed : parsed?.records;
  if (!Array.isArray(incomingRecords)) {
    throw new Error('无效的备份 JSON 格式');
  }
  const normalized = incomingRecords.map(normalizeRecord);
  saveRecords(normalized);
  if (parsed && !Array.isArray(parsed) && parsed.budget) {
    setBudget(parsed.budget);
  }
  const savingsConfig =
    parsed && !Array.isArray(parsed) && parsed.savingsConfig && typeof parsed.savingsConfig === 'object'
      ? parsed.savingsConfig
      : null;
  return { count: normalized.length, savingsConfig };
}

export function clearAll() {
  localStorage.removeItem(RECORDS_KEY);
  localStorage.removeItem(BUDGET_KEY);
}
