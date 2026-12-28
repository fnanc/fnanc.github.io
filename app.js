import { h, chart, bars, brl, mName, setHidden, deltas } from "./charts.js";
import { icon } from "./icons.js";
import { API } from "./config.js";

if (top !== self) document.documentElement.hidden = true; // não funciona dentro de outra página
import { readBudget, readOfx } from "./xlsx.js";
import { run, split, kindOf } from "./crises.js";

// Dentro de outro site, alguém poderia cobrir a tela e fazer você tocar sem ver
if (window.top !== window.self) { document.body.textContent = "Abra o Fnanc direto em fnanc.github.io."; throw new Error("Fnanc não abre dentro de outra página."); }
const ENTRY = { config: "A entrada com Google ainda não foi configurada.", expirou: "O pedido expirou. Tente entrar de novo.", cancelou: "A entrada com Google foi cancelada.", google: "O Google não confirmou a entrada. Tente de novo.", admin: "Só a conta do administrador pode abrir o portal pela primeira vez.", convite: "Este convite expirou ou já foi usado. Peça um novo.", "outro-email": "Este convite é para outro e-mail. Entre com a conta Google que recebeu o convite.", "sem-acesso": "Esta conta Google ainda não tem acesso. Peça um convite à família." };
const app = document.getElementById("app"), toastEl = document.getElementById("toast"); let toastT;
const toast = (m) => { toastEl.textContent = m; toastEl.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove("on"), 4500); };
const S = { me: null, family: "", base: null, who: "all", win: 24, hide: false };
const store = { get: (k) => { try { return localStorage.getItem("fnanc." + k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem("fnanc." + k) : localStorage.setItem("fnanc." + k, v); } catch {} } };
S.hide = store.get("hide") === "1"; setHidden(S.hide);
async function api(method, path, body) {
  const t = store.get("t"), head = { ...(t ? { Authorization: "Bearer " + t } : {}), ...(method === "GET" ? {} : { "Content-Type": "application/json" }) };
  let r; try { r = await fetch(API + "/api/" + path, { method, headers: head, credentials: "omit", ...(method === "GET" ? {} : { body: JSON.stringify(body || {}) }) }); } catch { throw new Error("Sem conexão. Confira a internet e tente de novo."); }
  const d = await r.json().catch(() => ({})); if (!r.ok) { if (r.status === 401 && S.me) { S.me = null; store.set("t"); render(); } throw Object.assign(new Error(d.error || "Algo falhou. Tente de novo."), { status: r.status }); } return d;
}
const act = (fn, okMsg) => async (e) => { e?.preventDefault?.(); const b = e?.submitter || e?.currentTarget; if (b && "disabled" in b) b.disabled = true; try { await fn(e); if (okMsg) toast(okMsg); } catch (x) { toast(x.message); } finally { if (b && "disabled" in b) b.disabled = false; } };
const money = (v) => { const t = String(v).trim().replace(/[R$\s]/g, ""), n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : /^\-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t); if (!t || !Number.isFinite(n)) throw new Error("Escreva o valor assim: 1.250,00"); return Math.round(n * 100); };
const plain = (c) => (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
const dBR = (d) => d.slice(8, 10) + "/" + d.slice(5, 7) + "/" + d.slice(2, 4);
const addM = (m, n) => { const [y, k] = m.split("-").map(Number), t = y * 12 + k - 1 + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };
const fv = (f) => Object.fromEntries(new FormData(f)), can = () => S.me.role !== "viewer";
const field = (label, a) => h("label", {}, label, h("input", { required: true, autocomplete: "off", ...a }));
const select = (label, name, opts, value) => h("label", {}, label, sel(name, opts, value));
const sel = (name, opts, value, on) => { const e = h("select", { name, onchange: on || null }, opts.map(([v, t]) => h("option", { value: v }, t))); if (value != null) e.value = value; return e; };
const monthInput = (label, name, value, req = true) => { // seletor próprio: o campo "month" não existe em todos os navegadores
  const y0 = new Date().getFullYear(), hid = h("input", { type: "hidden", name, value: value || "" }), ms = [["", "Mês"], ...Array.from({ length: 12 }, (_, i) => [String(i + 1).padStart(2, "0"), mName("2000-" + String(i + 1).padStart(2, "0"), false)])], ys = [["", "Ano"], ...Array.from({ length: 41 }, (_, i) => [String(y0 + i), String(y0 + i)])];
  const m = sel("", ms, value?.slice(5) || ""), y = sel("", ys, value?.slice(0, 4) || ""); m.required = y.required = req; m.setAttribute("aria-label", label + ": mês"); y.setAttribute("aria-label", label + ": ano"); m.onchange = y.onchange = () => (hid.value = m.value && y.value ? `${y.value}-${m.value}` : "");
  return h("div", { class: "row" }, h("label", {}, label, m), h("label", {}, "\u00a0", y), hid);
};
const catGroups = (kinds) => { const g = new Map(); for (const c of S.base.cats) if (c.active && (!kinds || kinds.includes(c.kind))) g.set(c.grp, [...(g.get(c.grp) || []), c]); return g; };
const catSelect = (value, on, { kinds, empty = "Escolher categoria", name = "category_id", label } = {}) => { const e = h("select", { name, onchange: on || null }, h("option", { value: "" }, empty), [...catGroups(kinds)].map(([g, l]) => { const o = h("optgroup", {}, l.map((c) => h("option", { value: c.id }, c.name))); o.label = g; return o; })); const c = value && S.base.cats.find((x) => x.id === value); if (c && !e.querySelector(`option[value="${value}"]`)) e.append(h("option", { value }, c.name)); e.value = value || ""; if (label) e.setAttribute("aria-label", label); return e; };
const whoName = (id) => S.base.members.find((m) => m.id === id)?.name.split(" ")[0] || "";
const load = async () => (S.base = await api("GET", "base"));

// ---------- Entrada ----------
const rand = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const sha = async (t) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const query = () => new URLSearchParams(location.hash.split("?")[1] || "");
const mark = () => { const i = h("img", { src: "mark.svg", alt: "", width: 38, height: 42 }); return i; };
const cover = (t, ...k) => app.replaceChildren(h("div", { class: "cover" }, h("div", { class: "cover-top" }, mark(), h("p", { class: "brand" }, "Fnanc")), h("div", { class: "cover-body" }, h("h1", {}, t), k)));
async function enter(setup, ready) {
  const inv = location.hash.startsWith("#/convite") && query().get("c"), err = new URLSearchParams(location.search).get("erro"), alert = err ? h("p", { class: "cover-err", role: "alert" }, Object.hasOwn(ENTRY, err) ? ENTRY[err] : "Não foi possível entrar. Tente de novo.") : null;
  if (err) history.replaceState(null, "", location.pathname + location.hash);
  if (!ready) return cover("Quase pronto", h("p", {}, "Falta ligar a entrada com Google nas configurações."));
  let i; if (inv) try { i = await api("POST", "auth/invite", { invite: inv }); } catch (e) { return cover("Convite indisponível", h("p", {}, e.message)); }
  cover(i ? `${i.name.split(" ")[0]}, este é o convite para ${i.family}` : "O dinheiro da família em um só lugar", alert, h("p", {}, i ? `Entre com a conta Google ${i.email || "que é sua"}.` : setup ? "Primeira entrada: use a conta Google do administrador." : "Só entra quem recebeu convite."),
    h("button", { class: "google", onclick: act(async () => { const v = rand(); sessionStorage.setItem("fnanc.v", v); location.href = `${API}/entrar?` + new URLSearchParams({ d: await sha(v), ...(inv ? { c: inv } : {}) }); }) }, "Entrar com Google"));
}
async function arrive() { // volta do Google
  const t = query().get("t"), v = sessionStorage.getItem("fnanc.v"); sessionStorage.removeItem("fnanc.v"); history.replaceState(null, "", location.pathname + "#/inicio");
  if (!/^[\w-]{43}$/.test(v || "")) return toast("Comece a entrada neste aparelho: toque em Entrar com Google.");
  try { store.set("t", (await api("POST", "auth/session", { t, v })).token); } catch (e) { toast(e.message); }
}

// ---------- Estrutura ----------
const PAGES = { inicio: ["Início", inicio, "home"], lancamentos: ["Extrato", lancamentos, "list"], analise: ["Análise", analise, "chart"], objetivos: ["Objetivos", objetivos, "target"], semana: ["Relatório semanal", semana, "week"], projecao: ["Projeção", projecao, "trend"], investimentos: ["Investimentos", investimentos, "bank"], categorias: ["Categorias e orçamento", categorias, "tag"], contas: ["Contas e família", contas, "people"], mais: ["Mais", mais, "menu"] };
const TABS = ["inicio", "lancamentos", "analise", "objetivos", "mais"];
const head = (t, ...k) => h("div", { class: "head" }, h("h1", {}, t), ...k, eye());
const pickWho = (cls) => { const e = sel("who", [["all", "Família"], ...S.base.members.map((m) => [m.id, m.name.split(" ")[0]])], S.who, (x) => { S.who = x.target.value; render(); }); e.className = cls || "chip"; e.setAttribute("aria-label", "De quem"); return e; };
const whoSel = () => (S.base.members.length > 1 ? pickWho() : null);
const eye = () => h("button", { class: "eye", type: "button", title: S.hide ? "Mostrar valores" : "Esconder valores", "aria-label": S.hide ? "Mostrar valores" : "Esconder valores", "aria-pressed": String(S.hide), onclick: () => { S.hide = !S.hide; store.set("hide", S.hide ? "1" : null); setHidden(S.hide); render(); } }, icon(S.hide ? "eyeoff" : "eye", 20));
const leaveAll = () => { if (confirm("Sair do Fnanc em todos os aparelhos, inclusive neste?")) act(async () => { await api("POST", "auth/logout", { all: true }); await leave(); }, null)(); };
const leave = act(async () => { await api("POST", "auth/logout").catch(() => {}); store.set("t"); S.me = null; S.who = "all"; location.hash = ""; await boot(); });
let seq = 0;
async function render() {
  if (!S.me) return boot();
  const k = location.hash.slice(2).split("?")[0], page = PAGES[k] ? k : "inicio", n = ++seq, tab = TABS.includes(page) ? page : "mais";
  try { const el = await PAGES[page][1](); if (n !== seq) return;
    const link = (id, cur) => h("a", { href: "#/" + id, "aria-current": cur ? "page" : null }, icon(PAGES[id][2]), h("span", {}, PAGES[id][0]));
    app.replaceChildren(h("div", { class: "shell", "data-page": page }, h("nav", { class: "side", "aria-label": "Páginas" }, h("div", { class: "logo" }, h("img", { src: "icon.svg", alt: "", width: 36, height: 36 }), "Fnanc"), Object.keys(PAGES).filter((id) => id !== "mais").map((id) => link(id, id === page)), h("button", { class: "side-out", onclick: leave }, icon("out"), "Sair")),
      h("main", {}, el), h("nav", { class: "tabs", "aria-label": "Atalhos" }, TABS.map((id) => link(id, id === tab)))));
    document.querySelector("meta[name=theme-color]").content = page === "inicio" ? "#0b6b52" : matchMedia("(prefers-color-scheme:dark)").matches ? "#121715" : "#f5f7f6"; document.title = `${PAGES[page][0]} | Fnanc`;
  } catch (e) { if (n === seq && S.me) cover("Não deu para abrir", h("p", {}, e.message), h("button", { class: "google", onclick: render }, "Tentar de novo")); }
}
async function boot() { try { if (location.hash.startsWith("#/entrar?")) await arrive(); const r = await api("GET", "me"); if (!r.me) { store.set("t"); return enter(r.setup, r.ready); } S.me = r.me; S.family = r.family; await load(); await render(); resumeSync(); } catch (e) { cover("Sem conexão", h("p", {}, e.message), h("button", { class: "google", onclick: boot }, "Tentar de novo")); } }
addEventListener("hashchange", () => { scrollTo(0, 0); render(); });

// Folha que sobe na parte de baixo da tela
function sheet(title, ...k) { const d = h("dialog", { class: "sheet", "aria-label": title }, h("div", { class: "sheet-head" }, h("h2", {}, title), h("button", { class: "round", type: "button", "aria-label": "Fechar", onclick: () => d.close() }, icon("x"))), k); d.addEventListener("close", () => d.remove()); d.addEventListener("click", (e) => { if (e.target === d) d.close(); }); document.body.append(d); d.showModal(); return d; }

// Busca de categoria: digita um pedaço do nome ou do grupo, sem acento; setas e Enter escolhem, Enter de novo salva
const bare = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const findCats = (cats, q) => { const w = bare(q).split(/\s+/).filter(Boolean), rank = (c) => { const n = bare(c.name); return n.startsWith(w[0]) ? 0 : n.split(/[^a-z0-9]+/).some((x) => x.startsWith(w[0])) ? 1 : n.includes(w[0]) ? 2 : 3; }; return w.length ? cats.filter((c) => w.every((x) => bare(c.name + " " + c.grp).includes(x))).map((c, i) => [rank(c), i, c]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]) : cats; };
function catPicker(value, onPick) {
  const cats = [...catGroups().values()].flat(), cur = () => S.base.cats.find((c) => c.id === box.value), list = h("div", { class: "opts", role: "listbox", id: "cat-list", "aria-label": "Categorias" }), inp = h("input", { type: "text", autocomplete: "off", role: "combobox", enterKeyHint: "done", placeholder: "Digite para buscar" });
  let rows = [], at = -1; for (const [k, v] of [["aria-label", "Categoria"], ["aria-controls", "cat-list"], ["aria-expanded", "true"], ["aria-autocomplete", "list"], ["autocapitalize", "none"], ["spellcheck", "false"]]) inp.setAttribute(k, v);
  const mark = (i, scroll = true) => { rows[at]?.classList.remove("at"); at = i; const r = rows[at]; if (r) { r.classList.add("at"); inp.setAttribute("aria-activedescendant", r.id); if (scroll) r.scrollIntoView({ block: "nearest" }); } else inp.removeAttribute("aria-activedescendant"); };
  const choose = (id) => { box.value = id; inp.value = cur()?.name || ""; draw(""); onPick(); };
  const draw = (q) => {
    const hit = findCats(cats, q), kids = []; rows = []; let grp = null;
    const opt = (id, name, sub) => { const r = h("div", { class: "opt", role: "option", id: "cat-o" + rows.length, onclick: () => choose(id) }, h("span", {}, name), sub ? h("small", {}, sub) : null); r.setAttribute("aria-selected", String(id === box.value)); rows.push(r); kids.push(r); };
    if (!q && value) opt("", "Sem categoria"); for (const c of hit) { if (!q && c.grp !== grp) kids.push(h("div", { class: "opt-g", role: "presentation" }, (grp = c.grp))); opt(c.id, c.name, q ? c.grp : null); }
    if (!hit.length) kids.push(h("p", { class: "note" }, "Nenhuma categoria com esse nome.")); list.replaceChildren(...kids); list.scrollTop = 0; at = -1;
    if (q) mark(hit.length ? 0 : -1); else { const i = rows.findIndex((r) => r.getAttribute("aria-selected") === "true"); if (i >= 0) mark(i, false); }
  };
  const box = h("div", { class: "picker" }, inp, list); box.value = value || ""; inp.value = cur()?.name || "";
  inp.addEventListener("focus", () => inp.select()); inp.addEventListener("input", () => { box.value = ""; draw(inp.value.trim()); if (!inp.value.trim()) box.value = value || ""; });
  inp.addEventListener("keydown", (e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (rows.length) mark((at + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length); } else if (e.key === "Enter") { e.preventDefault(); rows[at]?.click(); } });
  draw(""); box.start = () => { rows[at]?.scrollIntoView({ block: "center" }); if (matchMedia("(hover: hover)").matches) inp.focus(); }; box.typed = () => inp.value.trim() && inp.value.trim() !== cur()?.name; return box;
}

