// The breaths counted while the animal slept, as a small line chart: one dot
// per count, oldest on the left, with the line at 30 a minute and the animal's
// own usual. `layout` is plain arithmetic; `breathChart` draws it.
//
// One series, one colour. A count above 30 is told by where it sits against
// the labelled line, not by a second colour: the theme's red and its brown
// cannot be told apart by everyone.

const WIDTH = 320;
const HEIGHT = 172;
const PAD = { left: 28, right: 46, top: 20, bottom: 24 };
export const SHOWN = 30; // the newest counts are drawn

/**
 * Where everything goes.
 * series: [{ t, rate }], oldest first; usual: a rate, or null while not known.
 * Returns { width, height, plot, lo, hi, ticks: [{ value, y }], limit (y of 30),
 *   usual (y or null), points: [{ t, rate, x, y }], label: { x, y } } where
 *   `label` is the place of the newest count's number.
 */
export function layout(series, usual = null) {
  const shown = series.slice(-SHOWN);
  const rates = shown.map((s) => s.rate);
  // Round numbers on the axis, with the line at 30 always in sight.
  const lo = Math.max(0, Math.floor((Math.min(20, ...rates) - 4) / 10) * 10);
  const hi = Math.max(40, Math.ceil((Math.max(...rates) + 4) / 10) * 10);
  const plot = {
    x: PAD.left,
    y: PAD.top,
    w: WIDTH - PAD.left - PAD.right,
    h: HEIGHT - PAD.top - PAD.bottom,
  };
  const y = (rate) => plot.y + plot.h * (1 - (rate - lo) / (hi - lo));
  const step = shown.length > 1 ? plot.w / (shown.length - 1) : 0;
  const ticks = [];
  for (let value = lo; value <= hi; value += 10) ticks.push({ value, y: y(value) });
  const points = shown.map((s, i) => ({
    ...s,
    // A single count sits in the middle.
    x: shown.length > 1 ? plot.x + i * step : plot.x + plot.w / 2,
    y: y(s.rate),
  }));
  const last = points.at(-1);
  // The number goes on the side the line does not come from: under the dot
  // after a fall, over it otherwise.
  const fell = points.length > 1 && points.at(-2).rate > last.rate;
  return {
    width: WIDTH,
    height: HEIGHT,
    plot,
    lo,
    hi,
    step,
    ticks,
    limit: y(30),
    usual: usual === null ? null : y(usual),
    points,
    label: { x: last.x, y: fell ? last.y + 18 : last.y - 9 },
  };
}

const date = (t) => {
  const d = new Date(t);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
};
const time = (t) => {
  const d = new Date(t);
  return `${date(t)} ${d.getHours()}時${String(d.getMinutes()).padStart(2, "0")}分`;
};

const draw = (name, attrs = {}, text = "") => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text) node.textContent = text;
  return node;
};
const make = (tag, className, text = "") => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};

/**
 * breaths: what Diary.breaths returns ({ series, usual }), with at least one
 * count. Returns a <figure>: the chart, the count under the finger, and the
 * same numbers as a table.
 */
export function breathChart({ series, usual }) {
  const L = layout(series, usual);
  const { plot, points } = L;
  const right = plot.x + plot.w;
  const last = points.at(-1);
  const svg = draw("svg", {
    viewBox: `0 0 ${L.width} ${L.height}`,
    role: "img",
    "aria-label": `眠っているときの呼吸の回数。記録は${points.length}回、いちばん新しい記録は1分あたり${last.rate}回です。`,
  });
  const add = (...nodes) => svg.append(...nodes);

  for (const tick of L.ticks)
    add(
      draw("line", { class: "chart-grid", x1: plot.x, x2: right, y1: tick.y, y2: tick.y }),
      draw("text", { class: "chart-tick", x: plot.x - 6, y: tick.y + 4, "text-anchor": "end" }, String(tick.value)),
    );

  // The two lines the counts are read against, each named at its right end.
  // The upper one is named above itself and the lower one below, so the names
  // stay apart when the lines are close.
  const above = L.usual !== null && L.usual < L.limit; // the usual lies above 30
  add(
    draw("line", { class: "chart-limit", x1: plot.x, x2: right, y1: L.limit, y2: L.limit }),
    draw("text", { class: "chart-note", x: right + 10, y: L.limit + (above ? 12 : -4) }, "目安"),
  );
  if (L.usual !== null)
    add(
      draw("line", { class: "chart-usual", x1: plot.x, x2: right, y1: L.usual, y2: L.usual }),
      draw("text", { class: "chart-note", x: right + 10, y: L.usual + (above ? -4 : 12) }, "ふだん"),
    );

  // Shows which count is being read; not drawn until the person picks one.
  const cursor = draw("line", { class: "chart-cursor", y1: plot.y, y2: plot.y + plot.h });
  cursor.style.display = "none";
  add(cursor);
  if (points.length > 1)
    add(draw("polyline", { class: "chart-line", points: points.map((p) => `${p.x},${p.y}`).join(" ") }));
  for (const p of points) add(draw("circle", { class: "chart-dot", cx: p.x, cy: p.y, r: 4 }));
  // Only the newest count carries its number; the rest are read off the axis,
  // under the finger, or in the table.
  add(draw("text", { class: "chart-value", x: L.label.x, y: L.label.y, "text-anchor": "middle" }, String(last.rate)));

  const first = points[0];
  add(draw("text", { class: "chart-tick", x: plot.x, y: L.height - 6 }, date(first.t)));
  if (date(first.t) !== date(last.t))
    add(draw("text", { class: "chart-tick", x: right, y: L.height - 6, "text-anchor": "end" }, date(last.t)));

  const readout = make("p", "chart-readout");
  readout.setAttribute("aria-live", "polite");
  const select = (p, picked = true) => {
    cursor.setAttribute("x1", p.x);
    cursor.setAttribute("x2", p.x);
    if (picked) cursor.style.display = "";
    readout.textContent = `${time(p.t)}　1分あたり${p.rate}回${p === last ? "（いちばん新しい記録）" : ""}`;
  };
  // Each count answers to a strip far wider than its dot.
  const wide = Math.max(24, L.step);
  for (const p of points) {
    const hit = draw("rect", {
      class: "chart-hit",
      x: p.x - wide / 2,
      y: plot.y,
      width: wide,
      height: plot.h,
      tabindex: 0,
      "aria-label": `${time(p.t)}、1分あたり${p.rate}回`,
    });
    for (const event of ["pointerenter", "pointerdown", "focus"])
      hit.addEventListener(event, () => select(p));
    add(hit);
  }
  select(last, false);

  const key = make(
    "p",
    "chart-key",
    usual === null
      ? "目安：1分30回。続けて30回以上なら、動物病院で相談を。ふだんの回数は、記録が6回たまると出ます。"
      : `目安：1分30回。ふだん：これまでの記録のまんなか（約${usual}回）。`,
  );

  const table = make("table");
  const head = make("tr");
  head.append(make("th", "", "数えたとき"), make("th", "", "1分あたり"));
  table.append(head);
  for (const p of [...points].reverse()) {
    const line = make("tr");
    line.append(make("td", "", time(p.t)), make("td", "", `${p.rate}回`));
    table.append(line);
  }
  const details = make("details");
  details.append(make("summary", "", "表で見る"), table);

  const figure = make("figure", "chart");
  figure.append(svg, readout, key, details);
  return figure;
}
