import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, getCategoryMeta } from './categories.js';
import { toCents, formatYuan } from './store.js';
import { renderDonutChart, renderMonthlyTrendChart } from './charts.js';
import { iconSvg } from './icons.js';
import { getTimeGreeting, getThemePref, needsBackupReminder } from './prefs.js';

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const SOURCE_LABELS = { wechat: '微信', alipay: '支付宝', csv: 'CSV' };

export function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatMonthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${y}年${m}月`;
}

export function formatDayHeader(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${m}月${d}日 ${WEEKDAYS[dt.getDay()]}`;
}

export function moneyText(cents, hideAmounts, prefix = '') {
  if (hideAmounts) return `${prefix}****`;
  return `${prefix}¥${formatYuan(Math.abs(cents))}`;
}

export function getMonthTotals(records) {
  let expenseCents = 0;
  let incomeCents = 0;
  let expenseCount = 0;
  let incomeCount = 0;
  const byCategoryCents = {};

  for (const r of records) {
    const c = toCents(r.amount);
    if (r.type === 'income') {
      incomeCents += c;
      incomeCount += 1;
    } else {
      expenseCents += c;
      expenseCount += 1;
      byCategoryCents[r.category] = (byCategoryCents[r.category] || 0) + c;
    }
  }
  return { expenseCents, incomeCents, expenseCount, incomeCount, byCategoryCents };
}

export function getOverBudgetAlerts(monthRecs, budget) {
  const { expenseCents, byCategoryCents } = getMonthTotals(monthRecs);
  const alerts = [];
  if (budget.monthly > 0) {
    const limitCents = toCents(budget.monthly);
    if (expenseCents > limitCents) {
      alerts.push(`月总预算已超支 ¥${formatYuan(expenseCents - limitCents)}`);
    }
  }
  for (const [cat, limit] of Object.entries(budget.byCategory || {})) {
    const limitCents = toCents(limit);
    const used = byCategoryCents[cat] || 0;
    if (limitCents > 0 && used > limitCents) {
      alerts.push(`「${cat}」已超支 ¥${formatYuan(used - limitCents)}`);
    }
  }
  return alerts;
}

export function renderLedgerRows(filtered, hideAmounts, hasAnyInMonth) {
  if (!filtered.length) {
    return `
      <div class="empty-block" data-rise style="--i:1">
        <h2 class="empty-title">${hasAnyInMonth ? '没有匹配的流水' : '本月账簿还是空白'}</h2>
        <p class="empty-desc">${
          hasAnyInMonth
            ? '试试清空搜索关键词或切换收支与分类筛选条件。'
            : '点击右上角「记一笔」开始记录日常开销，或前往「设置」一键导入微信 / 支付宝账单 CSV。'
        }</p>
        <div class="empty-actions">
          ${
            hasAnyInMonth
              ? '<button type="button" id="resetFilterBtn" class="btn btn-ink">重置筛选</button>'
              : `<button type="button" id="emptyAddBtn" class="btn btn-primary">${iconSvg('plus', 16)}<span>记下第一笔</span></button>
                 <button type="button" id="loadSampleBtn" class="btn">载入示例账单体验</button>`
          }
        </div>
      </div>
    `;
  }

  const groups = new Map();
  for (const r of filtered) {
    const day = r.date.slice(0, 10);
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(r);
  }

  return Array.from(groups.entries())
    .map(([day, list], groupIdx) => {
      let dayExp = 0;
      let dayInc = 0;
      list.forEach((item) => {
        if (item.type === 'income') dayInc += toCents(item.amount);
        else dayExp += toCents(item.amount);
      });

      const rowsHtml = list
        .map((item) => {
          const meta = getCategoryMeta(item.category, item.type);
          const sign = item.type === 'income' ? '+' : '-';
          const cls = item.type === 'income' ? 'val-income' : 'val-expense';
          const srcTag =
            item.source !== 'manual'
              ? `<span class="source-tag">${SOURCE_LABELS[item.source] || '导入'}</span>`
              : '';
          const timeStr = item.date.slice(11, 16);
          const noteText = item.note ? `${escapeHtml(item.note)} · ${timeStr}` : timeStr;
          const amtText = moneyText(toCents(item.amount), hideAmounts, sign);

          return `
            <button type="button" class="record-row" data-edit-id="${escapeHtml(item.id)}">
              <span class="cat-mark" style="background:${meta.color}">${iconSvg(meta.icon, 18)}</span>
              <div class="record-info">
                <div class="record-top">
                  <span class="record-cat">${escapeHtml(item.category)}</span>
                  ${srcTag}
                </div>
                <div class="record-note">${noteText}</div>
              </div>
              <div class="record-amount ${cls}">${amtText}</div>
              <span class="record-arrow">${iconSvg('arrowRight', 16)}</span>
            </button>
          `;
        })
        .join('');

      const parts = [];
      if (dayExp > 0) parts.push(`支 ${moneyText(dayExp, hideAmounts)}`);
      if (dayInc > 0) parts.push(`收 ${moneyText(dayInc, hideAmounts)}`);

      return `
        <section class="day-group" data-rise style="--i:${Math.min(groupIdx + 1, 6)}">
          <div class="day-header">
            <span class="day-title">${formatDayHeader(day)}</span>
            <span class="day-totals">${parts.join(' / ')}</span>
          </div>
          <div class="day-rows">${rowsHtml}</div>
        </section>
      `;
    })
    .join('');
}

