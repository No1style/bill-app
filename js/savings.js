import { toCents, formatYuan } from './store.js';

export const DEFAULT_FIXED_CATEGORIES = ['住房', '医疗', '通讯', '教育'];

const PRIORITY_RANK = { high: 3, medium: 2, low: 1 };

function fmt(cents, hideAmounts = false) {
  if (hideAmounts) return '****';
  return `¥${formatYuan(Math.abs(cents))}`;
}

function roundTo50Yuan(cents) {
  const yuan = Math.max(100, Math.round(cents / 5000) * 50);
  return yuan;
}

function parseYearMonth(ym) {
  const [y, m] = String(ym || '').split('-').map(Number);
  return { y: y || 2026, m: m || 1 };
}

function shiftMonthYm(ym, delta) {
  const { y, m } = parseYearMonth(ym);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; // taste-skill-ignore
}

function extractMerchantKey(note = '') {
  const clean = String(note || '')
    .trim()
    .split(/[·\-—/|,，、\s]+/)[0]
    ?.trim() || '';
  if (clean.length < 2 || /^\d+(\.\d+)?$/.test(clean)) return '';
  return clean.slice(0, 12);
}

function getMonthContext(month, today = new Date()) {
  const { y, m } = parseYearMonth(month);
  const daysInMonth = new Date(y, m, 0).getDate();
  const isCurrentMonth = today.getFullYear() === y && today.getMonth() + 1 === m;
  const isFutureMonth =
    today.getFullYear() < y || (today.getFullYear() === y && today.getMonth() + 1 < m);
  const elapsedDays = isCurrentMonth
    ? Math.max(1, today.getDate())
    : isFutureMonth
      ? 0
      : daysInMonth;
  const remainingDays = isCurrentMonth ? Math.max(1, daysInMonth - today.getDate() + 1) : 0;
  return { daysInMonth, isCurrentMonth, isFutureMonth, elapsedDays, remainingDays };
}

