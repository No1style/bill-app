import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSavings, DEFAULT_FIXED_CATEGORIES } from '../js/savings.js';

const TODAY = new Date(2026, 11, 5, 12, 0, 0); // 2026-12-05 (elapsed 5 days of 31, remaining 27)

test('cold start suppresses low-confidence advice when flexible spend has < 3 entries and no alerts', () => {
  const records = [
    { id: '1', type: 'expense', amount: 2600, category: '住房', note: '房租', date: '2026-12-01T10:00' },
    { id: '2', type: 'expense', amount: 28, category: '餐饮', note: '午餐', date: '2026-12-02T12:00' }
  ];
  const res = analyzeSavings({
    allRecords: records,
    month: '2026-12',
    budget: { monthly: 0, byCategory: {} },
    today: TODAY
  });
  assert.equal(res.summary.isColdStart, true);
  assert.equal(res.summary.coldStartNeeded, 2);
  assert.equal(res.activeAdvice.length, 0);
  assert.equal(res.topInsight, null);
});

test('noise-resistant forecast scales flexible spend without multiplying fixed rent', () => {
  const records = [
    { id: '1', type: 'expense', amount: 2600, category: '住房', note: '房租', date: '2026-12-01T10:00' },
    { id: '2', type: 'expense', amount: 100, category: '餐饮', note: '聚餐', date: '2026-12-01T18:00' },
    { id: '3', type: 'expense', amount: 100, category: '交通', note: '打车', date: '2026-12-03T18:00' },
    { id: '4', type: 'expense', amount: 50, category: '购物', note: '日用品', date: '2026-12-05T09:00' }
  ];
  // fixed = 260000, flexible = 25000 over 5 days => projected flexible = 25000/5*31 = 155000 => total = 415000 (¥4150)
  const res = analyzeSavings({
    allRecords: records,
    month: '2026-12',
    budget: { monthly: 3800, byCategory: {} },
    today: TODAY
  });
  assert.equal(res.summary.fixedCents, 260000);
  assert.equal(res.summary.flexibleCents, 25000);
  assert.equal(res.summary.projectedTotalCents, 415000);
  const paceAdvice = res.activeAdvice.find((a) => a.id === 'forecast-budget-pace');
  assert.ok(paceAdvice, 'should warn when projected total ¥4150 exceeds ¥3800 budget');
  assert.equal(paceAdvice.priority, 'high');
});

test('custom fixedCategories shifts category from flexible to fixed', () => {
  const records = [
    { id: '1', type: 'expense', amount: 300, category: '交通', note: '通勤卡', date: '2026-12-01T08:00' },
    { id: '2', type: 'expense', amount: 100, category: '餐饮', note: '外卖', date: '2026-12-02T12:00' }
  ];
  const res = analyzeSavings({
    allRecords: records,
    month: '2026-12',
    config: { fixedCategories: [...DEFAULT_FIXED_CATEGORIES, '交通'] },
    today: TODAY
  });
  assert.equal(res.summary.fixedCents, 30000);
  assert.equal(res.summary.flexibleCents, 10000);
});

test('latte factor detects repeated small merchant spend and computes savings', () => {
  const records = [
    { id: '1', type: 'expense', amount: 19.9, category: '餐饮', note: '瑞幸咖啡 · 生椰拿铁', date: '2026-12-01T09:00' },
    { id: '2', type: 'expense', amount: 19.9, category: '餐饮', note: '瑞幸咖啡 · 美式', date: '2026-12-02T09:00' },
    { id: '3', type: 'expense', amount: 22.0, category: '餐饮', note: '瑞幸咖啡 · 丝绒拿铁', date: '2026-12-04T09:00' }
  ];
  const res = analyzeSavings({
    allRecords: records,
    month: '2026-12',
    today: TODAY
  });
  const latte = res.activeAdvice.find((a) => a.id === 'latte-merchant-瑞幸咖啡');
  assert.ok(latte, 'should detect 瑞幸咖啡 as latte factor');
  assert.equal(latte.action.type, 'filter');
  assert.equal(latte.action.keyword, '瑞幸咖啡');
  assert.ok(latte.potentialSaveCents > 0);
});

test('month-over-month spike catches category surge, names culprit, and suggests category budget', () => {
  const records = [
    // Prior 2 months average for 购物 = ¥200
    { id: 'p1', type: 'expense', amount: 180, category: '购物', note: '收纳盒', date: '2026-10-15T12:00' },
    { id: 'p2', type: 'expense', amount: 220, category: '购物', note: '秋冬袜子', date: '2026-11-12T12:00' },
    // Current month 购物 = ¥460 (+130%)
    { id: 'c1', type: 'expense', amount: 300, category: '购物', note: '机械键盘', date: '2026-12-02T20:00' },
    { id: 'c2', type: 'expense', amount: 100, category: '购物', note: '鼠标垫', date: '2026-12-03T12:00' },
    { id: 'c3', type: 'expense', amount: 60, category: '购物', note: '数据线', date: '2026-12-04T15:00' }
  ];
  const res = analyzeSavings({
    allRecords: records,
    month: '2026-12',
    today: TODAY
  });
  const spike = res.activeAdvice.find((a) => a.id === 'spike-购物');
  assert.ok(spike, 'should detect 购物 spike');
  assert.match(spike.detail, /机械键盘/);
  assert.equal(spike.action.type, 'set-budget');
  assert.equal(spike.action.category, '购物');
  assert.ok(spike.action.suggestedBudget >= 200);
});

test('saving goal gap, dismiss list, and privacy amount masking all work together', () => {
  const records = [
    { id: 'i1', type: 'income', amount: 8000, category: '工资', note: '薪资', date: '2026-12-01T10:00' },
    { id: 'e1', type: 'expense', amount: 2500, category: '住房', note: '房租', date: '2026-12-01T11:00' },
    { id: 'e2', type: 'expense', amount: 300, category: '餐饮', note: '大餐', date: '2026-12-02T19:00' },
    { id: 'e3', type: 'expense', amount: 250, category: '娱乐', note: '演唱会周边', date: '2026-12-03T20:00' },
    { id: 'e4', type: 'expense', amount: 250, category: '购物', note: '外套', date: '2026-12-04T14:00' }
  ];
  const masked = analyzeSavings({
    allRecords: records,
    month: '2026-12',
    config: { savingGoal: 4000, dismissedIds: ['flex-top-餐饮'] },
    today: TODAY,
    hideAmounts: true
  });
  assert.equal(masked.summary.goalStatus, 'at-risk');
  assert.ok(masked.summary.goalGapCents > 0);
  const goalAdvice = masked.activeAdvice.find((a) => a.id === 'forecast-saving-goal');
  assert.ok(goalAdvice);
  assert.ok(!/¥\d/.test(goalAdvice.title), 'title must not expose ¥ amount when hideAmounts=true');
  assert.ok(!/¥\d/.test(goalAdvice.detail), 'detail must not expose ¥ amount when hideAmounts=true');
  assert.equal(masked.activeAdvice.some((a) => a.id === 'flex-top-餐饮'), false);
});