export function renderListView({ state, allRecords, monthRecs, budget, prefs, savings }) {
  const hide = prefs.hideAmounts;
  const { expenseCents, incomeCents, expenseCount, incomeCount, byCategoryCents } = getMonthTotals(monthRecs);
  const balanceCents = incomeCents - expenseCents;
  const alerts = getOverBudgetAlerts(monthRecs, budget);
  const limitCents = toCents(budget.monthly);

  const [y, m] = state.month.split('-').map(Number);
  const now = new Date();
  const isCurMonth = now.getFullYear() === y && now.getMonth() + 1 === m;
  const daysTotal = new Date(y, m, 0).getDate();
  const daysElapsed = isCurMonth ? now.getDate() : daysTotal;
  const daysLeft = isCurMonth ? Math.max(1, daysTotal - now.getDate() + 1) : 0;
  const avgDailyCents = Math.round(expenseCents / Math.max(1, daysElapsed));

  // Primary display figure: net balance (or daily remaining allowance when monthly budget is active on current month)
  const budgetPct = limitCents > 0 ? Math.round((expenseCents / limitCents) * 100) : 0;
  const isOver = limitCents > 0 && expenseCents > limitCents;
  const dailyAllowanceCents =
    isCurMonth && limitCents > 0 ? Math.round((limitCents - expenseCents) / daysLeft) : null;

  const balanceSign = balanceCents < 0 ? '-' : '';
  const heroFigure =
    dailyAllowanceCents !== null && dailyAllowanceCents >= 0
      ? moneyText(dailyAllowanceCents, hide)
      : moneyText(balanceCents, hide, balanceSign);
  const heroMetricName =
    dailyAllowanceCents !== null && dailyAllowanceCents >= 0
      ? `今日可用预算（余 ${daysLeft} 天）`
      : `${formatMonthLabel(state.month)}结余`;

  const greetingPrefix = getTimeGreeting(prefs.nickname);
  const budgetStatusNote =
    limitCents > 0
      ? isOver
        ? `当前预算已超支 ${budgetPct}%`
        : `本月预算已用 ${budgetPct}%`
      : '所有数据仅存于你本机浏览器';
  const summarySentence = monthRecs.length
    ? `${greetingPrefix}，${heroMetricName}。本月已记 ${monthRecs.length} 笔，日均支出 ${moneyText(avgDailyCents, hide)}，总结余 ${moneyText(balanceCents, hide, balanceSign)}（${budgetStatusNote}）。`
    : `${greetingPrefix}，这里是你的${formatMonthLabel(state.month)}私人账簿。支持手动快记与微信、支付宝 CSV 自动归类，${budgetStatusNote}。`;

  const kw = state.search.trim().toLowerCase();
  const filtered = monthRecs.filter((r) => {
    if (state.filterType !== 'all' && r.type !== state.filterType) return false;
    if (state.filterCategory !== 'all' && r.category !== state.filterCategory) return false;
    if (kw) {
      const hay = `${r.note} ${r.category} ${r.amount.toFixed(2)}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });

  const allCats = [
    ...EXPENSE_CATEGORIES.map((c) => c.name),
    ...INCOME_CATEGORIES.map((c) => c.name)
  ];

  const topCats = Object.entries(byCategoryCents)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  const miniBreakdownHtml = topCats.length
    ? `
      <div class="mini-breakdown">
        <span class="field-label">本月支出前三</span>
        ${topCats
          .map(([name, cents]) => {
            const meta = getCategoryMeta(name, 'expense');
            const pct = expenseCents > 0 ? Math.round((cents / expenseCents) * 100) : 0;
            return `
              <div class="mini-bar-row">
                <div class="mini-bar-head">
                  <span>${escapeHtml(name)}</span>
                  <span class="num">${moneyText(cents, hide)} (${pct}%)</span>
                </div>
                <div class="mini-bar-track">
                  <div class="mini-bar-fill" style="width:${pct}%;background:${meta.color}"></div>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `
    : '';

  const backupHint = needsBackupReminder(allRecords.length, prefs.lastBackupAt)
    ? `<div class="filter-meta-row"><span>已超 30 天未导出备份</span><a href="#settings" class="text-link-btn">去备份</a></div>`
    : '';

  const alertHtml = alerts.length
    ? `
      <div class="alert-banner" data-rise style="--i:0">
        <div class="alert-banner-main">
          <span class="alert-banner-icon">${iconSvg('alert', 20)}</span>
          <div><strong>本月预算超支提醒</strong> · ${escapeHtml(alerts.join('；'))}</div>
        </div>
        <a href="#budget" class="alert-banner-link">调整预算</a>
      </div>
    `
    : '';

  const meterClass = budgetPct >= 100 ? 'is-over' : budgetPct >= 80 ? 'is-warn' : '';
  const topInsight = savings?.topInsight || null;
  const insightStripHtml = topInsight
    ? `
      <div class="insight-strip ${topInsight.priority === 'high' ? 'is-high' : ''}" data-rise style="--i:1">
        <div class="insight-strip-body">
          <span class="insight-strip-icon">${iconSvg('spark', 16)}</span>
          <div class="insight-strip-text">
            <strong>省钱洞察</strong> · ${escapeHtml(topInsight.title)}
          </div>
        </div>
        <div class="insight-strip-actions">
          <button type="button" class="btn btn-ink insight-go-btn" data-goto-savings="1">
            <span>查看省钱方案</span>
            ${iconSvg('arrowRight', 15)}
          </button>
          <button type="button" class="text-link-btn" data-dismiss-advice="${escapeHtml(topInsight.id)}" aria-label="本月忽略此条建议">忽略</button>
        </div>
      </div>
    `
    : '';

  return `
    ${alertHtml}
    <section class="masthead-board">
      <div class="tile-hero" data-shutter style="--i:0">
        <div>
          <h1 class="hero-title">${heroFigure}</h1>
          <p class="hero-summary-line">${summarySentence}</p>
        </div>
      </div>

      <div class="masthead-right">
        <div class="tile-expense" data-shutter style="--i:1">
          <div class="tile-figure">${moneyText(expenseCents, hide)}</div>
          <div class="tile-label">
            <span>本月支出 · ${expenseCount} 笔</span>
            <span>日均 ${moneyText(avgDailyCents, hide)}${topCats[0] ? ` · 最高 ${escapeHtml(topCats[0][0])}` : ''}</span>
          </div>
        </div>

        <div class="tile-sub-row">
          <div class="tile-income" data-shutter style="--i:2">
            <div class="tile-figure">${moneyText(incomeCents, hide)}</div>
            <div class="tile-label">
              <span>本月收入</span>
              <span>${incomeCount} 笔</span>
            </div>
          </div>

          <button type="button" class="tile-budget" data-goto="budget" data-shutter style="--i:3">
            <div class="tile-figure">${limitCents > 0 ? `${budgetPct}%` : '未设限'}</div>
            <div class="tile-label">
              <span>月度预算</span>
              ${iconSvg('arrowRight', 16)}
            </div>
            ${
              limitCents > 0
                ? `<div class="tile-meter"><div class="tile-meter-bar ${meterClass}" style="width:${Math.min(100, budgetPct)}%"></div></div>`
                : ''
            }
          </button>
        </div>
      </div>
    </section>
    ${insightStripHtml}

    ${
      monthRecs.length
        ? `
    <section class="editorial-split">
      <aside class="axis-aside" data-rise style="--i:1">
        <div class="search-wrap" data-rise style="--i:2">
          ${iconSvg('search', 18)}
          <input id="searchInput" class="search-input" type="search" placeholder="搜索备注、分类或金额…" value="${escapeHtml(state.search)}" aria-label="搜索账单" />
        </div>

        <div data-rise style="--i:3">
          <span class="field-label">收支筛选</span>
          <div class="segmented" role="group" aria-label="按收支类型筛选">
            <button type="button" class="seg-btn ${state.filterType === 'all' ? 'active' : ''}" data-filter-type="all">全部</button>
            <button type="button" class="seg-btn ${state.filterType === 'expense' ? 'active' : ''}" data-filter-type="expense">支出</button>
            <button type="button" class="seg-btn ${state.filterType === 'income' ? 'active' : ''}" data-filter-type="income">收入</button>
          </div>
        </div>

        <div data-rise style="--i:4">
          <label class="field-label" for="filterCatSelect">分类筛选</label>
          <select id="filterCatSelect" class="field-select" aria-label="按分类筛选">
            <option value="all">全部分类</option>
            ${allCats.map((c) => `<option value="${c}" ${state.filterCategory === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </div>

        <div class="filter-meta-row">
          <span id="filterCountLabel">当前显示 ${filtered.length} / ${monthRecs.length} 笔</span>
          ${
            state.search || state.filterType !== 'all' || state.filterCategory !== 'all'
              ? '<button type="button" id="resetFilterBtn" class="text-link-btn">清空条件</button>'
              : ''
          }
        </div>

        ${miniBreakdownHtml}
        ${backupHint}
      </aside>

      <div id="ledgerStream" class="ledger-stream">
        ${renderLedgerRows(filtered, hide, true)}
      </div>
    </section>
        `
        : `
    <section id="ledgerStream" class="ledger-stream">
      ${renderLedgerRows([], hide, false)}
    </section>
        `
    }
  `;
}

export function renderStatsView({ state, allRecords, monthRecs, prefs, shiftMonth, savings }) {
  const hide = prefs.hideAmounts;
  const { expenseCents, incomeCents, byCategoryCents } = getMonthTotals(monthRecs);

  const slices = Object.entries(byCategoryCents)
    .map(([name, cents]) => {
      const meta = getCategoryMeta(name, 'expense');
      return { name, icon: meta.icon, color: meta.color, cents };
    })
    .sort((a, b) => b.cents - a.cents);

  const [y, m] = state.month.split('-').map(Number);
  const now = new Date();
  const isCurMonth = now.getFullYear() === y && now.getMonth() + 1 === m;
  const daysInMonth = isCurMonth ? now.getDate() : new Date(y, m, 0).getDate();
  const avgDailyCents = Math.round(expenseCents / Math.max(1, daysInMonth));
  const maxExpense = monthRecs
    .filter((r) => r.type === 'expense')
    .reduce((max, r) => (r.amount > max ? r.amount : max), 0);

  const series = [];
  for (let i = 5; i >= 0; i -= 1) {
    const ym = shiftMonth(state.month, -i);
    const recs = allRecords.filter((r) => r.date.startsWith(ym));
    const t = getMonthTotals(recs);
    series.push({ month: ym, expenseCents: t.expenseCents, incomeCents: t.incomeCents });
  }

  const topCat = slices[0];
  const topPct = topCat && expenseCents > 0 ? ((topCat.cents / expenseCents) * 100).toFixed(1) : '0.0';
  const proseHtml = expenseCents > 0
    ? `${formatMonthLabel(state.month)}累计支出 <strong>${moneyText(expenseCents, hide)}</strong>、收入 <strong>${moneyText(incomeCents, hide)}</strong>，日均花销 <strong>${moneyText(avgDailyCents, hide)}</strong>，单笔最高 <strong>${hide ? '****' : '¥' + maxExpense.toFixed(2)}</strong>${topCat ? `，主要流向 <strong>${escapeHtml(topCat.name)}</strong>（${topPct}%）` : ''}。`
    : `${formatMonthLabel(state.month)}尚未产生支出记录，收入合计 <strong>${moneyText(incomeCents, hide)}</strong>。点击右上角「记一笔」开始建立你的月度财务年报。`;

  const legendHtml = slices
    .map((s) => {
      const pct = expenseCents > 0 ? ((s.cents / expenseCents) * 100).toFixed(1) : '0.0';
      return `
        <button type="button" class="legend-btn" data-jump-cat="${escapeHtml(s.name)}" title="点击查看该分类账单">
          <span class="legend-left">
            <span class="legend-swatch" style="background:${s.color}"></span>
            <span>${escapeHtml(s.name)}</span>
          </span>
          <span class="legend-right">
            <strong>${moneyText(s.cents, hide)}</strong>
            <span>${pct}%</span>
          </span>
        </button>
      `;
    })
    .join('');

  return `
    <section class="statement-band" data-shutter style="--i:0">
      <h1 class="hero-title" style="font-size:var(--step-head);margin-bottom:18px;color:#ffffff;">${formatMonthLabel(state.month)}财务简报</h1>
      <p class="statement-prose">${proseHtml}</p>
    </section>

    <section class="stats-grid">
      <div class="chart-panel" data-rise style="--i:1">
        <div class="hero-top-row">
          <h2 class="sub-heading">支出分类占比</h2>
          <span class="hero-month-text">点击分类查看流水</span>
        </div>
        <div class="chart-wrap">
          ${renderDonutChart(slices, expenseCents, hide)}
          ${slices.length ? `<div class="legend-list">${legendHtml}</div>` : ''}
        </div>
      </div>

      <div class="chart-panel" data-rise style="--i:2">
        <div class="hero-top-row">
          <h2 class="sub-heading">近 6 个月收支趋势</h2>
          <span class="hero-month-text">按月对比</span>
        </div>
        ${renderMonthlyTrendChart(series, hide)}
      </div>
    </section>

    ${renderSavingsSection({ state, prefs, savings })}
  `;
}

function renderSavingsSection({ state, prefs, savings }) {
  const hide = prefs.hideAmounts;
  const s = savings.summary;
  const fixedSet = new Set(prefs.fixedCategories || []);

  let goalFeedback = '设置本月存钱目标后，自动反推每日弹性开销上限。';
  if (s.goalStatus === 'need-income') {
    goalFeedback = '已设定目标，记入本月工资或收入后即可自动反推存钱进度。';
  } else if (s.goalStatus === 'on-track') {
    goalFeedback = `进展良好：按当前消费节奏，月底预计结余 ${moneyText(s.projectedBalanceCents, hide)}，可达成存钱目标。`;
  } else if (s.goalStatus === 'at-risk') {
    const capPart =
      s.dailyFlexibleCapCents !== null
        ? `剩余每天弹性花销需控制在 ${moneyText(s.dailyFlexibleCapCents, hide)} 以内。`
        : '建议调紧弹性分类预算。';
    goalFeedback = `当前缺口 ${moneyText(s.goalGapCents, hide)}：${capPart}`;
  }

  const fixedGridHtml = EXPENSE_CATEGORIES.map((cat) => {
    const isFixed = fixedSet.has(cat.name);
    return `
      <button
        type="button"
        class="fixed-toggle-btn ${isFixed ? 'is-fixed' : ''}"
        data-toggle-fixed-cat="${escapeHtml(cat.name)}"
        aria-pressed="${String(isFixed)}"
      >
        <span>${escapeHtml(cat.name)}</span>
        <span class="fixed-toggle-tag">${isFixed ? '刚性' : '弹性'}</span>
      </button>
    `;
  }).join('');

  let adviceBodyHtml = '';
  if (s.isColdStart) {
    adviceBodyHtml = `
      <div class="advice-empty">
        <h3 class="sub-heading">数据积累中（再记 ${s.coldStartNeeded} 笔弹性支出解锁完整诊断）</h3>
        <p class="empty-desc">为避免根据寥寥几笔账单生搬硬套，本地引擎会在本月积累至少 3 笔弹性支出（或触发预算 / 存钱目标预警）后输出可量化的省钱动作。</p>
      </div>
    `;
  } else if (!savings.activeAdvice.length) {
    adviceBodyHtml = `
      <div class="advice-empty">
        <h3 class="sub-heading">${savings.dismissedCount > 0 ? '本月建议已全部忽略' : '本月消费节奏健康'}</h3>
        <p class="empty-desc">${
          savings.dismissedCount > 0
            ? '你已静音本月的全部省钱提醒，可随时点击下方按钮恢复查看。'
            : '当前未检测到预算透支风险、高频拿铁因子或环比异常暴涨，继续保持。'
        }</p>
      </div>
    `;
  } else {
    adviceBodyHtml = `
      <div class="advice-list">
        ${savings.activeAdvice
          .map((item, idx) => {
            const act = item.action || {};
            let actionBtn = '';
            if (act.type === 'filter') {
              actionBtn = `<button type="button" class="btn btn-ink advice-act-btn" data-advice-action="filter" data-advice-cat="${escapeHtml(act.category || '')}" data-advice-kw="${escapeHtml(act.keyword || '')}">${escapeHtml(act.label)}${iconSvg('arrowRight', 15)}</button>`;
            } else if (act.type === 'set-budget') {
              actionBtn = `<button type="button" class="btn btn-primary advice-act-btn" data-advice-action="set-budget" data-advice-cat="${escapeHtml(act.category || '')}" data-advice-budget="${Number(act.suggestedBudget) || 0}">${iconSvg('check', 15)}<span>${escapeHtml(act.label)}</span></button>`;
            } else if (act.type === 'goto-budget') {
              actionBtn = `<button type="button" class="btn btn-ink advice-act-btn" data-goto="budget">${escapeHtml(act.label)}${iconSvg('arrowRight', 15)}</button>`;
            }
            let saveTag = '';
            if (item.potentialSaveCents > 0) {
              const tagPrefix =
                item.kind === 'goal'
                  ? '目标缺口'
                  : item.kind === 'forecast'
                    ? '预计超支'
                    : '可省约';
              const tagCls =
                item.kind === 'goal' || item.kind === 'forecast'
                  ? 'advice-save-tag is-warn'
                  : 'advice-save-tag';
              saveTag = `<span class="${tagCls}">${tagPrefix} ${moneyText(item.potentialSaveCents, hide)}</span>`;
            }

            return `
              <article class="advice-card is-${escapeHtml(item.priority)}" data-rise style="--i:${Math.min(idx + 1, 5)}">
                <div class="advice-card-head">
                  <h3 class="advice-title">${escapeHtml(item.title)}</h3>
                  ${saveTag}
                </div>
                <p class="advice-detail">${escapeHtml(item.detail)}</p>
                <div class="advice-actions">
                  ${actionBtn}
                  <button type="button" class="text-link-btn advice-dismiss-btn" data-dismiss-advice="${escapeHtml(item.id)}">本月不再提示</button>
                </div>
              </article>
            `;
          })
          .join('')}
      </div>
    `;
  }

  const restoreHtml =
    savings.dismissedCount > 0
      ? `
        <div class="filter-meta-row">
          <span>本月已忽略 ${savings.dismissedCount} 条建议</span>
          <button type="button" id="restoreAdviceBtn" class="text-link-btn">${iconSvg('undo', 14)} 恢复全部</button>
        </div>
      `
      : '';

  return `
    <section id="savingsSection" class="editorial-split">
      <aside class="axis-aside" data-rise style="--i:2">
        <div class="savings-summary-card ${s.goalStatus === 'at-risk' ? 'is-over' : ''}">
          <div class="tile-figure">${s.isColdStart ? '待解锁' : moneyText(s.potentialSaveCents, hide)}</div>
          <div class="tile-label">
            <span>${formatMonthLabel(state.month)}潜在可省空间</span>
            <span>纯本地规则计算</span>
          </div>
          <div class="ratio-bar" role="img" aria-label="刚性与弹性支出比例">
            <div class="ratio-fixed" style="width:${s.fixedPct}%"></div>
            <div class="ratio-flex" style="width:${s.flexiblePct}%"></div>
          </div>
          <div class="tile-foot">
            <span>刚性 ${s.fixedPct}%（${moneyText(s.fixedCents, hide)}）</span>
            <span>弹性 ${s.flexiblePct}%（${moneyText(s.flexibleCents, hide)}）</span>
          </div>
        </div>

        <form id="savingGoalForm" class="goal-box">
          <label class="field-label" for="savingGoalInput">本月存钱目标（元，留空或 0 不设）</label>
          <div class="nickname-form">
            <input
              id="savingGoalInput"
              type="number"
              min="0"
              step="100"
              inputmode="decimal"
              placeholder="例如：3000"
              value="${prefs.savingGoal || ''}"
            />
            <button type="submit" class="btn btn-primary">设定</button>
          </div>
          <p class="personal-desc" style="margin:8px 0 0;">${goalFeedback}</p>
        </form>

        <div class="fixed-config-box">
          <span class="field-label">刚性 / 弹性分类自定义（点击切换）</span>
          <div class="fixed-toggle-grid">${fixedGridHtml}</div>
        </div>
      </aside>

      <div class="axis-panel" data-rise style="--i:3">
        <div class="hero-top-row">
          <h2 class="section-heading">省钱建议</h2>
          <span class="hero-month-text">${
            s.isColdStart
              ? '等待更多流水'
              : `${savings.activeAdvice.length} 条可行动项`
          }</span>
        </div>
        ${adviceBodyHtml}
        ${restoreHtml}
      </div>
    </section>
  `;
}

export function renderBudgetLiveCard(expenseCents, monthlyYuan, hideAmounts) {
  const limitCents = toCents(monthlyYuan);
  const pct = limitCents > 0 ? Math.round((expenseCents / limitCents) * 100) : 0;
  const isOver = limitCents > 0 && expenseCents > limitCents;
  const fillClass = pct >= 100 ? 'is-over' : pct >= 80 ? 'is-warn' : '';
  const remainText =
    limitCents <= 0
      ? '尚未设定月总预算限额'
      : isOver
        ? `已超支 ${moneyText(expenseCents - limitCents, hideAmounts)}`
        : `剩余可用 ${moneyText(limitCents - expenseCents, hideAmounts)}`;

  return `
    <div id="budgetLiveCard" class="budget-live-card ${isOver ? 'is-over' : ''}">
      <div class="tile-figure">${limitCents > 0 ? `${pct}%` : '不限'}</div>
      <div class="tile-label">
        <span>实时预算水位</span>
        <span>${limitCents > 0 ? (isOver ? '已超支' : pct >= 80 ? '临近上限' : '状态安全') : '不限额'}</span>
      </div>
      <div class="tile-meter">
        <div class="tile-meter-bar ${fillClass}" style="width:${Math.min(100, pct)}%"></div>
      </div>
      <div class="tile-foot">
        <span>已花 ${moneyText(expenseCents, hideAmounts)}</span>
        <span>${remainText}</span>
      </div>
    </div>
  `;
}

function renderProgressBlock(label, usedCents, limitYuan, hideAmounts) {
  const limitCents = toCents(limitYuan);
  if (limitCents <= 0) {
    return `<div class="budget-meta"><span>已支出 ${moneyText(usedCents, hideAmounts)}</span><span>未设限额</span></div>`;
  }
  const pct = Math.round((usedCents / limitCents) * 100);
  const fillClass = pct >= 100 ? 'over' : pct >= 80 ? 'warn' : '';
  const widthPct = Math.min(100, pct);
  const rightText =
    usedCents > limitCents
      ? `<span class="budget-over-text">已超支 ${moneyText(usedCents - limitCents, hideAmounts)}</span>`
      : `剩余 ${moneyText(limitCents - usedCents, hideAmounts)}`;

  return `
    <div class="progress-track">
      <div class="progress-fill ${fillClass}" style="width:${widthPct}%"></div>
    </div>
    <div class="budget-meta">
      <span>${label}：${moneyText(usedCents, hideAmounts)} / ${moneyText(limitCents, hideAmounts)} (${pct}%)</span>
      <span>${rightText}</span>
    </div>
  `;
}

export function renderBudgetView({ state, monthRecs, budget, prefs }) {
  const hide = prefs.hideAmounts;
  const { expenseCents, byCategoryCents } = getMonthTotals(monthRecs);

  const catItems = EXPENSE_CATEGORIES.map((cat) => {
    const val = budget.byCategory[cat.name] || '';
    const used = byCategoryCents[cat.name] || 0;
    return `
      <div class="budget-item">
        <div class="budget-head">
          <span class="budget-cat-name">
            <span class="budget-cat-dot" style="background:${cat.color}">${iconSvg(cat.icon, 15)}</span>
            <span>${cat.name}</span>
          </span>
          <div class="budget-input-wrap">
            <input
              type="number"
              min="0"
              step="1"
              inputmode="decimal"
              placeholder="不限"
              data-cat-budget="${cat.name}"
              aria-label="${cat.name}预算限额"
              value="${val}"
            />
          </div>
        </div>
        ${renderProgressBlock('本月', used, Number(val) || 0, hide)}
      </div>
    `;
  }).join('');

  return `
    <section class="editorial-split">
      <aside class="axis-aside" data-shutter style="--i:0">
        <h1 class="section-heading">${formatMonthLabel(state.month)}预算</h1>
        <p class="empty-desc">修改右侧限额即可实时预览消耗比例；超过 80% 显示琥珀预警，超支时账单首页立即提醒。</p>
        ${renderBudgetLiveCard(expenseCents, budget.monthly, hide)}
      </aside>

      <form id="budgetForm" class="axis-panel" data-rise style="--i:1">
        <div class="hero-top-row">
          <h2 class="sub-heading">月度总预算（留空或 0 不设限）</h2>
        </div>
        <div class="budget-item">
          <div class="budget-head">
            <span class="budget-cat-name">
              <span class="budget-cat-dot" style="background:var(--field-3)">${iconSvg('budget', 15)}</span>
              <span>月总预算（元）</span>
            </span>
            <div class="budget-input-wrap">
              <input
                id="monthlyBudgetInput"
                type="number"
                min="0"
                step="1"
                inputmode="decimal"
                placeholder="不限"
                aria-label="月总预算"
                value="${budget.monthly || ''}"
              />
            </div>
          </div>
          ${renderProgressBlock('总支出', expenseCents, budget.monthly, hide)}
        </div>

        <h2 class="sub-heading">各分类月度限额</h2>
        <div class="budget-list">${catItems}</div>

        <button type="submit" class="btn btn-primary">保存预算设置</button>
      </form>
    </section>
  `;
}

export function renderSettingsView({ state, allRecords, prefs }) {
  const preview = state.pendingImport;
  const themePref = getThemePref();
  const hasPin = Boolean(prefs.pinHash);
  const storageKb = Math.max(
    1,
    Math.round((JSON.stringify(allRecords).length * 2) / 1024)
  );
  const lastBackupLabel = prefs.lastBackupAt
    ? new Date(prefs.lastBackupAt).toLocaleDateString('zh-CN')
    : '尚未备份';

  let previewHtml = '';
  if (preview) {
    const srcName =
      preview.source === 'wechat'
        ? '微信账单'
        : preview.source === 'alipay'
          ? '支付宝账单'
          : 'CSV 账单';
    const sampleItems = preview.records
      .slice(0, 5)
      .map(
        (r) =>
          `<li>${r.date.replace('T', ' ')} · ${escapeHtml(r.category)} · ${r.type === 'income' ? '+' : '-'}¥${r.amount.toFixed(2)} ${escapeHtml(r.note)}</li>`
      )
      .join('');
    previewHtml = `
      <div class="preview-box">
        <div><strong>识别为 ${srcName}</strong>：可导入 ${preview.records.length} 条，跳过 ${preview.skipped} 条</div>
        <ul class="preview-list">${sampleItems || '<li>无可导入记录</li>'}</ul>
        <div class="settings-actions">
          <button type="button" id="confirmImportBtn" class="btn btn-primary" ${preview.records.length ? '' : 'disabled'}>确认导入</button>
          <button type="button" id="cancelImportBtn" class="btn">取消</button>
        </div>
      </div>
    `;
  }

  return `
    <section class="editorial-split">
      <aside class="axis-aside" data-shutter style="--i:0">
        <h1 class="section-heading">私人设置与导入</h1>
        <p class="empty-desc">专属于你的个人离线账簿。所有账单、预算与密码哈希均只保存在当前设备浏览器本地存储中，零服务器上传。</p>
        <div class="stat-kv-grid">
          <div class="stat-kv">
            <span class="stat-kv-val">${allRecords.length}</span>
            <span class="stat-kv-key">累计账单笔数</span>
          </div>
          <div class="stat-kv">
            <span class="stat-kv-val">${storageKb} KB</span>
            <span class="stat-kv-key">本地存储占用</span>
          </div>
          <div class="stat-kv">
            <span class="stat-kv-val">${hasPin ? '已开启' : '未开启'}</span>
            <span class="stat-kv-key">4 位开屏密码</span>
          </div>
          <div class="stat-kv">
            <span class="stat-kv-val">${lastBackupLabel}</span>
            <span class="stat-kv-key">最近导出备份</span>
          </div>
        </div>
      </aside>

      <div class="settings-stack">
        <section class="axis-panel" data-rise style="--i:1">
          <h2 class="sub-heading">私人化与隐私保护</h2>

          <div class="personal-row">
            <div class="personal-info">
              <span class="personal-title">首页专属称呼</span>
              <span class="personal-desc">在首页账簿问候语中显示你的称呼</span>
            </div>
            <form id="nicknameForm" class="nickname-form">
              <input id="nicknameInput" type="text" maxlength="20" placeholder="例如：No1style" value="${escapeHtml(prefs.nickname)}" aria-label="首页专属称呼" />
              <button type="submit" class="btn btn-ink">保存</button>
            </form>
          </div>

          <div class="personal-row">
            <div class="personal-info">
              <span class="personal-title">开屏 4 位数字密码锁</span>
              <span class="personal-desc">${hasPin ? '已开启：打开应用或切后台超 1 分钟将自动锁定' : '未开启：开启后可防他人在手机上直接查看你的账单'}</span>
            </div>
            <div class="settings-actions">
              ${
                hasPin
                  ? `<button type="button" id="changePinBtn" class="btn">修改密码</button>
                     <button type="button" id="disablePinBtn" class="btn btn-danger">关闭密码锁</button>`
                  : `<button type="button" id="setupPinBtn" class="btn btn-primary">${iconSvg('lock', 16)}<span>开启密码锁</span></button>`
              }
            </div>
          </div>

          <div class="personal-row">
            <div class="personal-info">
              <span class="personal-title">一键隐藏金额（隐私遮罩）</span>
              <span class="personal-desc">在公共场合打开时，所有金额将显示为 ****（也可直接点顶部眼睛图标）</span>
            </div>
            <button type="button" id="settingsPrivacyBtn" class="btn ${prefs.hideAmounts ? 'btn-primary' : ''}">
              ${iconSvg(prefs.hideAmounts ? 'eyeOff' : 'eye', 16)}
              <span>${prefs.hideAmounts ? '已隐藏金额' : '显示真实金额'}</span>
            </button>
          </div>

          <div class="personal-row">
            <div class="personal-info">
              <span class="personal-title">界面外观主题</span>
              <span class="personal-desc">默认跟随系统，也可固定纸白浅色或墨黑深色</span>
            </div>
            <div class="segmented" style="min-width:220px;" role="group" aria-label="外观主题">
              <button type="button" class="seg-btn ${themePref === 'auto' ? 'active' : ''}" data-set-theme="auto">自动</button>
              <button type="button" class="seg-btn ${themePref === 'light' ? 'active' : ''}" data-set-theme="light">浅色</button>
              <button type="button" class="seg-btn ${themePref === 'dark' ? 'active' : ''}" data-set-theme="dark">深色</button>
            </div>
          </div>
        </section>

        <section class="axis-panel" data-rise style="--i:2">
          <h2 class="sub-heading">导入微信 / 支付宝账单 CSV</h2>
          <div id="csvDropzone" class="dropzone">
            <div class="settings-actions">
              <label class="btn btn-primary">
                ${iconSvg('upload', 16)}
                <span>选择账单 CSV 文件</span>
                <input id="csvFileInput" type="file" accept=".csv,text/csv" hidden />
              </label>
            </div>
            <span class="personal-desc">也可直接将 .csv 文件拖拽到此区域；自动识别 UTF-8 / GBK 并按交易单号去重。</span>
          </div>
          ${previewHtml}
          <ul class="guide-list">
            <li><strong>微信</strong>：我 → 服务 → 钱包 → 账单 → 常见问题 → 下载账单（用于个人对账）</li>
            <li><strong>支付宝</strong>：我的 → 账单 → 右上角「···」→ 开具交易流水证明 / 账单下载</li>
            <li>如导出的是 <code>.xlsx</code> 文件，请先用 Excel 或 WPS 另存为 CSV 后再导入。</li>
          </ul>
        </section>

        <section class="axis-panel" data-rise style="--i:3">
          <h2 class="sub-heading">数据备份与管理</h2>
          <div class="settings-actions">
            <button type="button" id="exportJsonBtn" class="btn btn-ink">${iconSvg('download', 16)}<span>导出 JSON 备份</span></button>
            <label class="btn">
              ${iconSvg('upload', 16)}
              <span>从 JSON 恢复</span>
              <input id="restoreJsonInput" type="file" accept=".json,application/json" hidden />
            </label>
            <button type="button" id="loadSampleSettingsBtn" class="btn">导入示例账单</button>
            <button type="button" id="clearAllBtn" class="btn btn-danger">${iconSvg('trash', 16)}<span>清空所有数据</span></button>
          </div>
        </section>
      </div>
    </section>
  `;
}
