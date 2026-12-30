import { html, raw } from './ui.js';
import { parse, shortDate } from './dates.js';

let specs = [];
export const resetCharts = () => { specs = []; };
// points: [{date, y, tip}], line: [{date, y}] (defaults to the points themselves)
export function chart(spec) { specs.push(spec); return html`<div class="chart" data-chart="${specs.length - 1}" style="height:${spec.height ?? 200}px"></div>`; }

export function sparkline(ys) {
  if (ys.length < 2) return raw('<span class="spark"></span>');
  const lo = Math.min(...ys), hi = Math.max(...ys), k = hi - lo || 1;
  const pt = ys.map((y, i) => [4 + (i / (ys.length - 1)) * 60, hi === lo ? 12 : 20 - ((y - lo) / k) * 16]);
  const [ex, ey] = pt.at(-1);
  return raw(`<svg class="spark" viewBox="0 0 70 24" aria-hidden="true"><polyline points="${pt.map(p => p.map(n => n.toFixed(1)).join()).join(' ')}"/><circle cx="${ex}" cy="${ey.toFixed(1)}" r="4"/></svg>`);
}

const niceStep = span => { const p = 10 ** Math.floor(Math.log10(span / 5)); return [1, 2, 5, 10].map(m => m * p).find(s => span / s <= 5) ?? span; };

export function mountCharts(root) {
  for (const el of root.querySelectorAll('[data-chart]')) draw(el, specs[el.dataset.chart]);
}
function draw(el, { points, line = points, unit = '', label, target }) {
  const W = el.clientWidth, H = el.clientHeight;
  if (!W || !points.length) return;
  const L = 38, R = 46, T = 12, B = 24;
  const ys = [...points, ...line].map(p => p.y);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  // A goal far away would flatten the line, so it only joins the chart when it is near.
  const goal = target && target.y > lo - 5 && target.y < hi + 5 ? target : null;
  if (goal) { lo = Math.min(lo, goal.y); hi = Math.max(hi, goal.y); }
  const pad = Math.max((hi - lo) * 0.12, 0.5); lo -= pad; hi += pad;
  const step = niceStep(hi - lo);
  const t0 = +parse(points[0].date), t1 = +parse(points.at(-1).date);
  const x = d => (t1 === t0 ? (L + W - R) / 2 : L + ((+parse(d) - t0) / (t1 - t0)) * (W - L - R));
  const y = v => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const ticks = []; for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(+v.toFixed(4));
  const path = line.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(p.y).toFixed(1)}`).join('');
  const end = line.at(-1);
  const raws = line !== points ? points.map(p => `<circle class="raw" cx="${x(p.date).toFixed(1)}" cy="${y(p.y).toFixed(1)}" r="2.5"/>`).join('') : '';
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">
    ${ticks.map(v => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
    <text x="${t1 === t0 ? x(points[0].date) : L}" y="${H - 5}" text-anchor="${t1 === t0 ? 'middle' : 'start'}">${shortDate(points[0].date)}</text>
    ${t1 === t0 ? '' : `<text x="${W - R}" y="${H - 5}" text-anchor="end">${shortDate(points.at(-1).date)}</text>`}
    ${goal ? `<line class="goalline" x1="${L}" x2="${W - R}" y1="${y(goal.y)}" y2="${y(goal.y)}"/><text class="goallabel" x="${L + 4}" y="${y(goal.y) - 6}">${goal.label}</text>` : ''}
    ${raws}<path class="line" d="${path}"/><circle class="end" cx="${x(end.date)}" cy="${y(end.y)}" r="5"/>
    <text class="endlabel" x="${x(end.date) + 10}" y="${y(end.y) + 5}">${end.y.toFixed(1)}</text>
    <g class="cross" visibility="hidden"><line y1="${T}" y2="${H - B}"/><circle r="5"/></g></svg><div class="tip" hidden></div>`;
  const svg = el.firstChild, cross = svg.querySelector('.cross'), tip = el.lastChild;
  const show = e => {
    const px = e.clientX - el.getBoundingClientRect().left;
    const i = points.reduce((b, p, j) => (Math.abs(x(p.date) - px) < Math.abs(x(points[b].date) - px) ? j : b), 0);
    const p = points[i], cx = x(p.date);
    cross.setAttribute('visibility', 'visible');
    cross.firstChild.setAttribute('x1', cx); cross.firstChild.setAttribute('x2', cx);
    cross.lastChild.setAttribute('cx', cx); cross.lastChild.setAttribute('cy', y(p.y));
    tip.hidden = false;
    tip.innerHTML = html`<b>${p.tip ?? `${p.y} ${unit}`}</b><span>${shortDate(p.date)}${p.sub ? ` · ${p.sub}` : ''}</span>`;
    tip.style.left = `${Math.min(Math.max(cx, tip.offsetWidth / 2), W - tip.offsetWidth / 2)}px`;
  };
  const hide = () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  svg.addEventListener('pointermove', show); svg.addEventListener('pointerdown', show);
  svg.addEventListener('pointerleave', hide);
}