export function analyzeSavings({
  allRecords = [],
  month,
  budget = { monthly: 0, byCategory: {} },
  config = {},
  today = new Date(),
  hideAmounts = false
}) {
  const fixedSet = new Set(
    Array.isArray(config.fixedCategories) ? config.fixedCategories : DEFAULT_FIXED_CATEGORIES
  );
  const savingGoalCents = toCents(config.savingGoal || 0);
  const dismissedSet = new Set(Array.isArray(config.dismissedIds) ? config.dismissedIds : []);
  const { daysInMonth, isCurrentMonth, elapsedDays, remainingDays } = getMonthContext(month, today);

  const monthRecords = allRecords.filter((r) => String(r.date || '').startsWith(month));
  const expenses = monthRecords.filter((r) => r.type !== 'income');
  const incomes = monthRecords.filter((r) => r.type === 'income');

  let fixedCents = 0;
  let flexibleCents = 0;
  let incomeCents = 0;
  let flexibleCount = 0;
  const flexByCat = new Map();

  for (const r of incomes) incomeCents += toCents(r.amount);
  for (const r of expenses) {
    const c = toCents(r.amount);
    if (fixedSet.has(r.category)) {
      fixedCents += c;
    } else {
      flexibleCents += c;
      flexibleCount += 1;
      if (!flexByCat.has(r.category)) flexByCat.set(r.category, []);
      flexByCat.get(r.category).push(r);
    }
  }

  const totalExpenseCents = fixedCents + flexibleCents;
  const fixedPct = totalExpenseCents > 0 ? Math.round((fixedCents / totalExpenseCents) * 100) : 0;
  const flexiblePct = totalExpenseCents > 0 ? 100 - fixedPct : 0;

  // Noise-resistant projection: fixed lump sums are NOT multiplied; only daily flexible flow scales
  const projectedFlexibleCents =
    isCurrentMonth && elapsedDays > 0
      ? Math.round((flexibleCents / elapsedDays) * daysInMonth)
      : flexibleCents;
  const projectedTotalCents = fixedCents + projectedFlexibleCents;
  const monthlyBudgetCents = toCents(budget?.monthly || 0);
  const currentBalanceCents = incomeCents - totalExpenseCents;
  const projectedBalanceCents = incomeCents - projectedTotalCents;

  // Saving goal status
  let goalStatus = 'unset'; // 'unset' | 'need-income' | 'on-track' | 'at-risk'
  let goalGapCents = 0;
  let dailyFlexibleCapCents = null;
  if (savingGoalCents > 0) {
    if (incomeCents <= 0) {
      goalStatus = 'need-income';
    } else if (projectedBalanceCents >= savingGoalCents) {
      goalStatus = 'on-track';
    } else {
      goalStatus = 'at-risk';
      goalGapCents = savingGoalCents - projectedBalanceCents;
      if (isCurrentMonth && remainingDays > 0) {
        const allowedRemainTotal = Math.max(0, incomeCents - savingGoalCents - totalExpenseCents);
        dailyFlexibleCapCents = Math.floor(allowedRemainTotal / remainingDays);
      }
    }
  }

  const candidates = [];

  // Rule 1A: Monthly budget pace forecast
  if (isCurrentMonth && monthlyBudgetCents > 0) {
    if (totalExpenseCents > monthlyBudgetCents) {
      const overCents = totalExpenseCents - monthlyBudgetCents;
      candidates.push({
        id: 'forecast-budget-over',
        priority: 'high',
        kind: 'forecast',
        title: `月总预算已超支 ${fmt(overCents, hideAmounts)}`,
        detail: `本月累计支出 ${fmt(totalExpenseCents, hideAmounts)}（刚性 ${fmt(fixedCents, hideAmounts)} + 弹性 ${fmt(flexibleCents, hideAmounts)}），建议暂停非必要弹性消费。`,
        potentialSaveCents: Math.min(overCents, Math.round(flexibleCents * 0.3)),
        action: { type: 'goto-budget', label: '查看预算' }
      });
    } else if (projectedTotalCents > monthlyBudgetCents && elapsedDays >= 2) {
      const projectedOverCents = projectedTotalCents - monthlyBudgetCents;
      const remainBudget = Math.max(0, monthlyBudgetCents - totalExpenseCents);
      const dailyBudgetLeft = Math.floor(remainBudget / remainingDays);
      const currentDailyFlex = Math.round(flexibleCents / elapsedDays);
      const dailyCutCents = Math.max(100, currentDailyFlex - dailyBudgetLeft);
      candidates.push({
        id: 'forecast-budget-pace',
        priority: 'high',
        kind: 'forecast',
        title: `按当前消费速度，月底预计超预算 ${fmt(projectedOverCents, hideAmounts)}`,
        detail: `刚性支出 ${fmt(fixedCents, hideAmounts)} 保持稳定，弹性日均 ${fmt(currentDailyFlex, hideAmounts)}；接下来 ${remainingDays} 天每天少花 ${fmt(dailyCutCents, hideAmounts)}（控制在 ${fmt(dailyBudgetLeft, hideAmounts)}/天内）即可守住预算。`,
        potentialSaveCents: projectedOverCents,
        action: { type: 'goto-budget', label: '调整月预算' }
      });
    }
  }

  // Rule 1B: Saving goal gap forecast
  if (goalStatus === 'at-risk' && goalGapCents > 0) {
    const capNote =
      dailyFlexibleCapCents !== null
        ? `剩余 ${remainingDays} 天需将日均弹性支出压到 ${fmt(dailyFlexibleCapCents, hideAmounts)} 以内。`
        : `建议下月提前把核心弹性分类设好预算上限。`;
    candidates.push({
      id: 'forecast-saving-goal',
      priority: 'high',
      kind: 'goal',
      title: `距离本月存钱目标还差 ${fmt(goalGapCents, hideAmounts)}`,
      detail: `本月目标存入 ${fmt(savingGoalCents, hideAmounts)}，按当前速度月底预计结余 ${fmt(projectedBalanceCents, hideAmounts)}。${capNote}`,
      potentialSaveCents: goalGapCents,
      action: { type: 'goto-budget', label: '收紧分类预算' }
    });
  }

  // Rule 2: Latte factor (high-frequency small flexible expenses <= ¥60)
  const smallFlex = expenses.filter((r) => !fixedSet.has(r.category) && toCents(r.amount) <= 6000);
  const merchantGroups = new Map();
  for (const r of smallFlex) {
    const key = extractMerchantKey(r.note);
    if (!key) continue;
    if (!merchantGroups.has(key)) merchantGroups.set(key, { key, category: r.category, count: 0, totalCents: 0 });
    const g = merchantGroups.get(key);
    g.count += 1;
    g.totalCents += toCents(r.amount);
  }

  const coveredLatteCats = new Set();
  const topMerchants = Array.from(merchantGroups.values())
    .filter((g) => g.count >= 3 && g.totalCents >= 4500)
    .sort((a, b) => b.totalCents - a.totalCents)
    .slice(0, 2);

  for (const g of topMerchants) {
    coveredLatteCats.add(g.category);
    const annualCents = g.totalCents * 12;
    const saveCents = Math.round(g.totalCents * 0.4);
    candidates.push({
      id: `latte-merchant-${g.key}`,
      priority: 'medium',
      kind: 'latte',
      title: `「${g.key}」本月高频小额 ${g.count} 笔，累计 ${fmt(g.totalCents, hideAmounts)}`,
      detail: `看似单笔不高，按此频次折算一年约 ${fmt(annualCents, hideAmounts)}；将频次减少约四成，每月可多留 ${fmt(saveCents, hideAmounts)}。`,
      potentialSaveCents: saveCents,
      action: { type: 'filter', label: `查看这 ${g.count} 笔`, keyword: g.key }
    });
  }

  const catSmallGroups = new Map();
  for (const r of smallFlex) {
    if (coveredLatteCats.has(r.category)) continue;
    if (!catSmallGroups.has(r.category)) catSmallGroups.set(r.category, { category: r.category, count: 0, totalCents: 0 });
    const g = catSmallGroups.get(r.category);
    g.count += 1;
    g.totalCents += toCents(r.amount);
  }
  const topSmallCat = Array.from(catSmallGroups.values())
    .filter((g) => g.count >= 4 && g.totalCents >= 8000)
    .sort((a, b) => b.totalCents - a.totalCents)[0];

  if (topSmallCat) {
    const saveCents = Math.round(topSmallCat.totalCents * 0.35);
    candidates.push({
      id: `latte-cat-${topSmallCat.category}`,
      priority: 'medium',
      kind: 'latte',
      title: `「${topSmallCat.category}」小额高频 ${topSmallCat.count} 笔，合计 ${fmt(topSmallCat.totalCents, hideAmounts)}`,
      detail: `单笔均在 ¥60 以内但频次偏密，按此习惯年化约 ${fmt(topSmallCat.totalCents * 12, hideAmounts)}；合并下单或每周减 1–2 次约可月省 ${fmt(saveCents, hideAmounts)}。`,
      potentialSaveCents: saveCents,
      action: { type: 'filter', label: `查看${topSmallCat.category}流水`, category: topSmallCat.category }
    });
  }

  // Rule 3: Month-over-month category spike (vs up to 3 recent prior months with expenses)
  const priorMonths = [];
  for (let i = 1; i <= 6 && priorMonths.length < 3; i += 1) {
    const ym = shiftMonthYm(month, -i);
    const hasExp = allRecords.some((r) => r.type !== 'income' && String(r.date || '').startsWith(ym));
    if (hasExp) priorMonths.push(ym);
  }

  if (priorMonths.length > 0) {
    const spikeHits = [];
    for (const [cat, recs] of flexByCat.entries()) {
      const curCents = recs.reduce((s, r) => s + toCents(r.amount), 0);
      if (curCents < 10000) continue;
      let histTotal = 0;
      for (const ym of priorMonths) {
        histTotal += allRecords
          .filter((r) => r.type !== 'income' && r.category === cat && String(r.date || '').startsWith(ym))
          .reduce((s, r) => s + toCents(r.amount), 0);
      }
      const baselineCents = Math.round(histTotal / priorMonths.length);
      if (baselineCents <= 0) continue;
      const diffCents = curCents - baselineCents;
      const risePct = Math.round((diffCents / baselineCents) * 100);
      if (risePct >= 35 && diffCents >= 8000) {
        const biggest = recs.reduce((m, r) => (toCents(r.amount) > toCents(m.amount) ? r : m), recs[0]);
        spikeHits.push({ cat, curCents, baselineCents, diffCents, risePct, biggest });
      }
    }

    spikeHits.sort((a, b) => b.diffCents - a.diffCents);
    for (const hit of spikeHits.slice(0, 2)) {
      const saveCents = Math.round(hit.diffCents * 0.5);
      const recBudget = roundTo50Yuan(hit.baselineCents * 1.1);
      const noteHint = hit.biggest.note ? `「${hit.biggest.note}」` : '最大单笔';
      candidates.push({
        id: `spike-${hit.cat}`,
        priority: hit.risePct >= 70 ? 'high' : 'medium',
        kind: 'spike',
        title: `「${hit.cat}」较近月均值暴涨 ${hit.risePct}%（多花 ${fmt(hit.diffCents, hideAmounts)}）`,
        detail: `本月已花 ${fmt(hit.curCents, hideAmounts)}，近 ${priorMonths.length} 月均值仅 ${fmt(hit.baselineCents, hideAmounts)}；主要拉升项为${noteHint}（${fmt(toCents(hit.biggest.amount), hideAmounts)}）。`,
        potentialSaveCents: saveCents,
        action: {
          type: 'set-budget',
          label: `一键设为 ${hideAmounts ? '****' : '¥' + recBudget} 预算`,
          category: hit.cat,
          suggestedBudget: recBudget
        }
      });
    }
  }

  // Rule 4: Flexible top-category concentration without a category budget
  if (flexibleCents >= 15000 && (flexiblePct >= 50 || flexibleCount >= 3)) {
    const rankedFlex = Array.from(flexByCat.entries())
      .map(([cat, recs]) => ({
        cat,
        count: recs.length,
        cents: recs.reduce((s, r) => s + toCents(r.amount), 0)
      }))
      .sort((a, b) => b.cents - a.cents);

    const top = rankedFlex[0];
    const hasCatBudget = toCents(budget?.byCategory?.[top?.cat] || 0) > 0;
    const alreadySpiked = candidates.some((c) => c.id === `spike-${top?.cat}`);
    if (top && top.cents >= 15000 && top.cents / flexibleCents >= 0.35 && !hasCatBudget && !alreadySpiked) {
      const sharePct = Math.round((top.cents / flexibleCents) * 100);
      const saveCents = Math.round(top.cents * 0.2);
      const recBudget = roundTo50Yuan(top.cents * 0.8);
      candidates.push({
        id: `flex-top-${top.cat}`,
        priority: 'medium',
        kind: 'structure',
        title: `「${top.cat}」占弹性支出 ${sharePct}%，尚未设置分类上限`,
        detail: `本月在「${top.cat}」支出 ${fmt(top.cents, hideAmounts)}（共 ${top.count} 笔）；给它设一个轻量上限，温和压降 20% 即可省下 ${fmt(saveCents, hideAmounts)}。`,
        potentialSaveCents: saveCents,
        action: {
          type: 'set-budget',
          label: `一键设为 ${hideAmounts ? '****' : '¥' + recBudget} 预算`,
          category: top.cat,
          suggestedBudget: recBudget
        }
      });
    }
  }

  // Sort by priority then potential saving descending
  candidates.sort(
    (a, b) =>
      (PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority]) ||
      (b.potentialSaveCents - a.potentialSaveCents)
  );

  const isColdStart = flexibleCount < 3 && !candidates.some((c) => c.priority === 'high');
  const usableCandidates = isColdStart ? [] : candidates;
  const activeAdvice = usableCandidates.filter((c) => !dismissedSet.has(c.id));
  const dismissedCount = usableCandidates.length - activeAdvice.length;

  // Cap potential saving at 45% of flexible spend; sum actionable savings (fallback to 25% flexible if only forecast/goal)
  const actionableSaveSum = activeAdvice
    .filter((item) => item.kind !== 'forecast' && item.kind !== 'goal')
    .reduce((sum, item) => sum + (item.potentialSaveCents || 0), 0);
  const rawSaveSum =
    actionableSaveSum > 0
      ? actionableSaveSum
      : activeAdvice.length > 0
        ? Math.round(flexibleCents * 0.25)
        : 0;
  const potentialSaveCents =
    flexibleCents > 0
      ? Math.min(rawSaveSum, Math.round(flexibleCents * 0.45))
      : 0;

  const topInsight = activeAdvice.find((c) => c.priority === 'high' || c.priority === 'medium') || null;

  return {
    summary: {
      totalExpenseCents,
      incomeCents,
      fixedCents,
      flexibleCents,
      fixedPct,
      flexiblePct,
      flexibleCount,
      projectedTotalCents,
      projectedBalanceCents,
      currentBalanceCents,
      potentialSaveCents,
      savingGoalCents,
      goalStatus,
      goalGapCents,
      dailyFlexibleCapCents,
      isColdStart,
      coldStartNeeded: Math.max(0, 3 - flexibleCount)
    },
    activeAdvice,
    topInsight,
    dismissedCount
  };
}
