// Single-user personal preferences: nickname, privacy mask, theme, PIN hash, savings config
const PREFS_KEY = 'bill.prefs';
const THEME_KEY = 'bill.theme';

export const DEFAULT_FIXED_CATEGORIES = ['住房', '医疗', '通讯', '教育'];

const DEFAULT_PREFS = {
  nickname: '',
  hideAmounts: false,
  pinHash: '',
  lastBackupAt: 0,
  savingGoal: 0,
  fixedCategories: DEFAULT_FIXED_CATEGORIES,
  dismissedAdvice: {}
};

function normalizeFixedCategories(list) {
  if (!Array.isArray(list)) return [...DEFAULT_FIXED_CATEGORIES];
  return Array.from(
    new Set(list.map((x) => String(x || '').trim()).filter(Boolean))
  );
}

function normalizeDismissed(map) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return {};
  const clean = {};
  for (const [ym, ids] of Object.entries(map)) {
    if (!/^\d{4}-\d{2}$/.test(ym) || !Array.isArray(ids)) continue;
    const valid = Array.from(new Set(ids.map((x) => String(x || '').trim()).filter(Boolean)));
    if (valid.length) clean[ym] = valid;
  }
  return clean;
}

export function getPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) {
      return {
        ...DEFAULT_PREFS,
        fixedCategories: [...DEFAULT_FIXED_CATEGORIES],
        dismissedAdvice: {}
      };
    }
    const parsed = JSON.parse(raw);
    return {
      nickname: typeof parsed?.nickname === 'string' ? parsed.nickname.trim().slice(0, 24) : '',
      hideAmounts: Boolean(parsed?.hideAmounts),
      pinHash: typeof parsed?.pinHash === 'string' ? parsed.pinHash : '',
      lastBackupAt: Number(parsed?.lastBackupAt) || 0,
      savingGoal: Math.max(0, Math.round((Number(parsed?.savingGoal) || 0) * 100) / 100),
      fixedCategories: parsed?.fixedCategories
        ? normalizeFixedCategories(parsed.fixedCategories)
        : [...DEFAULT_FIXED_CATEGORIES],
      dismissedAdvice: normalizeDismissed(parsed?.dismissedAdvice)
    };
  } catch {
    return {
      ...DEFAULT_PREFS,
      fixedCategories: [...DEFAULT_FIXED_CATEGORIES],
      dismissedAdvice: {}
    };
  }
}

export function updatePrefs(patch) {
  const cur = getPrefs();
  const next = {
    ...cur,
    ...patch
  };
  if (patch && 'savingGoal' in patch) {
    next.savingGoal = Math.max(0, Math.round((Number(patch.savingGoal) || 0) * 100) / 100);
  }
  if (patch && 'fixedCategories' in patch) {
    next.fixedCategories = normalizeFixedCategories(patch.fixedCategories);
  }
  if (patch && 'dismissedAdvice' in patch) {
    next.dismissedAdvice = normalizeDismissed(patch.dismissedAdvice);
  }
  localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  return next;
}

export function toggleFixedCategory(category) {
  const cur = getPrefs();
  const set = new Set(cur.fixedCategories);
  if (set.has(category)) set.delete(category);
  else set.add(category);
  return updatePrefs({ fixedCategories: Array.from(set) });
}

export function dismissAdviceForMonth(ym, adviceId) {
  const cur = getPrefs();
  const map = { ...cur.dismissedAdvice };
  const list = new Set(map[ym] || []);
  list.add(adviceId);
  map[ym] = Array.from(list);
  return updatePrefs({ dismissedAdvice: map });
}

export function restoreDismissedAdvice(ym) {
  const cur = getPrefs();
  const map = { ...cur.dismissedAdvice };
  delete map[ym];
  return updatePrefs({ dismissedAdvice: map });
}

export function getThemePref() {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === 'dark' || t === 'light' ? t : 'auto';
  } catch {
    return 'auto';
  }
}

export function setThemePref(mode) {
  if (mode === 'dark' || mode === 'light') {
    localStorage.setItem(THEME_KEY, mode);
    document.documentElement.dataset.theme = mode;
  } else {
    localStorage.removeItem(THEME_KEY);
    delete document.documentElement.dataset.theme;
  }
}

export function isDarkActive() {
  const pref = getThemePref();
  if (pref === 'dark') return true;
  if (pref === 'light') return false;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

// Hash 4-digit PIN with Web Crypto SHA-256 (plus deterministic fallback for non-secure HTTP LAN)
export async function hashPin(pin) {
  const input = `bill-app-pin-v1:${String(pin)}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0')) // taste-skill-ignore
      .join('');
  }
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return `fb_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}

export function getTimeGreeting(nickname = '') {
  const hour = new Date().getHours();
  let period = '你好';
  if (hour >= 5 && hour < 12) period = '早上好';
  else if (hour >= 12 && hour < 14) period = '中午好';
  else if (hour >= 14 && hour < 18) period = '下午好';
  else if (hour >= 18 && hour < 23) period = '晚上好';
  else period = '夜深了';
  return nickname ? `${period}，${nickname}` : period;
}

export function needsBackupReminder(recordCount, lastBackupAt) {
  if (!recordCount) return false;
  if (!lastBackupAt) return recordCount >= 10;
  return Date.now() - lastBackupAt > 30 * 24 * 60 * 60 * 1000;
}
