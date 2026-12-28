// Leitor mínimo de .xlsx e .ofx. Roda no navegador: o arquivo não sai do aparelho, só os lançamentos lidos.
const dec = new TextDecoder();
async function unzip(buf) {
  const v = new DataView(buf), files = new Map(); let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("Este arquivo não é uma planilha .xlsx.");
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    const m = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), n = v.getUint16(p + 28, true), o = v.getUint32(p + 42, true);
    files.set(dec.decode(new Uint8Array(buf, p + 46, n)), { m, size, o }); p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  let total = 0; // soma de todas as abas
  return async (name) => {
    const f = files.get(name); if (!f) return null;
    const d = new Uint8Array(buf, f.o + 30 + v.getUint16(f.o + 26, true) + v.getUint16(f.o + 28, true), f.size);
    if (!f.m) return dec.decode(d);
    // Um arquivo pequeno pode virar gigabytes ao abrir: conta os bytes e para no limite
    const parts = [], r = new Blob([d]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    for (let c; !(c = await r.read()).done; ) { total += c.value.byteLength; if (total > 60e6) { await r.cancel(); throw new Error("Esta planilha é grande demais."); } parts.push(c.value); }
    return new Blob(parts).text();
  };
}
const xml = (s) => new DOMParser().parseFromString(s, "application/xml");
const tags = (n, t) => [...n.getElementsByTagNameNS("*", t)];
const colOf = (r) => [...r.replace(/\d/g, "")].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0);

export async function readSheets(buf, wanted) {
  if (buf.byteLength > 15e6) throw new Error("Esta planilha é grande demais.");
  const read = await unzip(buf), wb = xml(await read("xl/workbook.xml")), rels = new Map(tags(xml(await read("xl/_rels/workbook.xml.rels")), "Relationship").map((r) => [r.getAttribute("Id"), r.getAttribute("Target")]));
  const ss = await read("xl/sharedStrings.xml"), strings = ss ? tags(xml(ss), "si").map((s) => tags(s, "t").filter((t) => t.parentNode.localName !== "rPh").map((t) => t.textContent).join("")) : [];
  const out = {}; if (tags(wb, "sheet").length > 100) throw new Error("Esta planilha é grande demais.");
  for (const s of tags(wb, "sheet")) {
    const name = s.getAttribute("name"); if (!wanted(name)) continue;
    const id = s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") || s.getAttribute("r:id"), t = rels.get(id);
    const doc = xml(await read(t.startsWith("/") ? t.slice(1) : "xl/" + t));
    out[name] = tags(doc, "row").map((r) => { const row = []; for (const c of tags(r, "c")) { const x = tags(c, "v")[0]?.textContent, ty = c.getAttribute("t"); const val = ty === "s" ? strings[+x] : ty === "inlineStr" ? tags(c, "t").map((q) => q.textContent).join("") : x == null || ty === "e" ? null : ty === "str" ? x : Number(x); if (val != null && val !== "" && colOf(c.getAttribute("r")) <= 500) row[colOf(c.getAttribute("r"))] = val; } return row; });
  }
  return out;
}

const MONTHS = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
export const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
const first = (n) => norm(n).split(" ")[0];
const isoDate = (n) => new Date(Math.round((n - 25569) * 864e5)).toISOString().slice(0, 10);

