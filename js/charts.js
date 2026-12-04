import { formatYuan } from './store.js';

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad)
  };
}

function describeArc(cx, cy, r, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function renderDonutChart(slices, totalCents, hideAmounts = false) {
  if (!slices.length || totalCents <= 0) {
    return '<div class="empty-desc">本月暂无支出数据，记一笔后将自动生成分类分布。</div>';
  }

  const size = 240;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 84;
  const strokeWidth = 34;

  let parts = '';
  if (slices.length === 1) {
    const only = slices[0];
    parts = `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${only.color}" stroke-width="${strokeWidth}" />`;
  } else {
    let cursor = 0;
    const gapDeg = 1.4;
    parts = slices
      .map((s) => {
        const span = (s.cents / totalCents) * 360;
        const start = cursor + gapDeg / 2;
        const end = cursor + Math.max(span - gapDeg / 2, 1.2);
        cursor += span;
        const d = describeArc(cx, cy, radius, start, Math.min(end, 359.95));
        return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${strokeWidth}"><title>${s.name} ${hideAmounts ? '****' : '¥' + formatYuan(s.cents)}</title></path>`;
      })
      .join('');
  }

  const centerAmount = hideAmounts ? '****' : `¥${formatYuan(totalCents)}`;

  return `
    <svg viewBox="0 0 ${size} ${size}" width="240" height="240" role="img" aria-label="支出分类环形图">
      ${parts}
      <text x="${cx}" y="${cy - 8}" text-anchor="middle" fill="var(--muted)" font-size="13" font-weight="600">本月总支出</text>
      <text x="${cx}" y="${cy + 18}" text-anchor="middle" fill="var(--ink)" font-size="20" font-weight="600">${centerAmount}</text>
    </svg>
  `;
}

export function renderMonthlyTrendChart(series, hideAmounts = false) {
  if (!series.length) {
    return '<div class="empty-desc">暂无近 6 个月趋势数据。</div>';
  }

  const width = 420;
  const height = 220;
  const padTop = 24;
  const padBottom = 38;
  const padLeft = 12;
  const padRight = 12;
  const plotH = height - padTop - padBottom;
  const maxCents = Math.max(
    100,
    ...series.map((d) => Math.max(d.expenseCents, d.incomeCents))
  );

  const slotW = (width - padLeft - padRight) / series.length;
  const barW = Math.min(20, slotW * 0.3);

  const bars = series
    .map((d, idx) => {
      const centerX = padLeft + slotW * (idx + 0.5);
      const expH = d.expenseCents > 0 ? Math.max((d.expenseCents / maxCents) * plotH, 4) : 2;
      const incH = d.incomeCents > 0 ? Math.max((d.incomeCents / maxCents) * plotH, 4) : 2;
      const expY = padTop + plotH - expH;
      const incY = padTop + plotH - incH;
      const shortMonth = `${Number(d.month.slice(5, 7))}月`;
      const expTip = hideAmounts ? '****' : `¥${formatYuan(d.expenseCents)}`;
      const incTip = hideAmounts ? '****' : `¥${formatYuan(d.incomeCents)}`;

      return `
        <g>
          <rect x="${(centerX - barW - 2).toFixed(1)}" y="${expY.toFixed(1)}" width="${barW.toFixed(1)}" height="${expH.toFixed(1)}" fill="var(--field-2)">
            <title>${d.month} 支出 ${expTip}</title>
          </rect>
          <rect x="${(centerX + 2).toFixed(1)}" y="${incY.toFixed(1)}" width="${barW.toFixed(1)}" height="${incH.toFixed(1)}" fill="var(--field-4)">
            <title>${d.month} 收入 ${incTip}</title>
          </rect>
          <text x="${centerX.toFixed(1)}" y="${height - 12}" text-anchor="middle" fill="var(--muted)" font-size="13" font-weight="600">${shortMonth}</text>
        </g>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${width} ${height}" width="100%" height="220" role="img" aria-label="近6个月收支趋势柱状图">
      <rect x="${padLeft}" y="${padTop + plotH}" width="${width - padLeft - padRight}" height="3" fill="var(--surface-strong)" />
      ${bars}
    </svg>
    <div class="trend-legend">
      <span class="legend-left"><span class="legend-swatch" style="background:var(--field-2)"></span>支出</span>
      <span class="legend-left"><span class="legend-swatch" style="background:var(--field-4)"></span>收入</span>
    </div>
  `;
}
