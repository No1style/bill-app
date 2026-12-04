import { guessCategory } from './categories.js';

export function decodeFile(arrayBuffer) {
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(arrayBuffer);
  } catch {
    text = new TextDecoder('gbk').decode(arrayBuffer);
  }
  return text.replace(/^\uFEFF/, '');
}

function cleanCell(cell) {
  return cell.trim().replace(/^[\t ]+|[\t ]+$/g, '');
}

export function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const input = String(text || '').replace(/^\uFEFF/, '');

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cleanCell(field));
      field = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i += 1;
      row.push(cleanCell(field));
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(cleanCell(field));
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(cleanCell(field));
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell !== ''));
}

function findColumns(header) {
  const idx = {
    time: -1,
    direction: -1,
    amount: -1,
    counterparty: -1,
    goods: -1,
    kind: -1,
    status: -1,
    extId: -1,
    remark: -1
  };
  let hasKind = false;
  let hasCurStatus = false;
  let hasAlipayCat = false;

  header.forEach((rawCol, i) => {
    const col = cleanCell(rawCol);
    if (col === '交易时间' && idx.time === -1) idx.time = i;
    else if (col === '收/支' && idx.direction === -1) idx.direction = i;
    else if (col.includes('金额') && idx.amount === -1) idx.amount = i;
    else if (col === '交易对方' && idx.counterparty === -1) idx.counterparty = i;
    else if ((col === '商品' || col === '商品说明') && idx.goods === -1) idx.goods = i;
    else if ((col === '交易类型' || col === '交易分类') && idx.kind === -1) {
      idx.kind = i;
      if (col === '交易类型') hasKind = true;
      if (col === '交易分类') hasAlipayCat = true;
    } else if ((col === '当前状态' || col === '交易状态') && idx.status === -1) {
      idx.status = i;
      if (col === '当前状态') hasCurStatus = true;
    } else if ((col === '交易单号' || col === '交易订单号') && idx.extId === -1) {
      idx.extId = i;
    } else if (col === '备注' && idx.remark === -1) {
      idx.remark = i;
    }
  });

  const source = hasKind && hasCurStatus ? 'wechat' : hasAlipayCat ? 'alipay' : 'csv';
  return { idx, source };
}

function normalizeDateTime(raw) {
  const match = String(raw || '').trim().match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})\s+(\d{1,2}):(\d{1,2})(?::\d{1,2})?/
  );
  if (!match) return '';
  const [, y, m, d, hh, mm] = match;
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${hh.padStart(2, '0')}:${mm.padStart(2, '0')}`;
}

function buildNote(counterparty, goods, remark) {
  const parts = [];
  const pushClean = (val) => {
    const s = cleanCell(String(val || ''));
    if (!s || s === '/') return;
    if (!parts.includes(s)) parts.push(s);
  };
  pushClean(counterparty);
  pushClean(goods);
  if (parts.length === 0) pushClean(remark);
  return parts.join(' · ');
}

export function parseBill(text) {
  const rows = parseCSV(text);
  const headerIdx = rows.findIndex(
    (r) => r.some((c) => c === '交易时间') && r.some((c) => c.includes('金额'))
  );
  if (headerIdx === -1) {
    throw new Error('未识别到微信或支付宝账单表头（需包含“交易时间”和“金额”列）');
  }

  const { idx, source } = findColumns(rows[headerIdx]);
  const records = [];
  let skipped = 0;

  for (let i = headerIdx + 1; i < rows.length; i += 1) {
    const row = rows[i];
    const dirRaw = idx.direction >= 0 ? row[idx.direction] || '' : '';
    let type = '';
    if (dirRaw === '支出') type = 'expense';
    else if (dirRaw === '收入') type = 'income';
    else {
      skipped += 1;
      continue;
    }

    const status = idx.status >= 0 ? row[idx.status] || '' : '';
    if (/退款|失败|关闭/.test(status)) {
      skipped += 1;
      continue;
    }

    const amountRaw = (idx.amount >= 0 ? row[idx.amount] || '' : '').replace(/[¥￥,\s]/g, '');
    const amount = Math.round(parseFloat(amountRaw) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      skipped += 1;
      continue;
    }

    const date = normalizeDateTime(idx.time >= 0 ? row[idx.time] : '');
    if (!date) {
      skipped += 1;
      continue;
    }

    const counterparty = idx.counterparty >= 0 ? row[idx.counterparty] || '' : '';
    const goods = idx.goods >= 0 ? row[idx.goods] || '' : '';
    const kind = idx.kind >= 0 ? row[idx.kind] || '' : '';
    const remark = idx.remark >= 0 ? row[idx.remark] || '' : '';
    const extId = idx.extId >= 0 ? cleanCell(row[idx.extId] || '') : '';

    const note = buildNote(counterparty, goods, remark);
    const category = guessCategory(`${counterparty} ${goods} ${kind}`, type);

    records.push({
      type,
      amount,
      category,
      note,
      date,
      source,
      ...(extId && extId !== '/' ? { extId } : {})
    });
  }

  return { source, records, skipped };
}
