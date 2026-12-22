// 화면 도우미: 글자 보호, 입력 칸, 알림, 창
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const get = (o, p) => p.split(".").reduce((a, k) => a?.[k], o);
export function set(o, p, v) { const k = p.split("."), l = k.pop(); let a = o; for (const x of k) a = a[x] ??= {}; a[l] = v; }
export const when = t => { if (!t) return ""; const d = new Date(t), p = n => String(n).padStart(2, "0"); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${p(d.getHours())}:${p(d.getMinutes())}`; };

export const input = (b, v, o = {}) => `<input ${o.id ? `id="${o.id}"` : ""} data-b="${b}" type="${o.type || "text"}" value="${esc(v)}" placeholder="${esc(o.ph || "")}" aria-label="${esc(o.label || o.ph || "입력")}" ${o.min != null ? `min="${o.min}"` : ""} ${o.max != null ? `max="${o.max}"` : ""} ${o.re ? "data-re" : ""} class="${o.cls || ""}">`;
export const area = (b, v, o = {}) => `<textarea data-b="${b}" rows="${o.rows || 2}" placeholder="${esc(o.ph || "")}" aria-label="${esc(o.label || o.ph || "입력")}" class="${o.cls || ""}">${esc(v)}</textarea>`;
export const select = (b, v, opts, o = {}) => `<select data-b="${b}" ${o.re === false ? "" : "data-re"} aria-label="${esc(o.label || "고르기")}">${opts.map(x => { const [k, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(k)}" ${String(k) === String(v ?? "") ? "selected" : ""}>${esc(t)}</option>`; }).join("")}</select>`;
export const check = (b, v, t, o = {}) => `<label class="chk"><input type="checkbox" data-b="${b}" ${v ? "checked" : ""} ${o.re ? "data-re" : ""}><span>${t}</span></label>`;
export const btn = (act, t, arg = "", cls = "", more = "") => `<button type="button" class="btn ${cls}" data-act="${act}" data-arg="${esc(arg)}" ${more}>${t}</button>`;
export const chip = (act, t, on, arg = "", more = "") => `<button type="button" class="chip ${on ? "on" : ""}" aria-pressed="${!!on}" data-act="${act}" data-arg="${esc(arg)}" ${more}>${t}</button>`;
export const field = (l, h, inner) => `<div class="field"><div class="lab">${l}${h ? `<small>${h}</small>` : ""}</div>${inner}</div>`;
export const kbadge = k => (k ? `<span class="k k${k}">K-DOT ${k}</span>` : `<span class="k k0">수준 미정</span>`);
export const note = (t, cls = "") => `<p class="note ${cls}">${t}</p>`;

export function toast(t, bad) { const e = $("#toast"); e.textContent = t; e.className = "show" + (bad ? " bad" : ""); clearTimeout(e._t); e._t = setTimeout(() => (e.className = ""), bad ? 5000 : 2600); }
export function modal(title, body, foot = "") {
  const d = $("#modal"); d.innerHTML = `<div class="mhead"><h2>${title}</h2><button type="button" class="x" data-act="closeModal" aria-label="닫기">닫기</button></div><div class="mbody">${body}</div>${foot ? `<div class="mfoot">${foot}</div>` : ""}`;
  if (!d.open) d.showModal();
}
export const closeModal = () => { const d = $("#modal"); if (d.open) d.close(); };
export function ask(title, text, yes = "네", danger) {
  return new Promise(r => { modal(title, `<p>${text}</p>`, `<button type="button" class="btn" id="mno">아니요</button><button type="button" class="btn ${danger ? "danger" : "main"}" id="myes">${yes}</button>`);
    const d = $("#modal"); let v = false; $("#mno").onclick = () => d.close(); $("#myes").onclick = () => { v = true; d.close(); }; d.addEventListener("close", () => r(v), { once: true }); });
}
export function grow(root = document) { $$("textarea", root).forEach(t => { t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight + 4, 460) + "px"; }); }
export function download(name, blob) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
export function parseTable(text) {
  text = text.replace(/^\uFEFF/, ""); const sep = text.split("\n")[0].includes("\t") ? "\t" : ","; const rows = []; let row = [], c = "", q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"' && c === "") q = true; else if (ch === sep) { row.push(c); c = ""; }
    else if (ch === "\n") { row.push(c.replace(/\r$/, "")); rows.push(row); row = []; c = ""; } else c += ch; }
  if (c || row.length) { row.push(c.replace(/\r$/, "")); rows.push(row); }
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean));
}
export async function readText(file) { const b = await file.arrayBuffer(); try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("euc-kr").decode(b); } }
