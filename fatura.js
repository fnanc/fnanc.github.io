// Lê a fatura do cartão Bradesco (PDF) no próprio aparelho: o arquivo não sai daqui, só os lançamentos confirmados
const VAL = /^(\d{1,3}(?:\.\d{3})*,\d\d)\s*(-)?$/, toC = (s) => Math.round(Number(s.replace(/\./g, "").replace(",", ".")) * 100), odd = (m) => { throw new Error(m); };
// pages: uma lista por página de { s: texto, x, y, w }
export function readBill(pages) {
  const flat = pages[0] || [], byLine = (items) => { const l = []; for (const t of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) { const g = l.at(-1); if (g && Math.abs(g.y - t.y) < 2.5) g.t.push(t); else l.push({ y: t.y, t: [t] }); } for (const g of l) g.t.sort((a, b) => a.x - b.x); return l; };
  const near = (re) => { for (const g of byLine(flat)) { const i = g.t.findIndex((t) => re.test(t.s)); if (i < 0) continue; const m = g.t.slice(i).map((t) => t.s).join(" ").match(/(\d{1,3}(?:\.\d{3})*,\d\d)/); if (m) return toC(m[1]); } return null; };
  const v = flat.find((t) => /^Vencimento$/i.test(t.s.trim())), due = v && flat.find((t) => /^\d\d\/\d\d\/20\d\d$/.test(t.s.trim()) && Math.abs(t.x - v.x) < 25 && t.y < v.y && v.y - t.y < 30)?.s.trim();
  const total = near(/^\(=\)\s*Total/i), before = near(/^Saldo anterior/i);
  if (!due || total == null || before == null) odd("Não reconheci este PDF. Use a fatura fechada do cartão Bradesco, baixada no app ou no site.");
  const [, dm, dy] = due.split("/").map(Number), rows = []; let last = null;
  for (const p of pages.slice(1)) for (const { t } of byLine(p.filter((t) => t.x < 361))) {
    const nums = t.filter((i) => VAL.test(i.s.trim()) && i.x + i.w > 335 && i.x > 300), n = nums.at(-1); if (!n) continue;
    const m = n.s.trim().match(VAL), back = m[2] || t.some((i) => i.s.trim() === "-" && i.x > n.x), amount = toC(m[1]) * (back ? 1 : -1), d = t[0].s.trim().match(/^(\d\d)\/(\d\d)$/), cut = t.find((i) => i.x > 100 && VAL.test(i.s.trim())), name = t.filter((i) => i.x >= 60 && i.x < Math.min(203, cut.x)).map((i) => i.s.trim()).join(" ").replace(/\s+/g, " ").trim(), all = t.map((i) => i.s).join(" ");
    if (/^Total\b/i.test(all)) continue;
    if (!d || t[0].x > 60) { if (last && /parcelad/i.test(all)) { last.amount += amount; continue; } odd("Encontrei uma linha que não sei ler nesta fatura: " + all.slice(0, 60)); } // juros e IOF do parcelado entram na parcela, como o banco faz
    const pt = name.match(/^(.*?)\s*(\d\d)\/(\d\d)$/), k = pt ? +pt[2] : 0, q = pt ? +pt[3] : 0, part = q > 1 && k >= 1 && k <= q, mo = +d[2]; let y = mo > dm ? dy - 1 : dy;
    while (part && (dy - y) * 12 + dm - mo < k - 1) y--;
    rows.push((last = { date: `${y}-${d[2]}-${d[1]}`, description: part ? `${pt[1]} (${k}/${q})` : name, amount }));
  }
  const sum = rows.reduce((s, r) => s - r.amount, 0);
  if (!rows.length || sum !== total - before) odd("A soma das compras lidas não bate com o total da fatura, então nada foi importado. Mande o PDF para o Claude ajustar.");
  return { due: `${dy}-${String(dm).padStart(2, "0")}-${due.slice(0, 2)}`, total, rows };
}
export async function openBill(buf) {
  const pdf = await import("./pdf/pdf.js"); pdf.GlobalWorkerOptions.workerSrc = new URL("./pdf/worker.js", import.meta.url).href;
  let d; try { d = await pdf.getDocument({ data: new Uint8Array(buf), verbosity: 0 }).promise; } catch (e) { throw new Error(e?.name === "PasswordException" ? "Este PDF tem senha. Baixe a fatura sem senha no app Bradesco Cartões." : "Não consegui abrir este PDF."); }
  const pages = []; for (let i = 1; i <= Math.min(d.numPages, 12); i++) pages.push((await (await d.getPage(i)).getTextContent()).items.filter((t) => t.str?.trim()).map((t) => ({ s: t.str, x: t.transform[4], y: t.transform[5], w: t.width })));
  return readBill(pages);
}
