import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { decodeFile, parseCSV, parseBill } from '../js/importer.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

test('parseCSV handles quoted commas, escaped quotes, and tabs', () => {
  const rows = parseCSV('a,"b,c","d""e"\r\n\t123\t,456,');
  assert.deepEqual(rows, [
    ['a', 'b,c', 'd"e'],
    ['123', '456', '']
  ]);
});

test('decodeFile decodes UTF-8 and strips BOM', () => {
  const bytes = new TextEncoder().encode('\uFEFF交易时间,金额(元)');
  const text = decodeFile(bytes.buffer);
  assert.equal(text, '交易时间,金额(元)');
});

test('parseBill parses WeChat CSV with preamble, skips neutral & refunded rows', () => {
  const csv = readFileSync(join(__dirname, 'sample-wechat.csv'), 'utf8');
  const result = parseBill(csv);

  assert.equal(result.source, 'wechat');
  assert.equal(result.records.length, 2);
  assert.equal(result.skipped, 2);

  assert.deepEqual(result.records[0], {
    type: 'expense',
    amount: 12.5,
    category: '餐饮',
    note: '美团外卖 · 午餐,套餐"A"',
    date: '2026-12-04T12:15',
    source: 'wechat',
    extId: '4200001001'
  });

  assert.deepEqual(result.records[1], {
    type: 'income',
    amount: 88,
    category: '红包',
    note: '张三',
    date: '2026-12-04T14:20',
    source: 'wechat',
    extId: '4200001002'
  });
});

test('parseBill parses Alipay CSV', () => {
  const csv = [
    '支付宝交易明细',
    '交易时间,交易分类,交易对方,对方账号,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注',
    '2026/12/3 8:30,交通出行,滴滴出行,didi@pay,快车行程,支出,26.80,余额宝,交易成功,202612030001,S1,早高峰',
    '2026/12/3 18:00,投资理财,天弘基金,fund@pay,收益发放,收入,3.25,余额宝,交易成功,202612030002,S2,/',
    '2026/12/3 19:00,消费,淘宝卖家,tb@pay,退货商品,支出,99.00,花呗,交易关闭,202612030003,S3,/'
  ].join('\r\n');

  const result = parseBill(csv);
  assert.equal(result.source, 'alipay');
  assert.equal(result.records.length, 2);
  assert.equal(result.skipped, 1);

  assert.deepEqual(result.records[0], {
    type: 'expense',
    amount: 26.8,
    category: '交通',
    note: '滴滴出行 · 快车行程',
    date: '2026-12-03T08:30',
    source: 'alipay',
    extId: '202612030001'
  });

  assert.equal(result.records[1].category, '理财');
});
