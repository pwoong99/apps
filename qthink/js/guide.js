// 지도서 요약(md)을 단원별 자료로 나누고, 단계마다 필요한 부분만 골라 줍니다.
// 지도서 내용은 저작물이라 이 저장소에 두지 않고, 관리자가 파일을 넣으면 로그인한 선생님만 읽는 DB에 저장됩니다.
import { esc } from "./ui.js";

export const SEC = { goal: "단원 목표", level: "평가 기준", item: "평가 문항과 채점 기준", mis: "오개념과 지도상 유의점", link: "선수·후속 학습", act: "활동과 수행평가", help: "보충·심화 지도" };
const ORDER = [null, "goal", "level", "item", "mis", "link", "act", "help"];
const CODE = /\[[246][가-힣]\d\d-\d\d\]/g;
export const codesIn = t => [...new Set(String(t || "").match(CODE) || [])];
export const unitName = u => (u.no ? u.no + ". " : "") + u.title;
export const unitKey = u => [u.grade, u.subject, u.semester, u.publisher || "", u.title].join("|");
export const unitSort = (a, b) => (+a.semester || 9) - (+b.semester || 9) || String(a.publisher || "").localeCompare(String(b.publisher || ""), "ko") || (a.ord ?? (parseInt(a.no) || 99)) - (b.ord ?? (parseInt(b.no) || 99)) || a.title.localeCompare(b.title, "ko");

const cells = l => l.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim());
const isRow = l => /^\s*\|/.test(l), isLine = l => /^\s*\|[\s:|-]+\|\s*$/.test(l);
const firstTable = t => { const L = t.split("\n"), i = L.findIndex(isRow); if (i < 0) return null; const r = []; for (let k = i; k < L.length && isRow(L[k]); k++) if (!isLine(L[k])) r.push(cells(L[k])); return { head: r[0], rows: r.slice(1) }; };
const lessonText = t => { // 차시 표 → '2차시: 주제' 줄
  const T = firstTable(t); if (!T || T.head[0] !== "차시") return ""; const at = n => T.head.indexOf(n), name = Math.max(at("주제"), at("차시명")), extra = Math.max(at("학습 주제"), at("차시 학습 목표")), part = at("단계·소단원"); let last = "";
  return T.rows.map(r => { if (part >= 0 && r[part]) last = r[part]; const a = part >= 0 ? last : r[name]; return `${/^\d/.test(r[0]) ? r[0] + "차시" : r[0]}: ${[a, extra >= 0 ? r[extra] : ""].filter(Boolean).join(" – ")}`; }).join("\n");
};

