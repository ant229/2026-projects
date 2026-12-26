// The line chart used for progression, and its tooltip. Everything is drawn at the element's real width.

import { html } from './format.js';

const M = { top: 18, right: 16, bottom: 28, left: 58 };

/**
 * series: [{ name, color, points: [{ x, y, title, note, big }], path: "step" | "line" | "none", dashed }]
 * marks: [{ y, name }] dashed reference lines. Lower times are drawn higher up.
 */
export function lineChart(host, { series, marks = [], xTicks, xRange, format, label }) {
  const draw = () => {
    const width = host.clientWidth;
    if (!width) return;
    const tall = width < 520 ? 260 : 320;
    const all = series.flatMap((s) => s.points.map((p) => p.y));
    let low = Math.min(...all);
    let high = Math.max(...all);
    // Only show a reference line that is near the data, so it cannot flatten the chart.
    const shown = marks.filter((m) => m.y > low - (high - low) * 0.6 && m.y < high);
    low = Math.min(low, ...shown.map((m) => m.y));
    const room = Math.max(20, (high - low) * 0.08);
    low -= room; high += room;
    const x = (v) => M.left + ((v - xRange[0]) / (xRange[1] - xRange[0] || 1)) * (width - M.left - M.right);
    const y = (v) => M.top + ((v - low) / (high - low)) * (tall - M.top - M.bottom);
    const step = niceStep((high - low) / 4);
    const yTicks = [];
    for (let t = Math.ceil(low / step) * step; t <= high; t += step) yTicks.push(t);
    const spacing = (width - M.left - M.right) / xTicks.length;
    const path = (s) => s.points.map((p, i) =>
      (i === 0 ? `M${x(p.x)},${y(p.y)}` : s.path === 'step' ? `H${x(p.x)}V${y(p.y)}` : `L${x(p.x)},${y(p.y)}`)).join('');

    host.innerHTML = html`<svg width="${width}" height="${tall}" role="img" aria-label="${label}">
      ${yTicks.map((t) => html`<line class="grid" x1="${M.left}" x2="${width - M.right}" y1="${y(t)}" y2="${y(t)}"/>
        <text class="tick" x="${M.left - 8}" y="${y(t) + 4}" text-anchor="end">${format(t)}</text>`)}
      ${xTicks.map((t, i) => (spacing < 54 && i % 2 ? '' : html`<text class="tick" x="${Math.min(x(t.x), width - (t.anchor ? 52 : 0))}" y="${tall - 8}" text-anchor="${t.anchor ?? 'middle'}">${t.name}</text>`))}
      ${shown.map((m) => html`<line class="mark" x1="${M.left}" x2="${width - M.right}" y1="${y(m.y)}" y2="${y(m.y)}"/>
        <text class="mark-name" x="${width - M.right}" y="${y(m.y) - 5}" text-anchor="end">${m.name}</text>`)}
      ${series.map((s) => html`${s.path !== 'none' && html`<path d="${path(s)}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-dasharray="${s.dashed ? '6 4' : 'none'}"/>`}
        ${s.points.map((p) => !p.hidden && html`<circle cx="${x(p.x)}" cy="${y(p.y)}" r="${p.big ? 5 : 3.5}" fill="${s.color}" fill-opacity="${p.faint ? 0.45 : 1}" class="dot"/>`)}`)}
      <circle class="focus" r="8" cx="-20" cy="-20"/>
    </svg><div class="tip" hidden></div>`;

    const points = series.flatMap((s) => s.points.filter((p) => !p.hidden).map((p) => ({ ...p, px: x(p.x), py: y(p.y), name: series.length > 1 ? s.name : '' })));
    const tip = host.querySelector('.tip');
    const focus = host.querySelector('.focus');
    host.onpointermove = (event) => {
      const box = host.getBoundingClientRect();
      const [mx, my] = [event.clientX - box.left, event.clientY - box.top];
      const near = points.reduce((best, p) => {
        const d = (p.px - mx) ** 2 + ((p.py - my) * 0.5) ** 2;
        return !best || d < best.d ? { p, d } : best;
      }, null)?.p;
      if (!near) return;
      focus.setAttribute('cx', near.px);
      focus.setAttribute('cy', near.py);
      tip.hidden = false;
      tip.innerHTML = html`<b>${format(near.y)}</b><span>${near.name}</span><span>${near.title}</span><span>${near.note}</span>`;
      tip.style.left = `${Math.min(Math.max(near.px - 90, 0), width - 190)}px`;
      tip.style.top = near.py > 120 ? `${near.py - tip.offsetHeight - 14}px` : `${near.py + 16}px`;
    };
    host.onpointerleave = () => { tip.hidden = true; focus.setAttribute('cx', -20); };
  };
  const watch = new ResizeObserver(draw);
  watch.observe(host);
  draw();
}

function niceStep(rough) {
  return [10, 20, 50, 100, 200, 500, 1000, 1500, 3000, 6000, 12000].find((s) => s >= rough) ?? 30000;
}

/** Best times grouped into even bins, with dashed lines where the conference finals start. */
export function histogram(times, format) {
  const low = times[0];
  const high = times.at(-1);
  const size = niceStep((high - low) / 14);
  const start = Math.floor(low / size) * size;
  const bins = Array.from({ length: Math.floor((high - start) / size) + 1 }, (_, i) => ({ from: start + i * size, n: 0 }));
  for (const t of times) bins[Math.floor((t - start) / size)].n += 1;
  const most = Math.max(...bins.map((b) => b.n));
  return html`<div class="bins" role="img" aria-label="How many swimmers have a best time in each range">
    ${bins.map((b, i) => html`<div class="bin" title="${format(b.from)} to ${format(b.from + size - 1)}: ${b.n}">
      <span>${b.n || ''}</span><i style="height:${(150 * b.n) / most}px"></i><small>${i % 2 ? '' : format(b.from).replace(/\.00$/, '')}</small></div>`)}
  </div>`;
}

