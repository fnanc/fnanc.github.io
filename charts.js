// Gráficos em SVG, sem biblioteca. Cada um tem dica ao passar o dedo/mouse, foco por teclado e tabela.
const NS = "http://www.w3.org/2000/svg";
const s = (t, a = {}, ...k) => { const e = document.createElementNS(NS, t); for (const [n, v] of Object.entries(a)) e.setAttribute(n, v); e.append(...k); return e; };
export const h = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [n, v] of Object.entries(a || {})) { if (v == null || v === false) continue; if (n.startsWith("on")) e.addEventListener(n.slice(2), v); else if (n === "class") e.className = v; else if (n in e && n !== "list" && n !== "form") e[n] = v; else e.setAttribute(n, v); } e.append(...k.flat(9).filter((x) => x != null && x !== false)); return e; };
let hidden = false; export const setHidden = (v) => (hidden = v);
export const brl = (c, d = 2) => hidden ? "R$ ••••" : (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: d, maximumFractionDigits: d }).replace("-", "\u2212\u2060");
const short = (c) => { if (hidden) return "•••"; const r = c / 100, a = Math.abs(r); return a >= 1e6 ? (r / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mi" : a >= 1000 ? (r / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : String(Math.round(r)); };
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const mName = (m, y = true) => MES[+m.slice(5) - 1] + (y ? "/" + m.slice(2, 4) : "");
function ticks(lo, hi) { const span = hi - lo || 1, raw = span / 4, p = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= raw); const a = []; for (let v = Math.floor(lo / st) * st; v < hi + st * 0.999; v += st) a.push(v); return a; }

// series: [{name, cls, type:'line'|'bar'|'band', v:[], hi:[], dash}]
export function chart({ title, note, labels, series, zero = true, mark }) {
  const stk = series.filter((x) => x.type === "stack"), below = (q, i) => stk.slice(0, stk.indexOf(q)).reduce((t, x) => t + (x.v[i] || 0), 0);
  const box = h("figure", { class: "chart" }), tip = h("div", { class: "tip", hidden: true }), holder = h("div", { class: "plot" });
  const shown = series.filter((x) => x.type !== "band");
  const table = h("div", { class: "scroll", hidden: true }, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Mês"), shown.map((x) => h("th", {}, x.name)))), h("tbody", {}, labels.map((l, i) => h("tr", {}, h("td", {}, l), shown.map((x) => h("td", {}, x.v[i] == null ? "–" : brl(x.v[i]))))))));
  const btn = h("button", { class: "link", type: "button", onclick: () => { table.hidden = !table.hidden; holder.hidden = !table.hidden; btn.textContent = table.hidden ? "Ver tabela" : "Ver gráfico"; } }, "Ver tabela");
  box.append(h("div", { class: "chart-head" }, h("h3", {}, title), btn), ...(note ? [h("p", { class: "note" }, note)] : []), h("div", { class: "legend" }, series.map((x) => h("span", {}, h("i", { class: `key ${x.type} ${x.cls}` }), x.name))), holder, table);
  const draw = () => {
    const W = Math.max(280, holder.clientWidth || 640), H = W < 480 ? 220 : 270, L = 52, R = 10, T = 10, B = 26, n = labels.length, vals = [...series.filter((x) => x.type !== "stack").flatMap((x) => [...x.v, ...(x.hi || [])]), ...(stk.length ? labels.map((_, i) => stk.reduce((t, x) => t + (x.v[i] || 0), 0)) : [])].filter((v) => v != null);
    const tk = ticks(Math.min(zero ? 0 : Infinity, ...vals), Math.max(zero ? 0 : -Infinity, ...vals)), lo = tk[0], hi = tk.at(-1), y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1)), step = (W - L - R) / n, x = (i) => L + step * (i + 0.5);
    const g = s("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": title, tabindex: "0" });
    for (const t of tk) g.append(s("line", { x1: L, x2: W - R, y1: y(t), y2: y(t), class: t === 0 ? "axis" : "grid" }), s("text", { x: L - 8, y: y(t) + 4, class: "tick end" }, short(t)));
    const every = Math.ceil(n / Math.floor((W - L) / 48)); labels.forEach((l, i) => { if (i % every === 0) g.append(s("text", { x: x(i), y: H - 7, class: "tick mid" }, l)); });
    if (mark > 0 && mark < n) g.append(s("line", { x1: L + step * mark, x2: L + step * mark, y1: T, y2: H - B, class: "now" }));
    const bars = series.filter((q) => q.type === "bar"), bw = Math.min(24, Math.max(2, (step * 0.76 - 2 * (bars.length - 1)) / bars.length));
    for (const q of series) {
      if (q.type === "band") { const pts = q.v.map((v, i) => [i, v, q.hi[i]]).filter((p) => p[1] != null); if (pts.length) g.append(s("path", { class: "band " + q.cls, d: "M" + pts.map(([i, , b]) => `${x(i)},${y(b)}`).join("L") + "L" + pts.reverse().map(([i, a]) => `${x(i)},${y(a)}`).join("L") + "Z" })); }
      else if (q.type === "stack") { const w = Math.min(34, Math.max(4, step * 0.68)); q.v.forEach((v, i) => { if (!(v > 0)) return; const b0 = below(q, i), top = q === stk.findLast((z) => z.v[i] > 0), y0 = y(b0) - (b0 ? 1 : 0), y1 = Math.min(y0 - 1, y(b0 + v) + (top ? 0 : 1)), r = top ? Math.min(4, w / 2, y0 - y1) : 0, x0 = x(i) - w / 2; g.append(s("path", { class: `bar ${q.cls}`, d: `M${x0},${y0}V${y1 + r}Q${x0},${y1} ${x0 + r},${y1}H${x0 + w - r}Q${x0 + w},${y1} ${x0 + w},${y1 + r}V${y0}Z` })); }); }
      else if (q.type === "bar") { const k = bars.indexOf(q); q.v.forEach((v, i) => { if (!v) return; const w = bw, x0 = x(i) - (bars.length * w + 2 * (bars.length - 1)) / 2 + k * (w + 2), a = y(0), b = y(v), r = Math.min(4, w / 2, Math.abs(a - b)), d = b < a ? 1 : -1; g.append(s("path", { class: `bar ${q.cls}${q.soft?.[i] ? " soft" : ""}`, d: `M${x0},${a}V${b + r * d}Q${x0},${b} ${x0 + r},${b}H${x0 + w - r}Q${x0 + w},${b} ${x0 + w},${b + r * d}V${a}Z` })); }); }
      else { let d = "", pen = false; q.v.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${x(i)},${y(v)}`; pen = true; }); g.append(s("path", { class: `line ${q.cls}${q.dash ? " dash" : ""}`, d })); }
    }
    const cross = s("line", { y1: T, y2: H - B, class: "cross", visibility: "hidden" }); g.append(cross); let cur = -1;
    const show = (i) => { cur = i = Math.max(0, Math.min(n - 1, i)); cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("visibility", "visible");
      tip.replaceChildren(h("b", {}, labels[i]), ...series.filter((q) => q.v[i] != null).map((q) => h("div", {}, h("i", { class: `key ${q.type === "stack" ? "bar" : "line"} ${q.cls}` }), h("strong", {}, q.type === "band" ? `${brl(q.v[i], 0)} a ${brl(q.hi[i], 0)}` : brl(q.v[i], 0)), " " + q.name)));
      tip.hidden = false; const tw = tip.offsetWidth, px = x(i); tip.style.left = Math.max(0, Math.min(W - tw, px > W / 2 ? px - tw - 10 : px + 10)) + "px"; tip.style.top = "8px"; };
    const hide = () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); };
    g.addEventListener("pointermove", (e) => show(Math.floor((e.clientX - g.getBoundingClientRect().left - L) / step))); g.addEventListener("pointerleave", hide); g.addEventListener("blur", hide); g.addEventListener("focus", () => { if (g.matches(":focus-visible")) show(n - 1); });
    g.addEventListener("keydown", (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(cur + d); } });
    holder.replaceChildren(g, tip);
  };
  let last = 0; new ResizeObserver(() => { const w = holder.clientWidth; if (w && w !== last) { last = w; draw(); } }).observe(holder);
  return box;
}
// Barras horizontais: valor contra um limite
export function bars(rows) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.v, r.ref || 0]));
  return h("ul", { class: "hbars" }, rows.map((r) => { const f = h("i", { class: "fill" + (r.over ? " over" : "") }); f.style.width = Math.max(0, (r.v / max) * 100) + "%"; const tr = h("div", { class: "track" }, f); if (r.ref) { const m = h("i", { class: "ref", title: "Orçado: " + brl(r.ref) }); m.style.left = (r.ref / max) * 100 + "%"; tr.append(m); } return h("li", {}, h("div", { class: "hb-top" }, h("span", {}, r.name), h("b", {}, brl(r.v, 0), r.ref ? h("small", {}, ` de ${brl(r.ref, 0)}${r.over ? " · passou" : ""}`) : "")), tr); }));
}
// Diferença em relação ao normal: para a direita gastou mais, para a esquerda gastou menos
export function deltas(rows, on) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.d)));
  return h("ul", { class: "deltas" }, rows.map((r) => { const f = h("i", { class: r.d > 0 ? "up" : "down" }); f.style.width = Math.max(2, (Math.abs(r.d) / max) * 50) + "%"; return h("li", {}, h("a", { href: on(r) }, h("span", { class: "hb-top" }, h("span", {}, r.name), h("b", {}, (r.d > 0 ? "+" : "\u2212") + brl(Math.abs(r.d), 0))), h("span", { class: "axis0" }, f), h("small", {}, `${brl(r.v, 0)}, normal ${brl(r.avg, 0)}`))); }));
}