// ---------- Mais ----------
async function mais() {
  const row = (id, sub) => h("a", { class: "line", href: "#/" + id }, h("span", { class: "dot" }, icon(PAGES[id][2])), h("span", { class: "grow" }, h("strong", {}, PAGES[id][0]), h("small", {}, sub)), icon("next", 20));
  return h("div", {}, head("Mais"), h("div", { class: "card flush" }, h("div", { class: "lines" }, row("semana", "O que evitar e os limites da semana"), row("projecao", "Próximos 12 meses e mudanças previstas"), row("investimentos", "O que está aplicado em cada banco"), row("categorias", "Como os gastos são separados"), row("contas", "Belvo, planilha e quem participa"),
    h("button", { class: "line", onclick: leave }, h("span", { class: "dot" }, icon("out")), h("span", { class: "grow" }, h("strong", {}, "Sair"), h("small", {}, S.base.email || ""))),
    h("button", { class: "line", onclick: leaveAll }, h("span", { class: "dot" }, icon("out")), h("span", { class: "grow" }, h("strong", {}, "Sair de todos os aparelhos"), h("small", {}, "Use se perder o celular"))))));
}

// ---------- Investimentos ----------
async function investimentos() {
  const l = S.base.accounts.filter((a) => a.type === "invest" && a.balance && (S.who === "all" || a.member_id === S.who)), many = S.base.members.length > 1;
  return h("div", {}, head("Investimentos", whoSel()), !l.length ? h("div", { class: "card stack" }, h("p", {}, "Nenhum investimento ainda. Os do banco e da corretora chegam pelo Belvo; previdência e FGTS você adiciona aqui."))
    : [h("p", { class: "big" }, brl(l.reduce((s, a) => s + a.balance, 0))), h("p", { class: "mut" }, "Valor líquido quando o banco informa. Não entra no saldo em contas nem na projeção."),
      l.map((a) => a.manual ? null : h("section", {}, h("h2", {}, a.bank + (many ? `, ${whoName(a.member_id)}` : "")), h("div", { class: "card" }, h("ul", { class: "list pos" }, a.detail ? a.detail.map((x) => h("li", {}, h("div", { class: "grow" }, h("strong", {}, x.name), h("div", { class: "mut" }, [x.due ? "vence em " + dBR(x.due) : null, x.on ? "valor de " + dBR(x.on) : null].filter(Boolean).join(", "))), h("b", {}, brl(x.value)))) : h("li", {}, h("div", { class: "grow" }, h("strong", {}, "Total")), h("b", {}, brl(a.balance)))))))],
    await crises(l), can() || l.some((a) => a.manual) ? [h("h2", {}, "Informados por você"), h("p", { class: "mut" }, "O Belvo não traz previdência nem FGTS. Escreva o saldo e atualize quando quiser: nada aqui muda sozinho."), h("div", { class: "card flush" }, h("div", { class: "lines" }, l.filter((a) => a.manual).map(accountRow),
      can() ? [["Previdência privada", "Saldo no app do banco ou da seguradora"], ["FGTS", "Saldo no app FGTS, da Caixa"], ["Outro bem ou aplicação", "O que não aparece no Belvo"]].map(([t, s], i) => h("button", { class: "line", type: "button", onclick: () => editAsset(null, i < 2 ? t : "") }, h("span", { class: "dot" }, icon("plus")), h("span", { class: "grow" }, h("strong", {}, "Adicionar " + (i === 1 ? t : t.toLowerCase())), h("small", {}, s)))) : null))] : null);
}
// Teste de crise: compara a carteira de hoje com outra mistura nos anos de 2000 a 2024. Mostra fatos, não recomenda compra
const pct = (x, d = 1) => (x * 100).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }).replace("-", "\u2212\u2060") + "%";
async function crises(l) {
  const s = split(l), base = s.cdi + s.pre + s.ipca + s.usd + s.stock, total = base + s.other; if (!total) return null;
  const d = await api("GET", "dashboard?who=" + S.who), past = Object.keys(d.series).filter((m) => m < d.month).sort().slice(-3), spend = past.length ? past.reduce((a, m) => a + d.series[m].spend, 0) / past.length : 0, bank = S.base.accounts.filter((a) => a.type === "bank" && a.balance > 0 && (S.who === "all" || a.member_id === S.who)).reduce((a, x) => a + x.balance, 0), months = spend > 0 ? (bank + s.cdi) / spend : null;
  const now = { usd: base ? s.usd / base : 0, stock: base ? s.stock / base : 0 }, names = { cdi: "CDI ou Selic", pre: "prefixado", ipca: "IPCA", usd: "dólar", stock: "bolsa", other: "outros" }, out = h("div"), t = { usd: Math.round(now.usd * 100), stock: Math.round(now.stock * 100) };
  const paint = () => {
    const a = run(now), b = run({ usd: t.usd / 100, stock: t.stock / 100 }), y = (r, n) => r.years.find((x) => x.y === n).r, cell = (v, f = pct) => h("td", { class: v < 0 ? "bad" : "" }, f(v)), row = (n, f, g) => h("tr", {}, h("th", { scope: "row" }, n), cell(f(a), g), cell(f(b), g)), sec = (n) => h("tr", { class: "sec" }, h("th", { scope: "colgroup", colSpan: 3 }, n)), int = (v) => String(v), yr = (n, w) => row(`${n}, ${w}`, (r) => y(r, n));
    out.replaceChildren(h("p", { class: "note", role: "status" }, `Teste: ${100 - t.usd - t.stock}% no CDI, ${t.usd}% em dólar e ${t.stock}% na bolsa.`), h("div", { class: "scroll" }, h("table", { class: "crisis" }, h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", { scope: "col" }, "Hoje"), h("th", { scope: "col" }, "Teste"))), h("tbody", {}, sec("Crises"), yr(2002, "eleição"), yr(2008, "crise global"), yr(2015, "recessão"), yr(2020, "pandemia"), sec("Quando o medo passou"), yr(2003, "real sobe"), yr(2009, "retomada"), yr(2016, "retomada"), sec("De 2000 a 2024"), row("Média por ano", (r) => r.avg), row("Pior ano", (r) => r.worst.r), row("Anos abaixo da inflação", (r) => r.lost, int)))),
      base ? h("p", {}, `Com o que você tem hoje, um ano como 2008 daria ${brl(base * y(a, 2008), 0)} na carteira atual e ${brl(base * y(b, 2008), 0)} no teste. Um ano como 2009, ${brl(base * y(a, 2009), 0)} e ${brl(base * y(b, 2009), 0)}.`) : null);
  };
  const slide = (k, n, o) => { const v = h("output", {}, t[k] + "%"), e = h("input", { type: "range", min: 0, max: 100, step: 5, value: t[k], oninput: () => { t[k] = Math.min(+e.value, 100 - t[o]); e.value = t[k]; v.textContent = t[k] + "%"; paint(); } }); return h("label", { class: "slide" }, h("span", {}, n, v), e); }; paint();
  return [h("h2", {}, "Teste de crise"), h("div", { class: "card stack" }, h("p", {}, `Hoje: ${Object.entries(s).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v / total < 0.01 ? "menos de 1%" : pct(v / total, 0)} em ${names[k]}`).join(", ")}.${s.usd ? "" : " Nada em dólar."}`),
      months == null ? null : h("p", {}, h("strong", {}, `Reserva: ${months.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${months >= 1.95 ? "meses" : "mês"} de gastos. `), `Saldo em conta mais CDI e Selic, contra a média dos últimos ${past.length} meses.`),
      h("p", { class: "mut" }, "Mude a mistura e veja como ela teria ido em cada ano, em reais. O que sobra fica no CDI."), slide("usd", "Dólar", "stock"), slide("stock", "Bolsa brasileira", "usd"), out,
      h("details", {}, h("summary", {}, "A ideia antifrágil e os limites deste teste"), h("p", {}, "Nassim Taleb chama de antifrágil o que melhora com o choque. Na carteira, ele propõe a “barra”: a maior parte em algo muito seguro e uma pequena parte em apostas que podem render muito, com perda máxima conhecida. Não é o mesmo que ter dólar: o dólar costuma subir quando o Brasil vai mal, mas também cai quando o medo passa."), h("p", {}, "O teste usa médias do ano, volta às mesmas proporções todo janeiro e não desconta imposto, IOF nem taxas. Prefixado e IPCA contam como CDI, e “outros” ficam fora. O passado não garante o futuro, e isto não é recomendação de investimento."), h("p", { class: "note" }, "Dados: Clube dos Poupadores, tabela CDI, Bolsa e Dólar no Brasil, 2000 a 2024.")))];
}
function editAsset(a, name = "") {
  const today = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const d = sheet(a ? a.name : "Adicionar saldo", h("form", { class: "stack", onsubmit: act(async (e) => { const f = fv(e.target); await api(a ? "PUT" : "POST", "assets" + (a ? "/" + a.id : ""), { name: f.name, value: money(f.value), on: f.on, visibility: f.visibility, kind: f.kind }); d.close(); await load(); await render(); }, "Saldo salvo.") },
    field("Nome", { name: "name", maxLength: 60, value: a?.name || name, placeholder: "Ex.: Previdência Bradesco" }), field("Saldo (R$)", { name: "value", inputMode: "decimal", value: a ? plain(a.balance) : "" }), field("Data do saldo", { name: "on", type: "date", max: today, value: today }), h("label", {}, "Acompanha", sel("kind", [["other", "Nenhum destes, ou não sei"], ["cdi", "CDI ou Selic"], ["usd", "Dólar ou exterior"], ["stock", "Bolsa brasileira"]], a?.detail ? kindOf(a.detail[0], a) : "other")), choice("Quem pode ver", "visibility", VIS, a?.visibility || "totals"),
    h("button", { class: "primary wide" }, "Salvar"), a ? h("button", { class: "danger wide plain", type: "button", onclick: act(async () => { if (!confirm(`Apagar “${a.name}”?`)) return; await api("DELETE", "accounts/" + a.id); d.close(); await load(); await render(); }, null) }, "Apagar") : null));
}

// ---------- Início ----------
async function inicio() {
  const d = await api("GET", "dashboard?who=" + S.who), B = S.base, mine = B.accounts.filter((a) => S.who === "all" || a.member_id === S.who), banks = mine.filter((a) => a.type === "bank" && a.balance != null), inv = mine.filter((a) => a.type === "invest" && a.balance), cards = mine.filter((a) => a.type === "credit" && a.balance), sum = (l) => l.reduce((s, a) => s + a.balance, 0);
  const cur = d.series[d.month] || { spend: 0, income: 0 }, bt = S.who === "all" ? B.budgets.reduce((s, b) => s + b.amount, 0) : 0, goal = d.goals.find((g) => g.need > 0), any = Object.keys(d.series).length || B.accounts.length, cash = banks.length ? sum(banks) : S.who === "all" ? B.opening : null, hr = new Date().getHours(), mes = MESES[+d.month.slice(5) - 1];
  const quick = (href, i, t) => h("a", { class: "quick", href }, h("span", {}, icon(i, 22)), t);
  const item = (href, t, v, sub, ...k) => h("a", { class: "item", href }, h("span", { class: "item-top" }, h("span", {}, t), h("b", {}, v)), sub ? h("small", {}, sub) : null, k);
  // Família toda: agrupa por dono, para não confundir duas contas do mesmo banco
  const accs = (l) => { const many = S.who === "all" && B.members.length > 1; if (l.length < 2 && !many) return null; let last; return h("span", { class: "mini" }, (many ? B.members.flatMap((m) => l.filter((a) => a.member_id === m.id)) : l).flatMap((a) => [many && a.member_id !== last ? h("b", { class: "own" }, whoName((last = a.member_id))) : null, h("span", {}, h("span", {}, accName(a)), h("span", {}, brl(Math.abs(a.balance))))])); };
  return h("div", { class: "home" }, h("header", { class: "hero" }, h("h1", {}, `${hr < 5 || hr >= 18 ? "Boa noite" : hr < 12 ? "Bom dia" : "Boa tarde"}, ${S.me.name.split(" ")[0]}`), B.members.length > 1 ? pickWho("chip on") : null, h("a", { class: "avatar", href: "#/contas", "aria-label": "Meu acesso" }, S.me.name[0].toUpperCase())),
    !any ? h("section", { class: "card stack first" }, h("h2", {}, "Vamos trazer seus dados"), h("p", {}, "Comece pela planilha: é com ela que o Fnanc aprende suas categorias. Depois conecte o Belvo."), h("a", { class: "btn primary", href: "#/contas" }, "Começar"))
    : h("div", { class: "home-grid" }, h("section", { class: "card balance" }, h("div", { class: "balance-top" }, h("div", { class: "grow" }, h("h2", {}, "Saldo em contas"), h("p", { class: "big" }, cash == null ? "–" : brl(cash))), eye()), banks.some((a) => a.est) ? h("p", { class: "note" }, "Estimado com os últimos lançamentos") : null, cash == null ? h("p", { class: "mut" }, "Conecte o Belvo para ver o saldo.") : accs(banks.filter((a) => Math.abs(a.balance) >= 100)), h("a", { class: "more", href: "#/lancamentos" }, "Ver extrato", icon("next", 18))),
      h("nav", { class: "quicks", "aria-label": "Mais usados" }, quick("#/semana", "week", "Semana"), quick("#/projecao", "trend", "Projeção"), quick("#/objetivos", "target", "Objetivos"), quick("#/categorias", "tag", "Orçamento"), quick("#/investimentos", "piggy", "Investido"), quick("#/contas", "upload", "Importar"), quick("#/contas", "bank", "Contas"), S.me.role === "owner" ? quick("#/contas?convidar=1", "invite", "Convidar") : quick("#/analise", "chart", "Análise")),
      d.review.n ? h("a", { class: "strip", href: "#/lancamentos?review=1" }, icon("help", 20), h("span", { class: "grow" }, `${d.review.n} ${d.review.n === 1 ? "lançamento" : "lançamentos"} sem categoria`), icon("next", 18)) : null,
      h("section", { class: "card items" }, h("h2", {}, "Resumo de " + mes),
        item("#/analise", "Gastos", brl(cur.spend), bt ? (cur.spend > bt ? `Passou ${brl(cur.spend - bt, 0)} do orçamento de ${brl(bt, 0)}` : `Restam ${brl(bt - cur.spend, 0)} do orçamento de ${brl(bt, 0)}`) : null, bt ? prog(cur.spend / bt, cur.spend > bt) : null),
        item("#/analise", "Receitas", brl(cur.income)),
        cards.length ? item("#/contas", "Cartões de crédito", brl(Math.abs(sum(cards))), (() => { const o = cards.map((a) => a.balance_at).filter(Boolean).sort()[0], old = o && Date.now() - Date.parse(o) > 2 * 864e5; return `Usado até ${old ? new Date(o).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "agora"}, com parcelas futuras`; })(), accs(cards)) : null,
        inv.length ? item("#/investimentos", "Investimentos", brl(sum(inv)), null, accs(inv)) : null),
      h("section", { class: "card items" }, h("h2", {}, "Objetivos"), goal ? item("#/objetivos", goal.name, brl(goal.saved), `de ${brl(goal.target, 0)} até ${mName(goal.due)}. Guarde ${brl(goal.monthly, 0)} por mês.`, prog(goal.saved / goal.target)) : item("#/objetivos", "Criar um objetivo", "", "Veja quanto guardar por mês para chegar lá.")))); 
}
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

const empty = () => h("div", { class: "card stack" }, h("h2", {}, "Ainda não há lançamentos"), h("p", {}, "Traga sua planilha e conecte o Belvo."), h("div", {}, h("a", { class: "btn primary", href: "#/contas" }, "Ir para Contas e família")));
const goalTxt = { pronto: ["good", "Pronto"], cabe: ["good", "Cabe no plano"], apertado: ["warn", "Apertado"], nao_cabe: ["bad", "Não cabe ainda"] };

// ---------- Análise ----------
async function analise() {
  const d = await api("GET", "dashboard?who=" + S.who), ms = Object.keys(d.series).sort(); if (!ms.length) return h("div", {}, head("Análise", whoSel()), empty());
  const get = (m) => d.series[m] || { income: 0, spend: 0, invest: 0, cat: {} }, cur = get(d.month), y = d.month.slice(0, 4), yms = Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, "0")}`), lastM = ms.filter((m) => m <= d.month).at(-1) || d.month, upto = yms.filter((m) => m <= lastM);
  const tot = (l, k) => l.reduce((s, m) => s + get(m)[k], 0), yi = tot(upto, "income"), ys = tot(upto, "spend"), last = upto.map((m) => addM(m, -12)), hasLast = last.some((m) => d.series[m]), bud = S.base.budgets, bt = bud.reduce((s, b) => s + b.amount, 0);
  const cum = (l, k) => { let a = 0; return l.map((m) => (a += get(m)[k])); };
  const first = ms[0], win = Array.from({ length: S.win }, (_, i) => addM(d.month, i - S.win + 1)).filter((m) => m >= first && m <= lastM), before = (m) => m < first || m > lastM;
  const roll = win.map((m) => { const l = Array.from({ length: 12 }, (_, i) => addM(m, -i)); return l.some(before) ? null : tot(l, "spend") / 12; });
  const cats = S.base.cats.filter((c) => c.kind === "expense"), grp = new Map(); for (const c of cats) { const v = upto.reduce((s, m) => s + (get(m).cat[c.id] || 0), 0); if (v) grp.set(c.grp, (grp.get(c.grp) || 0) + v); }
  const un = upto.reduce((s, m) => s + (get(m).cat[""] || 0), 0); if (un) grp.set("Sem categoria", un);
  const old = query().get("v") === "historico", tabs = h("div", { class: "seg", role: "group", "aria-label": "Mostrar" }, [["", "Decidir"], ["?v=historico", "Histórico"]].map(([v, t]) => h("button", { type: "button", "aria-pressed": String(old === !!v), onclick: () => (location.hash = "#/analise" + v) }, t)));
  if (!old) return h("div", {}, head("Análise", whoSel()), tabs, decidir(d, get));
  return h("div", {}, head("Análise", whoSel()), tabs,
    h("div", { class: "kpis" }, kpi("Gastos em " + mName(d.month), brl(cur.spend, 0), bt && S.who === "all" ? `orçamento de ${brl(bt, 0)}` : `receitas de ${brl(cur.income, 0)}`), kpi(`Gastos em ${y}`, brl(ys, 0), `até ${mName(lastM)}`), kpi(`Receitas em ${y}`, brl(yi, 0), `até ${mName(lastM)}`), kpi(`Resultado em ${y}`, brl(yi - ys, 0), yi - ys < 0 ? "gastou mais do que entrou" : "entrou mais do que gastou", yi - ys < 0 ? "bad" : "good")),
    h("div", { class: "stack" }, h("div", { class: "two" },
      chart({ title: `Acumulado de ${y} (YTD)`, labels: yms.map((m) => mName(m, false)), series: [{ name: "Gastos", cls: "c1", type: "line", v: [...cum(upto, "spend"), ...Array(12 - upto.length).fill(null)] }, { name: "Receitas", cls: "c3", type: "line", v: [...cum(upto, "income"), ...Array(12 - upto.length).fill(null)] }, ...(hasLast ? [{ name: `Gastos em ${y - 1}`, cls: "c0", type: "line", dash: true, v: cum(yms.map((m) => addM(m, -12)), "spend") }] : []), ...(bt && S.who === "all" ? [{ name: "Orçamento", cls: "c2", type: "line", dash: true, v: yms.map((_, i) => bt * (i + 1)) }] : [])] }),
      h("div", { class: "card stack" }, h("h3", {}, `Para onde foi em ${y}`), bars([...grp].sort((a, b) => b[1] - a[1]).map(([name, v]) => ({ name, v }))))),
      h("div", { class: "row" }, h("strong", {}, "Janela móvel"), sel("win", [[12, "12 meses"], [24, "24 meses"], [36, "36 meses"]], S.win, (e) => { S.win = +e.target.value; render(); })),
      chart({ title: `Gastos e receitas, últimos ${S.win} meses`, note: win.length < S.win ? `Há ${win.length} ${win.length === 1 ? "mês" : "meses"} de histórico por enquanto. A janela se completa com o tempo.` : null, labels: win.map((m) => mName(m)), series: [{ name: "Gastos", cls: "c1", type: "bar", v: win.map((m) => get(m).spend) }, { name: "Receitas", cls: "c3", type: "bar", v: win.map((m) => get(m).income) }, ...(roll.filter((x) => x != null).length > 1 ? [{ name: "Média móvel de 12 meses (gastos)", cls: "c2", type: "line", v: roll }] : [])] }),
      monthTable(d, get)));
}
const avgOf = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
function decidir(d, get) {
  const fut = d.forecast.months.slice(1, 13), I = d.installments, next = fut.slice(0, 3), must = (m) => m.parts.fixed + m.parts.need + m.parts.inst, inc = avgOf(next.map((m) => m.income)), com = avgOf(next.map(must)), free = inc - com, left = avgOf(next.map((m) => m.income - m.spend)), pay = avgOf(next.map((m) => m.spend));
  if (!d.forecast.basis) return h("p", { class: "none" }, "Os gráficos de decisão começam quando houver pelo menos um mês fechado.");
  const closed = Object.keys(d.series).filter((m) => m < d.month && d.series[m].spend).sort(), lm = closed.at(-1), ref = closed.slice(-7, -1), exp = S.base.cats.filter((c) => c.kind === "expense");
  const diff = exp.map((c) => { const v = get(lm).cat[c.id] || 0, avg = avgOf(ref.map((m) => get(m).cat[c.id] || 0)); return { id: c.id, name: c.name, v, avg, d: v - avg }; }).filter((x) => Math.abs(x.d) >= 3000), up = diff.filter((x) => x.d > 0).sort((a, b) => b.d - a.d).slice(0, 5), down = diff.filter((x) => x.d < 0).sort((a, b) => a.d - b.d).slice(0, 3);
  const days = d.cash > 0 && pay > 0 ? Math.round((d.cash / pay) * 30) : 0, end = Object.keys(I.byMonth).sort().at(-1);
  return h("div", { class: "stack" },
    h("div", { class: "kpis" }, kpi("Livre por mês", brl(free, 0), inc > 0 ? `${Math.round((com / inc) * 100)}% da renda já tem destino` : "sem renda prevista", free < 0 ? "bad" : ""), kpi("Sobra prevista por mês", brl(left, 0), "depois de todos os gastos de costume", left < 0 ? "bad" : "good"), kpi("Parcelas a vencer", brl(I.total, 0), end ? `até ${mName(end)}` : "nenhuma em aberto"), kpi("Reserva em conta", d.cash == null ? "–" : `${days} ${days === 1 ? "dia" : "dias"}`, d.cash == null ? "conecte o Belvo" : "de gastos cobertos pelo saldo", d.cash != null && days < 30 ? "bad" : "")),
    chart({ title: "Para onde vai a renda", note: "Quando as barras passam da linha, falta dinheiro no mês. O que dá para cortar fica em cima.", labels: fut.map((m) => mName(m.month)), series: [{ name: "Fixos", cls: "c1", type: "stack", v: fut.map((m) => m.parts.fixed) }, { name: "Essenciais", cls: "c4", type: "stack", v: fut.map((m) => m.parts.need) }, { name: "Parcelas do cartão", cls: "c2", type: "stack", v: fut.map((m) => m.parts.inst) }, { name: "Dá para cortar", cls: "c0", type: "stack", v: fut.map((m) => m.parts.flex) }, { name: "Renda prevista", cls: "c3", type: "line", v: fut.map((m) => m.income) }] }),
    h("div", { class: "two" }, canBuy(d), h("section", { class: "card stack" }, h("h3", {}, "Parcelas do cartão"), parcelList(I, d.month, 4))),
    h("div", { class: "two" }, h("section", { class: "card stack" }, h("h3", {}, `O que mudou em ${mName(lm)}`), ref.length < 2 ? h("p", { class: "mut" }, "Precisa de três meses fechados para comparar.") : up.length + down.length ? [h("p", { class: "note tight" }, `Comparado à média dos ${ref.length} meses anteriores.`), deltas([...up, ...down], (r) => `#/lancamentos?cat=${r.id}&month=${lm}`)] : h("p", { class: "mut" }, "Nada fugiu do normal.")), cutter(d, get, closed.slice(-6), exp)));
}
// Quanto cai em cada fatura e quando termina
function parcelList(I, month, max = 99) {
  const ms = Object.keys(I.byMonth).sort(); if (!ms.length) return h("p", { class: "mut" }, "Nenhuma compra parcelada em aberto nos cartões conectados.");
  const all = I.list.slice(0, max), hid = I.total - I.list.reduce((s, p) => s + p.rest, 0);
  return [bars(ms.slice(0, 12).map((m) => ({ name: `Fatura de ${mName(m)}`, v: I.byMonth[m] }))), h("ul", { class: "list pos" }, all.map((p) => h("li", {}, h("div", { class: "grow" }, h("strong", {}, p.note || shortDesc(p.name)[0]), h("div", { class: "mut" }, `${p.left === 1 ? "falta 1 parcela" : `faltam ${p.left} parcelas`} de ${brl(p.amount)}, até ${mName(p.end)}`)), h("b", {}, brl(p.rest))))),
    hid > 0 ? h("p", { class: "note tight" }, `Mais ${brl(hid, 0)} em contas que a família vê só como total.`) : null, I.list.length > max ? h("a", { class: "btn wide", href: "#/lancamentos?prev=1" }, `Ver as ${I.list.length} compras`) : null];
}
// Simulador: a compra cabe nos próximos meses?
function canBuy(d) {
  const val = h("input", { name: "v", inputMode: "decimal", autocomplete: "off", placeholder: "Ex.: 1.200,00", value: S.buy?.v || "", oninput: () => calc() }), n = sel("n", [1, 2, 3, 4, 5, 6, 8, 10, 12, 18, 24].map((x) => [x, x === 1 ? "À vista" : `${x} vezes`]), S.buy?.n || 1, () => calc()), out = h("div", { class: "verdict", "aria-live": "polite" });
  function calc() {
    S.buy = { v: val.value, n: +n.value }; let v = 0; try { v = val.value.trim() ? money(val.value) : 0; } catch { v = 0; } if (!(v > 0)) return out.replaceChildren(h("p", { class: "mut" }, "Digite o valor para ver o efeito na sobra dos próximos meses."));
    const k = +n.value, part = v / k, fut = d.forecast.months.slice(1), hit = fut.slice(0, k), rest = hit.map((m) => m.income - m.spend - part), neg = rest.filter((x) => x < 0).length, was = hit.filter((m) => m.income < m.spend).length;
    let c = d.cash == null ? null : d.forecast.months[0].cash, paid = 0, low = c, at = null, red0 = null, red1 = null; if (c != null) for (const [i, m] of fut.slice(0, 12).entries()) { if (i < k) paid += part; const x = m.cash - paid; if (low == null || x < low) { low = x; at = m.month; } if (m.cash < 0 && !red0) red0 = m.month; if (x < 0 && !red1) red1 = m.month; }
    const goal = d.goals.filter((g) => g.need > 0).length, st = red1 || (c == null && neg) ? ["bad", "Não cabe agora"] : neg ? ["warn", "Aperta"] : ["good", "Cabe"];
    const why = red1 ? (red0 && red0 <= red1 ? `Mesmo sem esta compra, a projeção já deixa a conta negativa em ${mName(red0)}. Ela aumenta o buraco.` : `A conta ficaria negativa em ${mName(red1)}.`) : neg ? `Em ${neg} ${neg === 1 ? "mês" : "meses"} o gasto passa da renda${was ? ` (${was === neg ? "já passaria" : `${was} já passaria${was === 1 ? "" : "m"}`} sem ela)` : ""}, e o saldo cobre a diferença.` : "Todos os meses da compra continuam com sobra.";
    out.replaceChildren(h("p", { class: st[0] }, h("strong", {}, st[1])), h("p", {}, why), h("ul", { class: "list pos" }, h("li", {}, h("span", { class: "grow" }, "Peso por mês"), h("b", {}, brl(part))), h("li", {}, h("span", { class: "grow" }, `Menor sobra ${k > 1 ? `nos ${k} meses` : `em ${mName(hit[0].month)}`}`), h("b", { class: Math.min(...rest) < 0 ? "bad" : "" }, brl(Math.min(...rest), 0))), low != null && at ? h("li", {}, h("span", { class: "grow" }, `Menor saldo, em ${mName(at)}`), h("b", { class: low < 0 ? "bad" : "" }, brl(low, 0))) : null), goal ? h("p", { class: "note tight" }, "Não inclui o que você quer guardar para os objetivos.") : "");
  }
  calc(); return h("section", { class: "card stack" }, h("h3", {}, "Posso comprar?"), h("div", { class: "row" }, h("label", {}, "Valor total (R$)", val), h("label", {}, "Pagamento", n)), out);
}
// Onde o corte rende mais
function cutter(d, get, ms, exp) {
  const box = h("div", { class: "stack" }), rows = exp.filter((c) => c.flex === "cortavel").map((c) => ({ name: c.name, avg: avgOf(ms.map((m) => get(m).cat[c.id] || 0)) })).filter((x) => x.avg >= 1000).sort((a, b) => b.avg - a.avg).slice(0, 7), need = Math.max(0, ...d.goals.map((g) => g.short / g.left));
  const draw = () => { const p = S.cut || 20, tot = rows.reduce((s, r) => s + r.avg, 0) * p / 100; box.replaceChildren(h("h3", {}, "Onde cortar rende mais"), h("div", { class: "seg four", role: "group", "aria-label": "Tamanho do corte" }, [10, 20, 30, 50].map((x) => h("button", { type: "button", "aria-pressed": String(x === p), onclick: () => { S.cut = x; draw(); } }, x + "%"))),
    h("p", {}, "Cortar ", h("strong", {}, p + "%"), " destes gastos libera ", h("strong", {}, brl(tot, 0) + " por mês"), `, ou ${brl(tot * 12, 0)} em um ano.`, need > 0 ? ` Isso cobre ${Math.min(100, Math.round((tot / need) * 100))}% do que falta por mês para os objetivos.` : ""), h("p", { class: "note tight" }, `Economia em 12 meses, pela média de ${ms.length} ${ms.length === 1 ? "mês" : "meses"}.`), bars(rows.map((r) => ({ name: r.name, v: r.avg * p / 100 * 12 })))); };
  if (!rows.length) return h("section", { class: "card stack" }, h("h3", {}, "Onde cortar rende mais"), h("p", { class: "mut" }, "Nenhum gasto marcado como “dá para cortar” ainda."));
  draw(); return h("section", { class: "card" }, box);
}
const kpi = (l, v, s, c) => h("div", { class: "kpi" }, h("span", {}, l), h("strong", { class: c || "" }, v), h("small", {}, s));
function monthTable(d, get) {
  const ms = Array.from({ length: 6 }, (_, i) => addM(d.month, i - 5)), rows = S.base.cats.filter((c) => ["income", "expense"].includes(c.kind)).map((c) => [c, ms.map((m) => get(m).cat[c.id] || 0)]).filter(([, v]) => v.some(Boolean));
  const by = new Map(); for (const r of rows) by.set(r[0].grp, [...(by.get(r[0].grp) || []), r]);
  return h("div", { class: "card" }, h("h3", {}, "Categoria por mês"), h("p", { class: "note tight" }, "Toque em uma categoria para ver os lançamentos."), h("div", { class: "scroll" }, h("table", { class: "months" }, h("thead", {}, h("tr", {}, h("th", {}, "Categoria"), ms.map((m) => h("th", {}, mName(m))))), [...by].map(([g, l]) => h("tbody", {}, h("tr", { class: "grp" }, h("th", { scope: "colgroup" }, h("span", {}, icon(GICON[g] || "tag", 18), g)), ms.map((_, i) => { const t = l.reduce((s, [, v]) => s + (v[i] || 0), 0); return h("td", {}, l.length > 1 && t ? brl(t, 0) : ""); })),
    l.map(([c, v]) => h("tr", { class: "go", onclick: (e) => { if (!e.target.closest("a")) location.hash = `#/lancamentos?cat=${c.id}`; } }, h("td", {}, h("a", { href: `#/lancamentos?cat=${c.id}` }, c.name)), v.map((x) => h("td", { class: x ? null : "nil" }, x ? brl(x, 0) : "–")))))))));
}

// ---------- Extrato ----------
const GICON = { Receitas: "money", Casa: "house", "Contas do mês": "bolt", Mercado: "cart", "Comer fora": "food", Transporte: "car", "Saúde": "heart", Esporte: "gym", Igreja: "church", "Educação": "book", Trabalho: "work", Compras: "bag", Lazer: "ticket", Viagens: "plane", "Dívidas e taxas": "fee", Investimentos: "piggy", "Transferências": "swap", Receita: "money", "Alimentação": "food", Moradia: "house", Pessoais: "person", "Serviços Financeiros": "fee" };
// Título curto para a lista: tira "PIX QR CODE DINAMICO - DES:" e deixa só o nome. O texto completo aparece ao tocar.
const nice = (t) => { const l = t.replace(/[^A-Za-zÀ-ú]/g, ""), up = l.length > 3 && l === l.toUpperCase(); return !up ? t : t.toLowerCase().replace(/(^|[\s(\-/&.])([a-zà-ú])/g, (_, a, b) => a + b.toUpperCase()).replace(/ (Da|De|Do|Das|Dos|E|Em|Para|Com)(?= )/g, (x) => x.toLowerCase()).replace(/\b(Ltda|Sa|Me)\b\.?$/, "").trim(); };
function shortDesc(d) {
  let kind = "", m = d.match(/^PIX\s+(QR ?CODE(?: (?:DINAMICO|ESTATICO|DIN|EST))?|ENVIADO|RECEBIDO)\s*[-:]*\s*(?:(?:DES|REM)\s*:)?\s*(.*)$/i), rest = d;
  if (m) { kind = /RECEB/i.test(m[1]) ? "Pix recebido" : /QR/i.test(m[1]) ? "Pix por QR Code" : "Pix enviado"; rest = m[2]; }
  else if ((m = d.match(/^Transfer[êe]ncia (enviada|recebida)( pelo Pix)?\s*[:|-]\s*(.*)$/i))) { kind = (m[2] ? "Pix " : "Transferência ") + (m[2] ? m[1].toLowerCase().replace(/a$/, "o") : m[1].toLowerCase()); rest = m[3].split(" - ")[0]; }
  rest = rest.replace(/^(PG|MP|EC|EBN|PAG|IFD|DL|HTM|ZP|ASA)\s*\*\s*/i, "").replace(/\s*\*\s*/g, " ").replace(/\s+\d{1,2}\/\d{1,2}$/, "").replace(/[\s\-:…]+$/, "").trim();
  return rest.length > 1 ? [nice(rest), kind] : [kind || nice(d), ""];
}
const dayName = (d) => { const t = new Date(d + "T12:00:00"), now = new Date(), y = new Date(now - 864e5), same = (a) => a.toDateString() === t.toDateString(); return same(now) ? "Hoje" : same(y) ? "Ontem" : t.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", ...(t.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) }); };
// Parcelas que ainda vão cair, por fatura
async function previstos(p) {
  const d = await api("GET", "dashboard?who=" + S.who), I = d.installments, by = new Map(); for (const x of I.list) for (let i = 0; i < x.left; i++) { const m = addM(x.start, i); by.set(m, [...(by.get(m) || []), [x, x.k + 1 + i]]); }
  const catOf = (x) => S.base.cats.find((c) => c.id === x.category_id), nav = (v) => { p.delete("prev"); p.delete("review"); if (v === "1") p.set("review", "1"); location.hash = "#/lancamentos?" + p; };
  return h("div", {}, head("Extrato", whoSel()), h("div", { class: "seg", role: "group", "aria-label": "Mostrar", "data-n": 3 }, [["", "Todos"], ["1", "Sem categoria"], ["prev", "Previstos"]].map(([v, t]) => h("button", { type: "button", "aria-pressed": String(v === "prev"), onclick: () => v !== "prev" && nav(v) }, t))),
    h("p", { class: "note gap" }, I.total ? `${brl(I.total)} em parcelas do cartão que ainda vão cair. O mês é o do vencimento da fatura.` : "Nenhuma compra parcelada em aberto nos cartões conectados."),
    [...by].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([m, l]) => h("section", { class: "day" }, h("h2", { class: "split" }, h("span", {}, "Fatura de " + mName(m)), h("b", {}, brl(I.byMonth[m]))), h("div", { class: "card flush" }, h("div", { class: "lines" }, l.sort((a, b) => b[0].amount - a[0].amount).map(([x, k]) => { const c = catOf(x); return h("div", { class: "line soft" }, h("span", { class: "dot" + (c ? "" : " todo") }, icon(c ? GICON[c.grp] || "tag" : "help")), h("span", { class: "grow" }, h("strong", {}, x.note || shortDesc(x.name)[0]), h("small", {}, `Parcela ${k} de ${x.n}, ${c ? c.name.toLowerCase() : "sem categoria"}`)), h("span", { class: "amt" }, brl(x.amount))); }))))),
    I.total ? h("p", { class: "note gap" }, "Compras quitadas antes ou canceladas somem daqui quando a fatura seguinte fecha.") : null);
}
async function lancamentos() {
  const p = query(), go = (k, v) => { v ? p.set(k, v) : p.delete(k); if (k !== "page") p.delete("page"); location.hash = "#/lancamentos?" + p; };
  if (S.who !== "all") p.set("who", S.who); else p.delete("who");
  const prev = p.get("prev") === "1"; if (prev) return previstos(p);
  const d = await api("GET", "tx?" + p), m0 = new Date().toISOString().slice(0, 7), page = +p.get("page") || 0, catOf = (t) => S.base.cats.find((c) => c.id === t.category_id);
  const edit = (t) => {
    const c = catOf(t), save = h("button", { class: "primary wide" }, "Salvar"), pick = catPicker(t.category_id, () => save.focus()), all = h("input", { type: "checkbox", name: "all" }), parts = /\(\d+\/\d+\)$/.test(t.description), note = h("input", { type: "text", name: "note", maxLength: 80, autocomplete: "off", placeholder: "Ex.: iPad", value: t.note || "" });
    const w = sheet(shortDesc(t.description)[0], t.description.toLowerCase() === shortDesc(t.description)[0].toLowerCase() ? null : h("p", { class: "mut full" }, t.description), h("p", { class: "big " + (t.amount > 0 ? "good" : "") }, brl(t.amount)), h("p", { class: "mut" }, `${dayName(t.date).replace(/^./, (x) => x.toUpperCase())}, ${t.account} de ${whoName(t.member_id)}. Conta em ${mName(t.month)}.`),
      can() ? h("form", { class: "stack", onsubmit: act(async (e) => { if (pick.typed()) throw new Error("Escolha uma categoria da lista."); const id = pick.value, text = note.value.trim(), b = {}; if (text !== (t.note || "")) b.note = text; if (id !== (t.category_id || "") || (id && all.checked)) { b.category_id = id; b.all = !!id && all.checked; }
        if (!Object.keys(b).length) return w.close(); const r = await api("PATCH", "tx/" + t.id, b); w.close(); toast(!("category_id" in b) ? (text ? "Anotação salva." : "Anotação apagada.") : !id ? "Categoria removida." : r.changed > 1 ? `Categoria salva em ${r.changed} lançamentos.` : "Salvo."); await render(); }) }, h("label", {}, parts ? "Anotação, vale para todas as parcelas" : "Anotação", note), h("div", {}, h("p", { class: "lbl" }, "Categoria"), pick), h("label", { class: "check" }, all, "Usar em todos os iguais, inclusive os próximos"), save) : [t.note ? h("p", {}, h("strong", {}, t.note)) : null, h("p", {}, c?.name || "Sem categoria")]); if (can()) pick.start();
  };
  const cards = S.base.accounts.filter((a) => a.type === "credit" && (S.who === "all" || a.member_id === S.who) && (a.member_id === S.me.id || a.visibility === "full"));
  const paySel = sel("", [["", "Pagamento"], ["pix", "Pix"], ["card", cards.length > 1 ? "Cartões" : "Cartão"], ...(cards.length > 1 ? cards.map((a) => [a.id, accName(a) + (S.base.members.length > 1 ? ", " + whoName(a.member_id) : "")]) : []), ["other", "Débito e outros"]], p.get("pay") || "", (e) => go("pay", e.target.value)); paySel.setAttribute("aria-label", "Forma de pagamento"); if (!paySel.value) paySel.value = "";
  const days = new Map(); for (const t of d.rows) days.set(t.date, [...(days.get(t.date) || []), t]);
  return h("div", {}, head("Extrato", whoSel()), h("form", { class: "find", role: "search", onsubmit: (e) => { e.preventDefault(); go("q", fv(e.target).q); } }, icon("search", 20), h("input", { name: "q", type: "search", placeholder: "Buscar por loja ou anotação", "aria-label": "Buscar no extrato", value: p.get("q") || "" })),
    h("div", { class: "seg", role: "group", "aria-label": "Mostrar", "data-n": 3 }, [["", "Todos"], ["1", "Sem categoria"], ["prev", "Previstos"]].map(([v, t]) => h("button", { type: "button", "aria-pressed": String((prev ? "prev" : p.get("review") || "") === v), onclick: () => { p.delete("prev"); p.delete("review"); go(v === "prev" ? "prev" : "review", v && "1"); } }, t))),
    h("div", { class: "filters" }, paySel, sel("", [["", "Todos os meses"], ...Array.from({ length: 49 }, (_, i) => addM(m0, 2 - i)).map((m) => [m, mName(m)])], p.get("month") || "", (e) => go("month", e.target.value)), catSelect(p.get("cat"), (x) => go("cat", x.target.value), { empty: "Categorias", label: "Categoria" })),
    d.rows.length ? [...days].map(([day, l]) => h("section", { class: "day" }, h("h2", {}, dayName(day)), h("div", { class: "card flush" }, h("div", { class: "lines" }, l.map((t) => { const c = catOf(t), [name, k0] = shortDesc(t.description), kind = t.acc_type === "credit" ? "Cartão" : k0; return h("button", { class: "line", type: "button", onclick: () => edit(t) }, h("span", { class: "dot" + (c ? "" : " todo") }, icon(c ? GICON[c.grp] || "tag" : "help")), h("span", { class: "grow" }, h("strong", {}, t.note || name), h("small", {}, t.note ? name + ", " : "", c ? (t.note ? c.name.toLowerCase() : c.name) : h("span", { class: "warn" }, "Sem categoria"), kind ? ", " + kind[0].toLowerCase() + kind.slice(1).replace("qR", "QR") : "")), h("span", { class: "amt " + (t.amount > 0 ? "good" : "") }, (t.amount > 0 ? "+ " : "") + brl(Math.abs(t.amount)))); }))))) : h("p", { class: "none" }, "Nada encontrado com esses filtros."),
    h("div", { class: "row pager" }, page ? h("button", { onclick: () => go("page", String(page - 1)) }, "Mais recentes") : null, d.more ? h("button", { onclick: () => go("page", String(page + 1)) }, "Mais antigos") : null), h("p", { class: "note" }, "Contas em “só totais” entram nas somas, mas não aparecem aqui para os outros."));
}

// ---------- Relatório semanal ----------
const tipText = (a) => ({ budget: [`${a.cat}: segure até o fim do mês`, `Já foram ${brl(a.spent, 0)} de um orçamento de ${brl(a.budget, 0)}.`], above: [`${a.cat}: acima do normal`, `${brl(a.week, 0)} na semana, contra uma média de ${brl(a.avg, 0)}.`], repeat: [`${a.shop}: ${a.n} vezes na semana`, `Somou ${brl(a.value, 0)}. Reduzir pela metade libera cerca de ${brl(a.value / 2, 0)} por semana.`], fees: ["Juros e tarifas do banco", `Custaram ${brl(a.value)} nos últimos 30 dias. Cobrir o cheque especial antes de qualquer gasto extra elimina a maior parte.`] })[a.type];
async function semana() {
  const wk = new URLSearchParams(location.hash.split("?")[1] || "").get("s"), d = await api("GET", "reports" + (wk ? "?week=" + wk : "")), r = d.report;
  const make = can() ? h("button", { onclick: act(async () => { const x = await api("POST", "reports", r ? { week: r.week } : {}); if (location.hash === "#/semana?s=" + x.week) await render(); else location.hash = "#/semana?s=" + x.week; }) }, r ? "Recalcular esta semana" : "Gerar o da semana passada") : null;
  if (!r) return h("div", {}, head("Relatório semanal"), h("div", { class: "card" }, h("p", {}, "O Fnanc fecha um relatório toda segunda de manhã, com a semana de segunda a domingo."), make));
  const diff = r.avg != null ? r.total - r.avg : null;
  return h("div", {}, head("Relatório semanal", h("div", { class: "row" }, sel("w", d.weeks.map((w) => [w, "Semana de " + dBR(w)]), r.week, (e) => (location.hash = "#/semana?s=" + e.target.value)), make)),
    h("div", { class: "kpis" }, kpi(`${dBR(r.week)} a ${dBR(r.end)}`, brl(r.total, 0), "gastos da família"), diff == null ? null : kpi("Comparado ao normal", (diff > 0 ? "+" : "") + brl(diff, 0), `média de ${brl(r.avg, 0)} nas ${r.weeks} semanas anteriores`, diff > 0 ? "bad" : "good")),
    h("div", { class: "two" }, h("section", { class: "card" }, h("h3", {}, "O que evitar agora"), r.avoid.length ? h("ul", { class: "list" }, r.avoid.map((a) => { const [t, x] = tipText(a); return h("li", {}, h("div", { class: "grow" }, h("strong", {}, t), h("div", { class: "mut" }, x))); })) : h("p", {}, "Nenhum gasto cortável saiu do padrão nesta semana.")),
      h("section", { class: "card" }, h("h3", {}, "Limites para a próxima semana"), r.limits.length ? [h("p", { class: "note" }, r.needWeekly ? `Faltam cerca de ${brl(r.needWeekly, 0)} por semana para os objetivos caberem no prazo.` + (r.covered < 1 ? ` Cortar metade dos gastos flexíveis cobre ${Math.round(r.covered * 100)}% disso. Vale rever valor ou prazo.` : "") : "Os objetivos cabem no plano. Manter a média já basta."), h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Categoria"), h("th", {}, "Média"), h("th", {}, "Limite"))), h("tbody", {}, r.limits.map((l) => h("tr", {}, h("td", {}, l.cat), h("td", {}, brl(l.avg, 0)), h("td", {}, h("strong", {}, brl(l.limit, 0)))))))] : h("p", {}, "Os limites aparecem quando houver algumas semanas de histórico."))),
    h("h2", {}, "Gastos da semana"), h("div", { class: "card scroll" }, h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Categoria"), h("th", {}, "Semana"), h("th", {}, "Média semanal"))), h("tbody", {}, r.rows.filter((x) => x.week).map((x) => h("tr", {}, h("td", {}, x.name), h("td", {}, brl(x.week)), h("td", {}, x.avg == null ? "–" : brl(x.avg))))))),
    r.goals.length ? [h("h2", {}, "Objetivos"), h("div", { class: "card" }, h("ul", { class: "list" }, r.goals.map((g) => h("li", {}, h("strong", {}, g.name), h("span", {}, `${brl(g.monthly, 0)} por mês até ${mName(g.due)}`), h("span", { class: "tag " + goalTxt[g.status][0] }, goalTxt[g.status][1])))))] : null,
    h("p", { class: "note" }, "Contas marcadas como privadas não entram neste relatório."));
}

// ---------- Objetivos ----------
async function objetivos() {
  const d = await api("GET", "dashboard?who=all"), H = { curto: "Curto prazo (até 1 ano)", medio: "Médio prazo (1 a 5 anos)", longo: "Longo prazo (mais de 5 anos)" };
  const form = (g) => h("form", { class: "stack", onsubmit: act(async (e) => { const f = fv(e.target), b = { name: f.name, target: money(f.target), saved: money(f.saved || "0"), due: f.due }; await api(g ? "PATCH" : "POST", "goals" + (g ? "/" + g.id : ""), b); await load(); await render(); }, "Objetivo salvo.") }, h("div", { class: "row" }, field("Objetivo", { name: "name", value: g?.name || "" }), field("Quanto custa (R$)", { name: "target", inputMode: "decimal", value: g ? plain(g.target) : "" }), field("Já guardado (R$)", { name: "saved", inputMode: "decimal", required: false, value: g ? plain(g.saved) : "" })), monthInput("Prazo", "due", g?.due), h("div", { class: "row" }, h("button", { class: "primary" }, g ? "Salvar" : "Criar objetivo"), g ? h("button", { type: "button", class: "danger", onclick: act(async () => { if (!confirm(`Apagar o objetivo “${g.name}”?`)) return; await api("DELETE", "goals/" + g.id); await load(); await render(); }) }, "Apagar") : null));
  return h("div", {}, head("Objetivos"), h("p", { class: "mut" }, "A sobra prevista vai primeiro para o objetivo com prazo mais próximo. Se ele também estiver na Projeção como evento, apague um dos dois para não contar duas vezes."),
    Object.entries(H).map(([k, t]) => { const l = d.goals.filter((g) => g.horizon === k); return h("section", {}, h("h2", {}, t), l.length ? h("div", { class: "stack" }, l.map((g) => h("div", { class: "card" }, h("div", { class: "chart-head" }, h("h3", {}, g.name), h("span", { class: "tag " + goalTxt[g.status][0] }, goalTxt[g.status][1])), h("p", {}, `${brl(g.saved, 0)} de ${brl(g.target, 0)}, até ${mName(g.due)}. `, g.need ? h("strong", {}, `Guardar ${brl(g.monthly, 0)} por mês.`) : ""), prog(g.saved / g.target), g.gap ? h("p", { class: "note" }, `Pela projeção faltam ${brl(g.gap, 0)} no prazo. `, g.reach ? `No ritmo atual, chega em ${mName(g.reach)}.` : "No ritmo atual não há sobra para ele.") : null, can() ? h("details", {}, h("summary", {}, "Editar"), form(g)) : null))) : h("p", { class: "mut" }, "Nenhum objetivo ainda.")); }),
    can() ? [h("h2", {}, "Novo objetivo"), h("div", { class: "card" }, form())] : null);
}
const prog = (p, over) => { const f = h("i", { class: "fill" + (over ? " over" : "") }); f.style.width = Math.min(100, p * 100) + "%"; return h("div", { class: "track" }, f); };

// ---------- Projeção ----------
async function projecao() {
  const d = await api("GET", "dashboard?who=all"); if (!d.forecast.basis) return h("div", {}, head("Projeção"), h("p", {}, "A projeção começa quando houver pelo menos um mês fechado."), empty());
  const past = Object.keys(d.series).filter((m) => m < d.month).sort().slice(-12), fut = d.forecast.months.slice(0, 13), labels = [...past, ...fut.map((m) => m.month)].map((m) => mName(m)), P = past.length, nul = Array(P).fill(null);
  const modes = { once: "Uma vez", monthly: "Todo mês", set: "Novo valor da categoria" }, fcTot = (n, k) => d.forecast.months.slice(1, n + 1).reduce((s, m) => s + m[k], 0);
  return h("div", {}, head("Projeção"), h("div", { class: "kpis" }, kpi("Gastos previstos, 12 meses", brl(fcTot(12, "spend"), 0), `média de ${brl(fcTot(12, "spend") / 12, 0)} por mês`), kpi("Receitas previstas, 12 meses", brl(fcTot(12, "income"), 0), `média de ${brl(fcTot(12, "income") / 12, 0)} por mês`), kpi("Sobra prevista, 12 meses", brl(fcTot(12, "income") - fcTot(12, "spend"), 0), "antes dos objetivos", fcTot(12, "income") < fcTot(12, "spend") ? "bad" : "good")),
    h("div", { class: "stack" }, chart({ title: "Realizado e previsto", note: `Base: ${d.forecast.basis} meses fechados.` + (d.forecast.basis < 12 ? " Com menos de 12 meses, trate como estimativa inicial." : ""), labels, mark: P, series: [...(fut[0].low != null ? [{ name: "Faixa provável dos gastos", cls: "c1", type: "band", v: [...nul, ...fut.map((m) => m.low)], hi: [...nul, ...fut.map((m) => m.high)] }] : []), { name: "Gastos", cls: "c1", type: "line", v: [...past.map((m) => d.series[m].spend), ...fut.map((m) => m.spend)] }, { name: "Receitas", cls: "c3", type: "line", v: [...past.map((m) => d.series[m].income), ...fut.map((m) => m.income)] }] }),
      d.cash != null ? chart({ title: "Saldo previsto no fim do mês", note: `Parte do saldo de hoje em conta: ${brl(d.cash, 0)}.`, labels: d.forecast.months.map((m) => mName(m.month)), series: [{ name: "Saldo", cls: "c1", type: "line", v: d.forecast.months.map((m) => m.cash) }] }) : null,
      can() && !S.base.accounts.some((a) => a.type === "bank" && a.balance != null) ? h("form", { class: "card row", onsubmit: act(async (e) => { const v = fv(e.target).amount.trim(); await api("PUT", "opening", { amount: v ? money(v) : null }); await load(); await render(); }, "Saldo salvo.") }, h("label", {}, "Saldo de hoje em conta (R$)", h("input", { name: "amount", inputMode: "text", value: S.base.opening != null ? plain(S.base.opening) : "" })), h("button", {}, "Usar este saldo")) : null),
    h("h2", {}, "O que vai mudar"), h("p", { class: "mut" }, "Registre viagens, 13º, bônus ou uma conta que muda de valor. A projeção usa isso no lugar da média."),
    h("div", { class: "card" }, S.base.plans.length ? h("ul", { class: "list" }, S.base.plans.map((p) => h("li", {}, h("div", { class: "grow" }, h("strong", {}, p.name), h("div", { class: "mut" }, `${modes[p.mode]}, ${p.mode === "once" ? "em" : "a partir de"} ${mName(p.start)}${p.until ? " até " + mName(p.until) : ""}`)), h("span", { class: p.direction === "in" ? "good" : "" }, (p.mode === "set" ? "" : p.direction === "in" ? "+" : "−") + brl(p.amount, 0)), can() ? h("button", { class: "danger", onclick: act(async () => { await api("DELETE", "plans/" + p.id); await load(); await render(); }) }, "Apagar") : null))) : h("p", {}, "Nada registrado."),
      can() ? h("details", {}, h("summary", {}, "Adicionar mudança"), h("form", { class: "stack", onsubmit: act(async (e) => { const f = fv(e.target); await api("POST", "plans", { name: f.name, mode: f.mode, direction: f.direction, amount: money(f.amount), category_id: f.mode === "set" ? f.category_id : null, start: f.start, until: f.until || null }); await load(); await render(); }, "Projeção atualizada.") }, h("div", { class: "row" }, field("O que é", { name: "name" }), select("Como entra", "mode", Object.entries(modes)), select("Tipo", "direction", [["out", "Gasto"], ["in", "Receita"]]), field("Valor (R$)", { name: "amount", inputMode: "decimal" })), h("label", {}, "Categoria (só para “novo valor da categoria”)", catSelect("", null, { kinds: ["expense", "income"] })), monthInput("Mês ou início", "start", addM(d.month, 1)), monthInput("Fim (opcional)", "until", "", false), h("div", {}, h("button", { class: "primary" }, "Adicionar")))) : null),
    h("details", {}, h("summary", {}, "Como a projeção é calculada"), h("p", {}, "Gastos fixos usam a mediana dos 3 últimos meses. Os outros usam a média dos últimos 12 meses fechados. Salário usa a mediana de 6 meses. 13º e férias se repetem no mesmo mês do ano anterior. Outras receitas não são previstas sozinhas: registre acima. Parcelas do cartão já fazem parte da média da categoria e só aumentam a previsão nos meses em que passam dela. Transferências entre vocês e pagamento de fatura não contam.")));
}

// ---------- Categorias e orçamento ----------
// Opções como botões, no lugar de listas suspensas
const choice = (label, name, opts, value, on, cls = "") => h("fieldset", { class: "choice " + cls }, h("legend", {}, label), opts.map(([v, t, sub]) => h("label", {}, h("input", { type: "radio", name, value: v, checked: v === value, onchange: on || null }), h("span", {}, h("b", {}, t), sub ? h("small", {}, sub) : null))));
const KINDS = [["expense", "Gasto"], ["income", "Receita"], ["invest", "Dinheiro guardado"], ["transfer", "Transferência", "não conta como gasto"]], FLEX = [["cortavel", "Dá para cortar"], ["essencial", "Essencial"], ["fixo", "Fixo"]];
function editCategory(c, budget) {
  const bud = h("label", {}, "Orçamento por mês (R$)", h("input", { name: "amount", inputMode: "decimal", autocomplete: "off", placeholder: "Sem orçamento", value: budget ? plain(budget) : "" })), flex = choice("Quando apertar", "flex", FLEX, c?.flex || "cortavel");
  const only = (k) => { bud.hidden = flex.hidden = k !== "expense"; }; only(c?.kind || "expense");
  const d = sheet(c ? c.name : "Nova categoria", h("form", { class: "stack", onsubmit: act(async (e) => {
    const f = fv(e.target), raw = (f.amount || "").trim(), amount = f.kind === "expense" && raw ? money(raw) : 0;
    if (c) { await api("PATCH", "categories/" + c.id, { ...c, name: f.name, grp: f.grp, kind: f.kind, flex: f.flex, active: !!f.active }); if (amount !== (budget || 0)) await api("PUT", "budgets", { category_id: c.id, amount }); }
    else { const had = new Set(S.base.cats.map((x) => x.id)); await api("POST", "categories", { grp: f.grp, name: f.name, kind: f.kind, flex: f.flex }); await load(); const neu = S.base.cats.find((x) => !had.has(x.id)); if (amount && neu) await api("PUT", "budgets", { category_id: neu.id, amount }); }
    await load(); d.close(); await render(); }, c ? "Categoria salva." : "Categoria criada.") },
    field("Nome", { name: "name", value: c?.name || "" }),
    h("label", {}, "Grupo", h("input", { name: "grp", required: true, autocomplete: "off", maxLength: 40, list: "grupos", value: c?.grp || "" })), h("datalist", { id: "grupos" }, [...new Set(S.base.cats.map((x) => x.grp))].map((g) => h("option", { value: g }))),
    choice("Tipo", "kind", KINDS, c?.kind || "expense", (e) => only(e.target.value), "duo"), bud, flex,
    c ? h("label", { class: "switch" }, h("span", {}, "Usar esta categoria"), h("input", { type: "checkbox", name: "active", checked: !!c.active })) : null, h("button", { class: "primary wide" }, c ? "Salvar" : "Criar categoria")));
}
async function categorias() {
  const b = new Map(S.base.budgets.map((x) => [x.category_id, x.amount])), g = new Map(); for (const c of S.base.cats) g.set(c.grp, [...(g.get(c.grp) || []), c]);
  const dash = await api("GET", "dashboard?who=all"), now = dash.series[dash.month]?.cat || {}, withB = S.base.cats.filter((c) => b.get(c.id)), name = (l, v) => l.find((x) => x[0] === v)?.[1];
  const spent = (l) => l.reduce((s, c) => s + (["expense", "income"].includes(c.kind) ? now[c.id] || 0 : 0), 0);
  for (const [n, l] of g) g.set(n, l.sort((a, b) => b.active - a.active));
  const row = (c) => h("button", { class: "line" + (c.active ? "" : " off"), type: "button", disabled: !can(), onclick: () => editCategory(c, b.get(c.id)) }, h("span", { class: "grow" }, h("strong", {}, c.name), h("small", {}, !c.active ? "Desativada" : c.kind === "expense" ? name(FLEX, c.flex) : name(KINDS, c.kind))), c.kind === "expense" && b.get(c.id) ? h("span", { class: "amt" }, brl(b.get(c.id), 0), h("small", {}, "por mês")) : null, can() ? icon("next", 20) : null);
  return h("div", {}, head("Categorias e orçamento", can() ? h("button", { class: "primary", onclick: () => editCategory() }, "Nova categoria") : null), withB.length ? h("div", { class: "card stack" }, h("h3", {}, "Orçado e realizado em " + mName(dash.month)), bars(withB.map((c) => ({ name: c.name, v: now[c.id] || 0, ref: b.get(c.id), over: (now[c.id] || 0) > b.get(c.id) })))) : null,
    h("p", { class: "mut gap" }, "Abra um grupo e toque em uma categoria para mudar o nome, o grupo ou o orçamento."),
    h("div", { class: "card flush" }, [...g].map(([n, l]) => h("details", { class: "fold" }, h("summary", {}, h("span", { class: "dot" }, icon(GICON[n] || "tag")), h("span", { class: "grow" }, h("strong", {}, n), h("small", {}, l.filter((c) => c.active).map((c) => c.name).join(", "))), spent(l) ? h("span", { class: "amt" }, brl(spent(l), 0), h("small", {}, "em " + mName(dash.month))) : null, icon("next", 20)), h("div", { class: "lines" }, l.map(row))))));
}

// ---------- Contas e família ----------
// Sincronização de 12 meses: guarda onde parou, tenta de novo se a rede cair e continua sozinha quando o app volta a abrir
let syncing = false, paintSync = () => {};
const idle = async () => { while (syncing) await new Promise((ok) => setTimeout(ok, 300)); }; // o botão espera a leitura automática acabar
async function runSync(days = 365, quiet = false) {
  if (syncing) return; syncing = true; const box = document.getElementById("sync"), show = (t) => { box.textContent = t; box.hidden = !t; paintSync(t); };
  try {
    let st = null; try { st = JSON.parse(store.get("sync")); } catch {} if (!st || st.by !== S.me.id || Date.now() - st.at > 6 * 3600e3) st = { by: S.me.id, to: null, cursor: null, n: 0, days, quiet };
    const paint = async (busy) => { await load(); if (!document.querySelector("dialog[open]") && !(busy && document.activeElement?.matches("input, select, textarea"))) await render(); };
    if (st.cursor) { // retomada do meio: os saldos podem ter mudado desde o começo, então lê de novo antes de continuar
      show("Atualizando os saldos…"); try { await api("POST", "belvo/sync", { accounts: true }); await paint(true); } catch (e) { if (!S.me || e.status === 422 || /venceu|Conecte/.test(e.message)) { if (e.status === 422) { store.set("sync"); await load(); await render(); } throw e; } }
    }
    for (let i = 0, bad = 0; i < 80; i++) {
      store.set("sync", JSON.stringify({ ...st, at: Date.now() })); show(st.quiet ? "Atualizando…" : `Sincronizando… ${st.n} lançamentos até agora`);
      let r; try { r = await api("POST", "belvo/sync", { to: st.to, cursor: st.cursor, days: st.days }); bad = 0; } catch (e) { if (e.status === 422) { store.set("sync"); await load(); await render(); } if (!S.me || e.status === 422 || /venceu|Conecte/.test(e.message) || ++bad > 4) throw e; show("A conexão falhou. Tentando de novo…"); await new Promise((ok) => setTimeout(ok, bad * 2000)); continue; }
      const first = !st.cursor; st = { ...st, to: r.to, cursor: r.next, n: st.n + r.saved };
      if (r.next) { if (first && !location.hash.startsWith("#/contas")) { store.set("sync", JSON.stringify({ ...st, at: Date.now() })); await paint(true).catch(() => {}); } continue; } // os saldos chegam no primeiro passo: mostra já, sem esperar os lançamentos
      store.set("sync"); show(""); if (!st.quiet) toast(`Tudo em dia: ${st.n} lançamentos sincronizados.`); await paint(st.quiet); return;
    }
    throw new Error("A sincronização demorou demais. Abra Contas e família para continuar.");
  } catch (e) { show(""); if (e.status !== 422) paintSync("A sincronização parou antes do fim. Ela continua de onde parou quando você reabrir o portal."); throw e; } finally { syncing = false; }
}
// Pede dados novos a cada banco, um por vez, e depois lê o que chegou
async function askBanks() {
  await idle(); const box = document.getElementById("sync"), show = (t) => { box.textContent = t; box.hidden = !t; paintSync(t); }, res = new Map();
  try { show("Consultando os bancos… pode levar alguns minutos"); for (let k = 0; k < 20; k++) { const r = await api("POST", "belvo/refresh", {}); if (r.name) { res.set(r.name, r.err); show(`${r.name}: ${r.err ? "sem resposta" : "pronto"}. Continuando…`); } if (!r.more) break; } } catch (e) { await load(); await render(); throw e; } finally { show(""); }
  store.set("sync"); await runSync(35); const bad = [...res].filter(([, e]) => e);
  if (!res.size) toast("Os bancos foram consultados há pouco. Li o que estava no Belvo."); else if (bad.length) sheet("Alguns bancos não responderam", bad.map(([n, e]) => h("p", {}, `${n}: ${e}`)), h("p", { class: "mut" }, "Os dados que já estavam no Belvo foram lidos."));
}
const resumeSync = () => {
  if (!S.me || !can()) return; if (store.get("sync")) return void runSync().catch((e) => toast(e.message));
  // Ao abrir, lê sozinho o que chegou no Belvo se a última leitura tem mais de 30 minutos (isso não gasta o limite do banco)
  const c = S.base?.connections[0], min = 30 * 60e3; if (!c?.last_sync || c.status === "expired" || Date.now() - Date.parse(c.last_sync) < min || Date.now() - Number(store.get("auto") || 0) < min) return;
  store.set("auto", String(Date.now())); runSync(35, true).catch(() => {});
};
document.addEventListener("visibilitychange", () => { if (!document.hidden) resumeSync(); });
const ACC = [["bank", "Contas", "bank"], ["credit", "Cartões", "card"], ["invest", "Investimentos", "trend"], ["loan", "Empréstimos e financiamentos", "fee"], ["sheet", "Planilha", "list"]];
const VIS = [["full", "Família vê tudo", "saldo e lançamentos"], ["totals", "Só os totais", "sem o detalhe dos lançamentos"], ["private", "Só eu vejo", "fica fora das contas da família"]];
const shortBank = (b) => (b || "").replace(/^.*\((.+)\)$/, "$1").replace(/ Pessoa Física$/, "");
// "CAIXA VISA GOLD CREDITO final 6603" → "Caixa Visa Gold, final 6603"
const calm = (n) => { const [x, end] = n.split(/ final (?=\S+$)/); return x.replace(/\s+CR[EÉ]DITO$/i, "").toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) + (end ? ", final " + end : ""); };
const accName = (a) => (a.type === "bank" ? (/^Poupança/.test(a.name) ? "Poupança " : "") + (shortBank(a.bank) || a.name) : a.type === "sheet" ? a.name : a.type === "invest" ? shortBank(a.bank) || a.name : calm(a.name.replace(/^(Cartão|Empréstimo) /, "")));
function accountRow(a) {
  const own = a.member_id === S.me.id && can(), v = a.balance == null ? null : Math.abs(a.balance), done = a.type === "loan" && !a.balance;
  return h(own ? "button" : "div", { class: "line", ...(own ? { type: "button", onclick: () => (a.manual ? editAsset(a) : editAccount(a)) } : {}) }, h("span", { class: "dot" }, icon(ACC.find((x) => x[0] === a.type)?.[2] || "bank")), h("span", { class: "grow" }, h("strong", {}, accName(a)), h("small", {}, [a.type === "credit" || a.type === "loan" ? shortBank(a.bank) : null, S.base.members.length > 1 ? whoName(a.member_id) : null, a.est ? "saldo estimado" : null, a.manual && a.detail?.[0]?.on ? "saldo de " + dBR(a.detail[0].on) : null, VIS.find((x) => x[0] === a.visibility)?.[1]].filter(Boolean).map((t, i) => (i && /^(Família vê|Só )/.test(t) ? t[0].toLowerCase() + t.slice(1) : t)).join(", "))),
    v == null ? null : h("span", { class: "amt" }, done ? "Quitado" : (a.type === "bank" && a.balance < 0 ? "−" : "") + brl(v), done ? null : h("small", {}, { bank: "saldo", credit: "usado", invest: a.manual ? "saldo" : "aplicado", loan: "falta pagar" }[a.type] || "")), own ? icon("next", 20) : null);
}
function editAccount(a) {
  const d = sheet(accName(a), h("form", { class: "stack", onsubmit: act(async (e) => { const f = fv(e.target); await api("PATCH", "accounts/" + a.id, { visibility: f.visibility, closing_day: a.type === "credit" ? +f.closing_day || null : a.closing_day }); d.close(); await render(); }, "Conta salva.") },
    choice("Quem pode ver", "visibility", VIS, a.visibility), a.type === "credit" ? h("div", {}, h("label", {}, "Dia do fechamento da fatura", h("input", { name: "closing_day", type: "number", min: 1, max: 31, placeholder: "Automático", value: a.closing_day || "" })), h("p", { class: "note tight" }, "Deixe vazio para o Fnanc descobrir pelas faturas.")) : null,
    h("button", { class: "primary wide" }, "Salvar"), h("button", { class: "danger wide plain", type: "button", onclick: act(async () => { if (!confirm(`Apagar “${accName(a)}” e todos os lançamentos dela?`)) return; await api("DELETE", "accounts/" + a.id); d.close(); await render(); }, null) }, "Apagar conta e lançamentos")));
}
async function contas() {
  const p = query(), want = p.get("convidar"); if (p.has("belvo")) { history.replaceState(null, "", location.pathname + "#/contas"); try { await api("POST", "belvo/finish", { code: p.get("belvo"), state: p.get("estado") }); toast("Belvo conectado. Agora sincronize."); } catch (e) { toast(e.message); } }
  await load(); const B = S.base, conn = B.connections[0], me = B.members.find((x) => x.id === S.me.id), prog2 = h("p", { class: "note", role: "status" }), diag = h("div");
  const sync = act(async () => { await idle(); store.set("sync"); paintSync = (t) => { prog2.textContent = t; }; await runSync(); });
  const pv = h("div"), file = h("input", { type: "file", accept: ".xlsx,.ofx,.pdf", onchange: act(async (e) => { const f = e.target.files[0]; if (!f) return; pv.replaceChildren(h("p", {}, "Lendo o arquivo…")); try { pv.replaceChildren(/\.pdf$/i.test(f.name) ? billPreview(await (await import("./fatura.js")).openBill(await f.arrayBuffer())) : /\.ofx$/i.test(f.name) ? ofxPreview(await f.arrayBuffer()) : sheetPreview(await readBudget(await f.arrayBuffer(), { cats: B.cats, me: S.me, members: B.members }))); } catch (x) { pv.replaceChildren(); throw x; } finally { e.target.value = ""; } }) });
  if (want && S.me.role === "owner") { history.replaceState(null, "", location.pathname + "#/contas"); setTimeout(invite); }
  const groups = ACC.map(([type, title]) => { const l = B.accounts.filter((a) => a.type === type && (type !== "invest" || a.balance)); return l.length ? [h("h2", {}, title), h("div", { class: "card flush" }, h("div", { class: "lines" }, l.map(accountRow)))] : null; }).filter(Boolean);
  return h("div", {}, head("Contas e família"),
    can() ? h("div", { class: "two" }, h("section", { class: "card stack" }, h("h3", {}, "Meu Belvo"), h("p", {}, "Cada pessoa conecta o próprio Belvo. O Fnanc só lê: não faz Pix nem pagamento, e nunca vê a senha do banco."),
        conn ? [h("p", {}, conn.last_error ? h("span", { class: "bad" }, conn.last_error) : conn.last_sync ? `Última atualização: ${new Date(conn.last_sync).toLocaleString("pt-BR")}` : "Conectado. Falta sincronizar."), conn.banks.length ? h("ul", { class: "banks" }, conn.banks.map((b) => h("li", {}, h("span", {}, b.name), h("span", { class: b.ok && !b.err ? "mut" : "bad" }, !b.ok ? "Autorização vencida" : b.at ? "dados de " + new Date(b.at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "sem dados ainda")))) : null,
          h("p", { class: "mut" }, "O Fnanc consulta os bancos toda manhã. Nos dias em que o banco não informa o saldo, ele é calculado com os lançamentos novos."), h("div", { class: "row" }, conn.status === "expired" ? null : h("button", { class: "primary", onclick: act(async () => { paintSync = (t) => { prog2.textContent = t; }; await askBanks(); }) }, "Buscar no banco agora"), conn.status === "expired" ? null : h("button", { onclick: sync }, "Sincronizar 12 meses"), h("button", { onclick: act(connect) }, "Conectar de novo"), h("button", { class: "danger", onclick: act(async () => { if (!confirm("Desconectar o Belvo? Os lançamentos já trazidos continuam no portal.")) return; await api("DELETE", "belvo"); await render(); }) }, "Desconectar")), prog2, h("details", {}, h("summary", {}, "A sincronização falhou?"), h("p", {}, "O diagnóstico mostra só os nomes dos campos que o Belvo devolve, sem valores nem descrições. Copie e mande para o Claude ajustar."), h("button", { onclick: act(async () => { diag.replaceChildren(h("pre", {}, JSON.stringify(await api("POST", "belvo/check"), null, 1))); }) }, "Gerar diagnóstico"), diag)] : h("div", {}, h("button", { class: "primary", onclick: act(connect) }, "Conectar Belvo"))),
      h("section", { class: "card stack" }, h("h3", {}, "Trazer um arquivo"), h("p", {}, "Fatura fechada do cartão Bradesco (.pdf), planilha de orçamento (.xlsx, abas Jan a Dez) ou extrato do banco (.ofx)."), h("label", {}, "Arquivo", file), me.sheet_until ? h("p", { class: "note" }, `Sua planilha vale até ${mName(me.sheet_until)}. Depois disso valem os dados do banco.`) : null, pv)) : null,
    groups.length ? groups : [h("h2", {}, "Contas"), h("p", { class: "mut" }, "Nenhuma conta ainda.")],
    h("h2", {}, "Família"), h("div", { class: "card flush" }, h("div", { class: "lines" },
      B.members.map((x) => h("div", { class: "line" }, h("span", { class: "dot name" }, x.name[0].toUpperCase()), h("span", { class: "grow" }, h("strong", {}, x.name), h("small", {}, { owner: "Administra", member: "Participa", viewer: "Só consulta" }[x.role])), S.me.role === "owner" && x.id !== S.me.id ? h("button", { class: "danger small", onclick: act(async () => { if (!confirm(`Remover ${x.name}? As contas e os lançamentos dessa pessoa serão apagados.`)) return; await api("DELETE", "members/" + x.id); await render(); }) }, "Remover") : null)),
      B.invites.map((i) => h("div", { class: "line" }, h("span", { class: "dot" }, icon("invite")), h("span", { class: "grow" }, h("strong", {}, i.name), h("small", {}, i.email ? `Convite para ${i.email}` : "Convite aguardando")), h("button", { class: "small", onclick: act(async () => { await api("DELETE", "invites/" + i.id); await render(); }, "Convite cancelado.") }, "Cancelar"))),
      S.me.role === "owner" ? h("button", { class: "line add", type: "button", onclick: invite }, h("span", { class: "dot" }, icon("invite")), h("strong", {}, "Convidar alguém")) : null)),
    h("h2", {}, "Meu acesso"), h("form", { class: "card stack", onsubmit: act(async (e) => { const f = fv(e.target); await api("PUT", "profile", { name: f.name, family: f.family }); await boot(); }, "Dados salvos.") }, h("p", {}, `Você entra com o Google: ${B.email || ""}`), can() ? h("div", { class: "row" }, field("Seu nome completo, como no banco", { name: "name", value: S.me.name }), S.me.role === "owner" ? field("Nome da família", { name: "family", value: S.family }) : null, h("button", {}, "Salvar")) : null, h("p", { class: "note" }, "O Fnanc usa o nome completo para reconhecer transferências entre vocês."), h("div", {}, h("button", { type: "button", onclick: act(download) }, "Baixar meus lançamentos (.csv)"))));
}
const acSel = (t, e) => { e.setAttribute("aria-label", t); return e; };
async function download() { const r = await fetch(API + "/api/export", { headers: { Authorization: "Bearer " + store.get("t") }, credentials: "omit" }); if (!r.ok) throw new Error("Não foi possível baixar."); const a = h("a", { href: URL.createObjectURL(await r.blob()), download: "meus-lancamentos.csv" }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
async function connect() { location.href = (await api("POST", "belvo/start")).url; }
function invite() {
  const d = sheet("Convidar alguém", h("form", { class: "stack", onsubmit: act(async (e) => {
    const f = fv(e.target), { link } = await api("POST", "invites", f), first = f.name.trim().split(" ")[0];
    const msg = `Oi, ${first}! Criei um portal para a gente acompanhar as contas da família: o Fnanc.\n\nPara entrar, abra este link e use a sua conta Google (${f.email}):\n${link}\n\nO link vale 7 dias e funciona uma vez.`, q = (o) => new URLSearchParams(o).toString().replace(/\+/g, "%20");
    e.target.replaceWith(h("div", { class: "stack" }, h("p", {}, `Convite pronto para ${first}. Só entra com ${f.email}, vale 7 dias e funciona uma vez.`),
      h("a", { class: "btn primary wide", target: "_blank", rel: "noopener", href: "https://mail.google.com/mail/?" + q({ view: "cm", fs: "1", to: f.email, su: "Convite para o Fnanc", body: msg }) }, icon("mail", 20), "Enviar pelo Gmail"),
      h("a", { class: "btn wide", target: "_blank", rel: "noopener", href: "https://wa.me/?" + q({ text: msg }) }, "Enviar pelo WhatsApp"),
      h("button", { class: "wide plain", type: "button", "data-link": link, onclick: act(async () => { await navigator.clipboard.writeText(link); }, "Link copiado.") }, "Copiar link"))); d.addEventListener("close", () => render()); }) },
    field("Nome completo, como no banco", { name: "name" }), field("E-mail da conta Google", { name: "email", type: "email", inputMode: "email" }), choice("Acesso", "role", [["member", "Participa", "conecta contas e edita"], ["viewer", "Só consulta", "vê, mas não muda nada"]], "member"), h("button", { class: "primary wide" }, "Criar convite")));
}
async function send(source, rows, extra, onStep) { const batch = crypto.randomUUID(); let review = 0; const n = Math.max(1, Math.ceil(rows.length / 250)); for (let i = 0; i < n; i++) { onStep(`Enviando ${i + 1} de ${n}…`); review += (await api("POST", "import", { source, batch, rows: rows.slice(i * 250, (i + 1) * 250), last: i === n - 1, ...extra })).review; } return review; }
function sheetPreview({ months, notes }) {
  if (!months.length) throw new Error("Não encontrei lançamentos nas abas da planilha.");
  const now = new Date().toISOString().slice(0, 7), ok = months.filter((m) => m.month < now && m.income > 0), def = (ok.at(-1) || months.at(-1)).month, st = h("p", { class: "note", role: "status" }), pick = sel("until", months.map((m) => [m.month, mName(m.month)]), def);
  const N = [notes.fixedSalary && `Em ${notes.fixedSalary} meses o salário incluía o saldo do mês anterior. O Fnanc separou os dois.`, notes.bill && `Esta planilha não detalha o cartão, então ${notes.bill} faturas entram como “Fatura sem detalhamento”.`, notes.help && `${notes.help} ajudas entre familiares não contam como gasto da família.`, notes.odd.length && `${notes.odd.length} receitas estão marcadas como débito e reduzem a receita. Confira depois: ${notes.odd.slice(0, 3).join("; ")}.`, notes.noDate && `${notes.noDate} linhas sem data válida ficam no dia 1º do mês.`].filter(Boolean);
  return h("div", { class: "stack" }, h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, ["Mês", "Linhas", "Receitas", "Gastos"].map((t) => h("th", {}, t)))), h("tbody", {}, months.map((m) => h("tr", {}, h("td", {}, mName(m.month)), h("td", {}, m.rows.length), h("td", {}, brl(m.income, 0)), h("td", {}, brl(m.spend, 0))))))), N.length ? h("ul", { class: "note" }, N.map((x) => h("li", {}, x))) : null,
    h("label", {}, "Usar a planilha até", pick), h("p", { class: "note" }, "Escolha o último mês completo. Dali em diante valem os dados do banco, e lançamentos do banco até esse mês são apagados para não somar em dobro."),
    h("button", { class: "primary", onclick: act(async () => { const use = months.filter((m) => m.month <= pick.value), review = await send("planilha", use.flatMap((m) => m.rows), { months: use.map((m) => m.month) }, (t) => (st.textContent = t)); toast(review ? `Planilha importada. ${review} lançamentos ficaram sem categoria.` : "Planilha importada."); await render(); }) }, "Importar"), st);
}
function billPreview(b) {
  const month = b.due.slice(0, 7), mine = S.base.accounts.filter((a) => a.type === "credit" && a.member_id === S.me.id), l = mine.filter((a) => /bradesco/i.test(a.bank || "")).sort((x, y) => Math.abs(y.balance || 0) - Math.abs(x.balance || 0)), one = l.length === 1; if (!l.length) throw new Error("Conecte o Belvo e sincronize antes: a fatura entra no cartão Bradesco que veio do banco.");
  return h("form", { class: "stack", onsubmit: act(async (e) => { const r = await api("POST", "bills", { account: one ? l[0].id : fv(e.target).account, month, rows: b.rows }); await load(); await render(); const s = sheet("Fatura importada", h("p", {}, r.added ? `${r.added === 1 ? "Entrou 1 lançamento que faltava" : `Entraram ${r.added} lançamentos que faltavam`}, somando ${brl(-r.sum)}.` : "Não faltava nenhum lançamento."), h("p", { class: "mut" }, `${r.known} já tinham vindo do banco e não foram repetidos. Quando o banco mandar os outros, o Fnanc troca um pelo outro.`), h("a", { class: "btn primary wide", href: "#/lancamentos?month=" + month, onclick: () => s.close() }, "Ver no extrato")); }) },
    h("p", {}, h("strong", {}, `Fatura de ${mName(month)}: ${brl(b.total)}`)), h("p", { class: "note" }, `Vence em ${dBR(b.due)}, com ${b.rows.length} lançamentos. A soma confere com o total impresso.`), one ? null : h("label", {}, "Cartão", sel("account", l.map((a) => [a.id, accName(a)]), l[0].id)), h("button", { class: "primary" }, "Importar fatura"), h("p", { class: "note" }, "O PDF é lido no seu aparelho e não é enviado. Só os lançamentos vão para o portal."));
}
function ofxPreview(buf) {
  let t = new TextDecoder("utf-8").decode(buf); if (t.includes("\ufffd")) t = new TextDecoder("windows-1252").decode(buf);
  const o = readOfx(t), st = h("p", { class: "note", role: "status" });
  return h("div", { class: "stack" }, h("p", {}, `${o.account.name}: ${o.rows.length} lançamentos.`), h("p", { class: "note" }, "Se esta conta já está conectada pelo Belvo, não importe: os lançamentos ficariam em dobro."), h("button", { class: "primary", onclick: act(async () => { const r = await send("ofx", o.rows, { account: o.account }, (x) => (st.textContent = x)); toast(`Extrato importado. ${r} sem categoria.`); await render(); }) }, "Importar"), st);
}
boot();