// Entende as abas Jan…Dez do modelo do Idec usado nas duas planilhas
export async function readBudget(buf, { cats, me, members }) {
  const sheets = await readSheets(buf, (n) => MONTHS.includes(norm(n))), entries = Object.entries(sheets);
  if (!entries.length) throw new Error("Não encontrei as abas Jan, Fev, Mar… nesta planilha.");
  const byName = new Map(), byCode = new Map(cats.map((c) => [c.code, c]));
  // O nome original da planilha manda, mesmo que a categoria tenha mudado de nome ou de grupo no portal
  const bySheet = new Map(); for (const c of cats) { byName.set(norm(c.grp) + "|" + norm(c.name), c); if (c.sheet_name && !bySheet.has(norm(c.sheet_name))) bySheet.set(norm(c.sheet_name), c); }
  const hasCard = entries.some(([, rows]) => rows.some((r) => r.includes("CC") || r.includes("PC"))), others = members.filter((m) => m.id !== me.id).map((m) => first(m.name));
  const months = [], notes = { fixedSalary: 0, odd: [], noDate: 0, bill: 0, help: 0 };
  for (const [sheet, rows] of entries) {
    const hi = rows.findIndex((r) => r.some((c) => norm(c) === "COD")); if (hi < 0) continue;
    const head = rows[hi], cc = head.findIndex((c) => norm(c) === "COD"), dc = head.findIndex((c) => norm(c) === "DATA"), tc = head.findIndex((c) => norm(c) === "DESCRITIVO"), vc = head.findIndex((c) => norm(c).startsWith("VALOR"));
    const year = rows.slice(0, hi + 1).flat().find((x) => Number(x) >= 2000 && Number(x) < 2100) || new Date().getFullYear(), month = `${year}-${String(MONTHS.indexOf(norm(sheet)) + 1).padStart(2, "0")}`;
    let prev = 0; for (const r of rows.slice(0, hi + 1)) { const i = r.findIndex((c) => norm(c).startsWith("SALDO DO MES ANTERIOR")); if (i >= 0) prev = Number(r.slice(i + 1).find((x) => typeof x === "number")) || 0; }
    const out = [], seen = new Map(); let start = true;
    for (const r of rows.slice(hi + 1)) {
      const code = String(r[cc] ?? "").trim().toUpperCase(); let val = r[vc]; if (!/^[A-Z]\d+$/.test(code) || typeof val !== "number" || !val) continue;
      const how = String(r[vc + 1] ?? "").trim().toUpperCase(), income = code[0] === "R", desc = String(r[tc] ?? r[cc - 1] ?? "").replace(/\s+/g, " ").trim() || "Lançamento";
      // Algumas planilhas somam o saldo do mês anterior dentro do primeiro salário: aqui ele é separado
      if (start && code === "R1" && Math.abs(prev) > 0.005 && r.slice(vc + 2).some((x) => typeof x === "number" && Math.abs(x - val) < 0.005)) { val -= prev; notes.fixedSalary++; }
      start = false;
      let c = bySheet.get(norm(r[cc - 1])) || byName.get(norm(r[cc - 2]) + "|" + norm(r[cc - 1])) || byCode.get(code);
      if (c?.code === "F7" && !hasCard) { c = byCode.get("F11"); notes.bill++; } // sem compras do cartão na planilha, a fatura é o único registro do gasto
      if (c?.code === "F10" && others.some((o) => o && ` ${norm(desc)} `.includes(` ${o} `))) { c = byCode.get("X2"); notes.help++; }
      let sign = income ? 1 : -1; if (income && how === "DB") sign = -1; if (!income && (how === "DP" || how === "RD")) sign = 1;
      if (sign < 0 && income) notes.odd.push(`${sheet}: ${desc}`);
      let date = typeof r[dc] === "number" ? isoDate(r[dc]) : null; if (!date || date < "2015" || date > "2099") { date = month + "-01"; notes.noDate++; }
      const amount = Math.round(val * 100) * sign, k = `${month}|${date}|${desc}|${amount}|${code}`, n = (seen.get(k) || 0) + 1; seen.set(k, n);
      out.push({ ext: `${k}|${n}`.slice(-200), date, month, description: desc.slice(0, 200), amount, category_id: c?.id ?? null, kind: c?.kind });
    }
    if (out.length) months.push({ month, rows: out, income: out.filter((x) => x.kind === "income").reduce((s, x) => s + x.amount, 0), spend: -out.filter((x) => x.kind === "expense").reduce((s, x) => s + x.amount, 0) });
  }
  months.sort((a, b) => (a.month < b.month ? -1 : 1));
  return { months, notes };
}

export function readOfx(textIn) {
  const get = (s, t) => (s.match(new RegExp(`<${t}>([^<\\r\\n]*)`, "i")) || [])[1]?.trim() || "", cent = (s) => Math.round(Number(s.replace(",", ".")) * 100);
  const credit = /<CREDITCARDMSGSRSV1>/i.test(textIn), rows = [...textIn.matchAll(/<STMTTRN>([\s\S]*?)(?=<STMTTRN>|<\/BANKTRANLIST>|<\/STMTTRN>)/gi)].map(([, t]) => { const d = get(t, "DTPOSTED"); return { ext: get(t, "FITID"), date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, description: (get(t, "MEMO") || get(t, "NAME") || "Lançamento").replace(/&amp;/g, "&").slice(0, 200), amount: cent(get(t, "TRNAMT")) }; }).filter((r) => r.amount);
  const seen = new Map(); for (const r of rows) { const k = `${r.ext}|${r.date}|${r.amount}|${r.description}`, n = (seen.get(k) || 0) + 1; seen.set(k, n); r.ext = `${k}|${n}`.slice(-200); }
  const id = get(textIn, "ACCTID"), bal = cent(get(textIn, "BALAMT")); if (!rows.length) throw new Error("Não encontrei lançamentos neste arquivo OFX.");
  return { rows, account: { ext: (get(textIn, "BANKID") || get(textIn, "FID")) + "-" + id, name: `${get(textIn, "ORG") || "Conta"} final ${id.slice(-4)}`, type: credit ? "credit" : "bank", balance: Number.isFinite(bal) ? bal : null } };
}