export function parseGuide(text) {
  const units = [], bad = []; let H = null, U = null, key = "", raw = {};
  const end = () => {
    if (!U) return; const top = raw.top || "", clean = t => t.replace(/^\s*---\s*$/gm, "").replace(/^- 출처:.*$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
    const goal = raw.goal || "", intro = goal.match(/^- (?:\*\*)?(?:단원 도입 질문|탐구 질문|도입 질문)[^:]*:(?:\*\*)?\s*(.+)$/m);
    U.lessons = +(top.match(/(\d+)차시/)?.[1] || firstTable(top)?.rows.length || 0) || "";
    U.codes = codesIn(top).join(", "); U.intro = intro ? intro[1].trim() : ""; U.outline = lessonText(top);
    U.sec = Object.fromEntries(Object.keys(SEC).map(k => [k, clean(raw[k] || "")]).filter(x => x[1]));
    const no = U.project ? ["차시 구성"].filter(() => !U.outline) : [!U.codes && "성취기준", !U.outline && "차시 구성", ...Object.keys(SEC).filter(k => !U.sec[k]).map(k => SEC[k])].filter(Boolean);
    if (no.length) bad.push(`${U.grade}-${U.semester} ${U.subject} ‘${U.title}’에서 ${no.join(", ")} 부분을 찾지 못했어요`);
    units.push(U); U = null; raw = {};
  };
  for (const l of text.replace(/^\uFEFF/, "").replace(/\r/g, "").split("\n")) {
    let m;
    if ((m = l.match(/^# (.+)/))) { end(); const h = m[1].match(/^(\S+(?: 생활)?)\s+([1-6])-([12])\s.*?(?:\((.+)\))?\s*$/); H = h ? { subject: h[1], grade: +h[2], semester: +h[3], publisher: h[4] || "" } : null; if (!h) bad.push(`첫 제목에서 교과와 학년-학기를 찾지 못했어요: ${m[1]}`); continue; }
    if ((m = l.match(/^## (.+)/))) {
      end(); key = ""; if (!H) continue; const t = m[1].trim(); let q;
      if ((q = t.match(/^학기 프로젝트:\s*(.+)/))) { U = { ...H, no: "학기 프로젝트", title: q[1], project: true }; key = "top"; }
      else if ((q = t.match(/^(\d+단원|\d+|\S+ 단원)\.\s*(.+)/))) U = { ...H, no: q[1].replace(/^(\d+)단원$/, "$1"), title: q[2], project: false };
      if (U) U.ord = units.length; continue;
    }
    if (!U) continue;
    if ((m = l.match(/^### (?:([①-⑧])|([1-8])\.)/))) { const n = m[1] ? "①②③④⑤⑥⑦⑧".indexOf(m[1]) : +m[2] - 1; key = ORDER[n] || "top"; continue; }
    if (key) raw[key] = (raw[key] || "") + l + "\n";
  }
  end(); if (!units.length && !bad.length) bad.push("단원을 찾지 못했어요");
  return { units, bad };
}

/* 고른 성취기준과 관계없는 덩어리·표 줄은 뺍니다 */
export function pick(text, codes) {
  if (!codes?.length) return text; const other = t => { const c = codesIn(t); return c.length > 0 && !c.some(x => codes.includes(x)); };
  const parts = text.split(/\n(?=#### |\*\*[^*\n]+\*\*(?:\s*\(|\s*$))/m);
  return parts.filter(p => !(/^(####|\*\*)/.test(p) && other(p.split("\n")[0]))).map(p => p.split("\n").filter(l => !(isRow(l) && other(l))).join("\n")).join("\n").trim();
}
// 단계별로 볼 부분과 AI 기능별로 보낼 부분
export const STEP_SEC = { 1: ["goal", "link"], 2: ["goal", "level"], 3: ["goal"], 4: ["level", "act"], 5: ["item", "act"], 6: ["item", "level", "act"], 7: ["link", "act", "mis"], 8: ["mis"], 9: ["mis", "help"], 10: [] };
const AI_SEC = { "AI-1": ["goal", "level"], "AI-3": ["goal", "act"], "AI-4": ["item", "level", "act"], "AI-5": ["level", "item", "act"], "AI-7": ["mis", "act", "link"], "AI-8": ["mis", "help"] };
export function forAI(id, units, codes, max = 9000) {
  const want = AI_SEC[id]; if (!want || !units.length) return "";
  const each = Math.floor(max / units.length), out = units.map(u => { let left = each; const mine = codes.filter(c => (u.codes || "").includes(c)); // 부분마다 고르게 나눠, 앞부분이 길어도 뒤가 통째로 빠지지 않게 합니다
    const S = want.map(k => [k, pick(u.sec?.[k] || "", mine)]).filter(x => x[1]); return S.map(([k, t], i) => { const room = Math.floor(left / (S.length - i)), cut = t.length > room ? t.slice(0, t.lastIndexOf("\n", room) > 0 ? t.lastIndexOf("\n", room) : room) + "\n(뒤 줄임)" : t; left -= cut.length; return `[${unitName(u)} – ${SEC[k]}]\n${cut}`; }).join("\n\n"); }).filter(Boolean);
  return out.join("\n\n");
}

/* 표와 목록만 있는 간단한 md를 화면에 보여 줍니다 */
export function show(md) {
  const inl = t => esc(t).replace(/&lt;br&gt;/g, "<br>").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(CODE, m => `<span class="nb">${m}</span>`), L = md.split("\n"); let h = "", i = 0;
  while (i < L.length) {
    const l = L[i];
    if (isRow(l)) { const r = []; while (i < L.length && isRow(L[i])) { if (!isLine(L[i])) r.push(cells(L[i])); i++; } h += `<div class="scroll"><table><tr>${r[0].map(c => `<th>${inl(c)}</th>`).join("")}</tr>${r.slice(1).map(x => `<tr>${x.map(c => `<td>${inl(c)}</td>`).join("")}</tr>`).join("")}</table></div>`; continue; }
    if (/^\s*- /.test(l)) { let o = "", deep = false; while (i < L.length && /^\s*- /.test(L[i])) { const d = /^\s+- /.test(L[i]); if (d !== deep) o += d ? "<ul>" : "</ul>"; deep = d; o += `<li>${inl(L[i].replace(/^\s*- /, ""))}</li>`; i++; } h += `<ul>${o}${deep ? "</ul>" : ""}</ul>`; continue; }
    if (/^#{3,4} /.test(l)) h += `<h4>${inl(l.replace(/^#+ /, ""))}</h4>`; else if (l.trim()) h += `<p>${inl(l)}</p>`;
    i++;
  }
  return h;
}
