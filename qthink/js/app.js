// 앱 본체: 로그인, 설계안 목록, 편집 화면, 자동 저장, AI 연결
import { VERSION, MAKER, ROLES, STATUS, SUBJECTS, bandOf } from "./config.js";
import { openStore, errText, ConflictError, seedInto } from "./store.js";
import * as L from "./logic.js";
import { pages, stdList, vagueView } from "./steps.js";
import { SEC, STEP_SEC, unitKey, unitName, unitSort, codesIn, pick, forAI, show } from "./guide.js";
import { buildPrompt, askAI, parseAnswer } from "./ai.js";
import { $, $$, esc, get, set, when, btn, chip, note, field, toast, modal, closeModal, ask, grow } from "./ui.js";
import { adminView, adminActs, adminInputs } from "./admin.js";

const DEMO = new URLSearchParams(location.search).has("demo");
export const X = { S: null, P: null, ref: {}, me: null, ro: false, view: "load", ui: {} };
const freshUI = () => ({ step: 1, busy: {}, err: {}, cand: {}, filled: {}, grades: [], comments: [], q: "", side: "help" });
let timer = 0, saving = null, dirty = false, changed = new Set(), rev = 0, loadMsg = "";
const setting = () => X.ref.settings?.[0] || {};

/* ---------------- 시작 ---------------- */
(async function start() {
  try {
    X.S = await openStore(DEMO);
    X.S.watchUser(async (me, msg) => {
      X.me = me; loadMsg = msg || "";
      if (!me) { X.view = "login"; return render(); }
      if (me.role === "pending") { X.view = "pending"; return render(); }
      await loadRef();
      if (DEMO && (!X.ref.kdotVerbs || !X.ref.subjectAssess)) { await seedInto(X.S, await seed(), await stdData()); await loadRef(); }
      if (DEMO && !(await X.S.listPlans()).length) await makeSample();
      route();
    });
  } catch (e) { console.error(e); X.view = "login"; loadMsg = "앱을 불러오지 못했어요. 인터넷 연결을 확인하고 새로 고침해 주세요."; render(); }
})();
export const seed = async () => (await fetch("data/seed.json")).json();
export const stdData = async () => (await fetch("data/standards.json")).json();
export async function loadRef() { X.ref = await X.S.getRef(); }
async function makeSample() {
  const s = await (await fetch("data/sample.json")).json(), d = s.data;
  for (const e of d.s2.elements) { const x = d.s6.items[e.id]; if (x?.confirmed) x.confirmed = L.rubricHash(x); }
  return X.S.createPlan({ title: s.title, grade: s.grade, subjects: d.s1.subjects, semester: d.s1.semester, status: "draft", data: d });
}
addEventListener("hashchange", () => route());
addEventListener("beforeunload", e => { if (dirty) { flush(); e.preventDefault(); } });
document.addEventListener("visibilitychange", () => { if (document.hidden && dirty) flush(); });

async function route() {
  if (!X.me || X.me.role === "pending") return;
  const h = location.hash.slice(1).split("/");
  try {
    if (X.P && !(h[0] === "p" && h[1] === X.P.id)) { await flush(); if (dirty) { history.replaceState(null, "", `#p/${X.P.id}/${X.ui.step}`); return toast("아직 저장되지 않은 내용이 있어요. 인터넷 연결을 확인해 주세요.", true); } await snapshot(); X.P = null; }
    if (h[0] === "p" && h[1]) {
      if (!X.P) await openPlan(h[1]);
      const n = Math.min(10, Math.max(1, +h[2] || 1));
      if (n !== X.ui.step) { await flush(); await snapshot(); X.ui.step = n; }
      X.view = "plan"; await prep(); render(true);
    } else if (h[0] === "admin" && ["admin", "reviewer"].includes(X.me.role)) { X.view = "admin"; X.ui.tab = h[1] || (X.me.role === "admin" ? "users" : "verbs"); await adminView.load(X); render(true); }
    else { X.view = "home"; X.plans = (await X.S.listPlans()).filter(p => !p.trashed).sort((a, b) => b.updatedAt - a.updatedAt); render(true); }
  } catch (e) { console.error(e); toast(errText(e), true); if (X.view === "load") { X.view = "home"; X.plans = []; render(); } }
}
async function openPlan(id) {
  const p = await X.S.getPlan(id);
  if (!p) { location.hash = ""; throw new Error("설계안을 찾을 수 없어요."); }
  const base = L.emptyData(); for (const k in base) p.data[k] = { ...base[k], ...p.data[k] };
  X.P = p; rev = p.rev; dirty = false; changed.clear(); X.ui = freshUI(); X.ui.step = 0; setRO();
  [X.ui.comments, X.ui.grades] = await Promise.all([X.S.listComments(id), X.S.listGrades(id)]);
}
const setRO = () => { X.ro = X.me.role === "reviewer" || !["draft", "revise"].includes(X.P.status); };
async function prep() { // 고른 지도서 단원(모든 단계)과 1단계에 필요한 성취기준·단원 목록
  const gs = X.P.data.s1.guides, gk = X.P.grade + gs.join("\n");
  if (X.ui.guideKey !== gk) { const subs = [...new Set(gs.map(k => k.split("|").slice(0, 2).join("|")))]; const all = (await Promise.all(subs.map(k => X.S.getUnits(+k.split("|")[0], k.split("|")[1])))).flat(); X.ui.guides = gs.map(k => all.find(u => unitKey(u) === k)).filter(Boolean); X.ui.guideKey = gk; }
  if (X.ui.step !== 1) return;
  const { P, S } = X, d = P.data.s1, key = bandOf(P.grade) + d.subjects.join() + P.grade;
  if (X.ui.stdKey === key) return;
  X.ui.std = (await Promise.all(d.subjects.map(s => S.getStandards(s, bandOf(P.grade))))).flat();
  X.ui.units = (await Promise.all(d.subjects.map(async s => (await S.getUnits(P.grade, s)).sort(unitSort)))).flat();
  X.ui.stdKey = key;
}

/* ---------------- 저장 ---------------- */
export function mark(step, quiet) {
  if (X.ro) return;
  if (step && !quiet) L.touch(X.P.data, step);
  if (step) changed.add(step);
  dirty = true; status("고치는 중…"); clearTimeout(timer); timer = setTimeout(flush, 1200);
}
const status = t => { const e = $("#save"); if (e) e.textContent = t; };
export async function flush() {
  clearTimeout(timer);
  if (saving) await saving;
  if (!dirty || !X.P) return;
  const P = X.P; dirty = false; status("저장하는 중…");
  const patch = { title: P.data.s1.unit.trim() || "제목 없는 설계안", grade: P.grade, subjects: P.data.s1.subjects, semester: +P.data.s1.semester, data: P.data };
  saving = X.S.savePlan(P.id, patch, rev).then(r => { rev = r; Object.assign(P, patch); status(dirty ? "고치는 중…" : "저장됨"); }).catch(async e => {
    dirty = true;
    if (e instanceof ConflictError) return conflict(P);
    status("저장 안 됨"); toast("저장하지 못했어요. " + errText(e), true); clearTimeout(timer); timer = setTimeout(flush, 15000);
  }).finally(() => { saving = null; });
  return saving;
}
async function conflict(P) {
  status("저장 멈춤");
  const other = await X.S.getPlan(P.id), mine = await ask("다른 곳에서 먼저 고쳤어요", `${esc(other.updatedBy)} 선생님이 ${when(other.updatedAt)}에 고친 내용이 있어요. 지금 화면의 내용으로 저장할까요? ‘아니요’를 누르면 먼저 고친 내용을 불러와요. 어느 쪽이든 다른 내용은 변경 기록에 남아요.`, "내 화면으로 저장");
  await X.S.addVersion(P.id, { what: mine ? "덮어쓰기 전 내용" : "불러오기 전 내 화면", data: mine ? other.data : P.data });
  if (mine) { rev = other.rev; dirty = true; setTimeout(flush); } else { dirty = false; X.P = null; route(); }
}
async function snapshot() {
  if (!changed.size || !X.P || dirty) return;
  const what = [...changed].sort((a, b) => a - b).map(n => `${n}단계 ${L.STEPS[n - 1].t}`).join(", ") + " 고침"; changed.clear();
  try { await X.S.addVersion(X.P.id, { what, data: X.P.data }); } catch (e) { console.error(e); }
}
export async function setStatus(st, extra = {}) {
  await flush(); await snapshot();
  try { rev = await X.S.savePlan(X.P.id, { status: st, ...extra }, rev); Object.assign(X.P, { status: st, ...extra }); setRO(); render(); return true; }
  catch (e) { toast(e instanceof ConflictError ? "그 사이 다른 곳에서 고쳤어요. 새로 고침한 뒤 다시 해 주세요." : errText(e), true); }
}

/* ---------------- 그리기 ---------------- */
const RO_OK = new Set(["versions", "go", "tab6", "gradeMe", "gradeTwo", "gradeReload", "gradeSave", "gradeCancel", "mark", "hwpx", "pdf", "review", "reopen", "request"]);
const KEEP = ["cmt", "ncode", "ntext"];
// 다시 그려도 커서, 펼친 칸, 쓰던 글이 그대로 남게 합니다.
export function render(top) {
  const ae = document.activeElement, fk = ae?.dataset?.b ? `[data-b="${ae.dataset.b}"]` : ae?.id && ae.id !== "modal" ? "#" + ae.id : "", sel = fk && "selectionStart" in ae ? (() => { try { return [ae.selectionStart, ae.selectionEnd]; } catch { return null; } })() : null;
  const kept = top ? [] : KEEP.map(i => [i, $("#" + i)?.value]).filter(k => k[1]), key = d => (d.closest("#side") ? "s" : "m") + d.firstElementChild?.textContent.slice(0, 50), opens = new Map(top ? [] : $$("#app details").map(d => [key(d), d.open]));
  draw(top);
  if (!top) $$("#app details").forEach(d => { const o = opens.get(key(d)); if (o !== undefined) d.open = o; });
  kept.forEach(([i, v]) => { const e = $("#" + i); if (e) e.value = v; });
  if (fk && !top) { const e = $(fk); if (e) { e.focus({ preventScroll: true }); if (sel) try { e.setSelectionRange(...sel); } catch {} } }
}
// 누르는 중이거나 글을 쓰는 중이면 잠깐 기다렸다가 그립니다. (누른 단추나 한글 조합이 사라지지 않게)
let press = false, composing = false, lastKey = 0, waiting = 0;
addEventListener("pointerdown", () => (press = true), true);
for (const t of ["pointerup", "pointercancel"]) addEventListener(t, () => setTimeout(() => (press = false), 30), true);
addEventListener("compositionstart", () => (composing = true), true); addEventListener("compositionend", () => (composing = false), true);
addEventListener("keydown", () => (lastKey = Date.now()), true);
function soft(calm) { clearTimeout(waiting); waiting = setTimeout(function go() { if (press || composing || (calm && Date.now() - lastKey < 1200)) waiting = setTimeout(go, press ? 40 : 300); else render(); }, 0); }
function draw(top) {
  const y = scrollY, m = $("#app"), v = X.view;
  document.body.className = v;
  const who = X.me ? `<span class="who">${esc(X.me.name)} · ${ROLES[X.me.role]}</span>` : "";
  const bar = `<header><a class="brand" href="#"><b>Q-THINK</b> 수업-평가 설계 도움앱</a><nav>${X.me && X.me.role !== "pending" ? `<a href="#">설계안</a>${["admin", "reviewer"].includes(X.me.role) ? `<a href="#admin">${X.me.role === "admin" ? "관리자" : "K-DOT 사전"}</a>` : ""}` : ""}${who}${X.me ? `<button type="button" class="link" data-act="logout">${DEMO ? "체험 끝내기" : "로그아웃"}</button>` : ""}</nav></header>${DEMO ? `<div class="demo">체험판이에요. 쓴 내용은 이 기기에만 남아요.</div>` : ""}`;
  m.innerHTML = bar + ({ load: () => `<main class="center"><p>불러오는 중이에요…</p></main>`, login, pending, home, plan, admin: () => adminView.html(X) }[v]());
  $("#foot").textContent = `만든이 ${MAKER} · ${VERSION}`;
  if (v === "plan" && X.ro) $$("#main input,#main textarea,#main select,#main button").forEach(e => { const a = e.dataset.act; if (!(RO_OK.has(a) || e.dataset.actInput === "gname" || (/^(ai|aiManual)$/.test(a) && e.dataset.arg.startsWith("AI-6")))) e.disabled = true; });
  grow(); scrollTo(0, top ? 0 : y);
}
const login = () => `<main class="center"><div class="hello"><p class="flow">목표 → 평가 → 수업 → 피드백</p><h1>평가를 먼저 정하고,<br>수업을 거꾸로 짭니다</h1><p>성취기준을 고르는 것부터 채점기준, 차시 흐름, 피드백까지 열 단계를 차례로 따라가면 학년 설계안이 완성돼요.</p>${btn("login", "학교 구글 계정으로 로그인", "", "main big")}<a class="link" href="?demo">로그인 없이 체험해 보기</a>${loadMsg ? note(esc(loadMsg), "bad") : ""}</div></main>`;
const pending = () => `<main class="center"><div class="hello"><h1>승인을 기다리고 있어요</h1><p>관리자가 역할과 학년을 정하면 바로 쓸 수 있어요. 아래를 적어 두면 관리자가 알아보기 쉬워요.</p>${field("이름", "", `<input id="wname" value="${esc(X.me.name)}" aria-label="이름">`)}${field("맡은 일", "", `<input id="wwish" value="${esc(X.me.wish || "")}" placeholder="예) 6학년 부장" aria-label="맡은 일">`)}<div class="row">${btn("wish", "알리기", "", "main")}${btn("reload", "승인됐는지 확인")}</div></div></main>`;
function home() {
  const me = X.me, f = X.ui.filter || 0, all = X.plans || [], list = all.filter(p => !f || p.grade === f), todo = all.filter(p => me.role === "head" ? p.status === "revise" : p.status === "requested");
  const noRef = !X.ref.kdotVerbs;
  return `<main class="home"><div class="hh"><div><h1>${me.role === "head" ? `${me.grades.join("·")}학년 설계안` : "전 학년 설계안"}</h1><p>${list.length ? `설계안 ${list.length}개` : "아직 설계안이 없어요."}</p></div><div class="row">${me.role !== "reviewer" ? btn("newPlan", "새 설계안 만들기", "", "main big") + btn("sample", "예시 설계안 열어 보기") : ""}</div></div>
  ${noRef ? note(me.role === "admin" ? `기준 자료가 아직 비어 있어요. ${btn("seed", "기준 자료 처음 넣기", "", "main small")}` : "기준 자료가 아직 없어요. 관리자에게 알려 주세요.", "warn") : ""}
  ${me.role === "head" && !me.grades.length ? note("아직 맡은 학년이 정해지지 않았어요. 관리자에게 알려 주세요.", "warn") : ""}
  ${todo.length ? `<div class="todo"><b>${me.role === "head" ? "보완 요청이 왔어요" : "검토를 기다려요"}</b>${todo.map(p => `<a href="#p/${p.id}/10">${p.grade}학년 ${esc(p.title)}</a>`).join("")}</div>` : ""}
  ${me.role !== "head" ? `<div class="chips">${[0, 1, 2, 3, 4, 5, 6].map(g => chip("filter", g ? g + "학년" : "모두", f === g, g)).join("")}</div>` : ""}
  <div class="plans">${list.map(p => `<article><a href="#p/${p.id}/1"><div class="pt"><span class="g">${p.grade}학년</span><span class="st ${p.status}">${STATUS[p.status]}</span></div><h2>${esc(p.title)}</h2><p>${esc((p.subjects || []).join(", ") || "교과 미정")} · ${p.semester || 1}학기</p><div class="bar" aria-label="진행">${L.STEPS.slice(0, 9).map(s => `<i class="${L.filled(p.data, s.n) ? "on" : ""}"></i>`).join("")}</div><small>${esc(p.updatedBy)} · ${when(p.updatedAt)}</small></a>${me.role !== "reviewer" ? `<div class="row">${btn("copy", "복사", p.id, "small")}${p.status !== "approved" ? btn("trash", "지우기", p.id, "small") : ""}</div>` : ""}</article>`).join("")}</div></main>`;
}
function plan() {
  const { P, ui, ro } = X, s = L.STEPS[ui.step - 1], stale = P.data.stale[ui.step], cm = ui.comments.filter(c => c.step === ui.step);
  return `<div class="wrap"><aside id="nav"><a class="back" href="#">목록으로</a><ol>${L.STEPS.map(t => { const open = ui.comments.some(c => c.step === t.n && !c.done); return `<li class="${t.n === ui.step ? "now" : ""} ${L.filled(P.data, t.n) ? "fill" : ""} ${t.n === 6 ? "key" : ""}"><a href="#p/${P.id}/${t.n}" ${t.n === ui.step ? 'aria-current="step"' : ""}><b>${t.n}</b><span>${t.t}${P.data.stale[t.n] && L.filled(P.data, t.n) ? `<em>다시 검토</em>` : ""}${open ? `<em class="cm">의견</em>` : ""}</span></a></li>`; }).join("")}</ol></aside>
  <main id="main"><div class="top"><div><small>${P.grade}학년 · ${esc(P.data.s1.unit || "제목 없는 설계안")} <span class="st ${P.status}">${STATUS[P.status]}</span></small><h1>${s.q}</h1><p>${s.d}</p></div><div class="sv"><span id="save" role="status">${dirty ? "고치는 중…" : "저장됨"}</span>${btn("versions", "변경 기록", "", "small")}</div></div>
  ${ro ? note(X.me.role === "reviewer" ? "평가 담당은 읽고 의견을 남길 수 있어요. 고치기는 학년부장이 해요." : P.status === "approved" ? "승인된 설계안이에요. 고치려면 10단계에서 ‘다시 고치기’를 눌러 주세요." : "검토를 기다리는 동안은 고칠 수 없어요. 고치려면 10단계에서 ‘다시 고치기’를 눌러 주세요.") : ""}
  ${stale && L.filled(P.data, ui.step) ? `<div class="note warn">앞의 ${stale}단계가 바뀌었어요. 이 단계 내용이 그대로 맞는지 살펴보세요. ${btn("okStale", "확인했어요", ui.step, "small")}</div>` : ""}
  ${pages[ui.step](X)}
  <div class="next">${ui.step > 1 ? btn("go", "이전", ui.step - 1, "big") : "<span></span>"}${ui.step < 10 ? btn("go", `다음: ${L.STEPS[ui.step].t}`, ui.step + 1, "main big") : ""}</div></main>
  <aside id="side">${help(ui.step)}
  <section><h3>검토 의견 <span class="cnt">${cm.length}</span></h3>${cm.map(c => `<div class="cmt ${c.done ? "dn" : ""}"><p>${esc(c.text)}</p><small>${esc(c.byName)} · ${when(c.at)}</small>${btn("cmDone", c.done ? "다시 열기" : "반영했어요", c.id, "small")}</div>`).join("")}<textarea id="cmt" rows="2" placeholder="이 단계에 의견 남기기" aria-label="의견"></textarea>${btn("cmAdd", "의견 남기기", "", "small")}</section></aside></div>`;
}
function help(n) {
  const { ref, P } = X, d = P.data, box = (t, h, open) => (h ? `<details ${open ? "open" : ""}><summary>${t}</summary>${h}</details>` : "");
  const lv = (ref.kdotLevels || []).map(k => `<dl><dt><span class="k k${k.level}">${k.level}</span> ${esc(k.func)}</dt><dd>${esc(k.def)}</dd><dd class="stem">${k.stems.map(esc).join("<br>")}${k.extraStems.length ? `<br><small>추가 지시어: ${k.extraStems.map(esc).join(" / ")}</small>` : ""}</dd><dd><small>수업 질문: ${esc(k.ask)}</small></dd></dl>`).join("");
  const sub = (ref.kdotSubjects || []).filter(s => d.s1.subjects.includes(s.subject)).map(s => `<dl><dt>${s.subject} <span class="k k${s.level}">${s.level}</span></dt><dd><small>${esc(s.text)}</small></dd></dl>`).join("");
  const near = (ref.examples || []).filter(e => d.s1.subjects.some(s => e.subject.includes(s)) || Math.abs(e.grade - P.grade) === 0).sort((a, b) => (b.items.length > 0) - (a.items.length > 0) || (d.s1.subjects.some(s => b.subject.includes(s)) - d.s1.subjects.some(s => a.subject.includes(s))) || Math.abs(a.grade - P.grade) - Math.abs(b.grade - P.grade)).slice(0, 8);
  const exs = near.map(e => `<details class="ex"><summary>${e.grade}학년 ${esc(e.subject)} – ${esc(e.title)}</summary>${e.items.map(i => `<p>${esc(i.q)}<br><small>${esc([i.kdot, i.point].filter(Boolean).join(" · "))} ${i.crit ? "· 채점: " + esc(i.crit) : ""}</small></p>`).join("")}<p><b>배울 점</b> ${esc(e.tip)}</p>${e.caution ? `<p class="cau"><b>주의</b> ${esc(e.caution)}</p>` : ""}<small>${esc(e.src)} · ${esc(e.code)}</small></details>`).join("");
  const T = {
    1: "성취기준은 여러 개 고를 수 있어요. 한 설계안에는 꼭 필요한 1~3개가 알맞아요. 해설과 성취수준이 있으면 뒤의 추천이 훨씬 정확해져요.",
    2: "‘무엇을 보고 배웠다고 판단할까?’를 떠올리며 2~3개만 골라요. K-DOT은 과제가 요구하는 생각의 깊이이고, 학생이 잘했는지(A·B·C)와는 달라요.",
    3: "핵심 질문은 단원의 축이에요. 답이 하나로 정해지지 않고, 답을 찾다 보면 평가 요소를 자연스럽게 해결하게 되는 질문이 좋아요.",
    4: "학생이 무엇으로 보여 주는지 생각해 보세요. 글이면 서·논술, 말이면 구술, 주장과 반론이면 토의·토론, 모둠 결과물이면 프로젝트, 시간에 따른 변화면 포트폴리오, 실험 과정과 해석이면 실험·실습이에요.",
    5: "발문은 ‘~하세요’, 조건은 ‘~해야 합니다’로 써요. 조건은 꼭 필요한 것만, 자료만 보고 답이 드러나지 않게 해요.",
    6: "체크 항목은 답안에서 눈으로 찾을 수 있는 것으로 써요. ‘적절하게’ 대신 ‘두 별자리의 방향을 방위로 비교함’처럼요. 감점이 아니라 해낸 것을 긍정문으로 써요. 문항의 조건과 채점기준이 서로 맞는지도 봐 주세요.",
    7: "평가 차시(★)를 먼저 놓고 거꾸로 채워요. 최종 문항에 필요한 생각을 2~3개의 작은 문항으로 나눠 앞 차시에 먼저 풀게 하는 ‘단계형 문항’도 좋은 방법이에요. 평가 다음에는 고쳐 쓰는 차시를 두어요.",
    8: "따로 시험 시간을 두지 않고 I(생각 펼치기)·N(생각 다듬기) 활동에 평가를 넣어요. 학생이 활동하며 쓴 기록이 곧 평가 자료가 돼요.",
    9: "잘한 반응: 채운 기준을 짚고 넓히는 질문. 부분 반응: 해낸 것 다음에 빠진 것 하나. 오개념: 비교하거나 반례를 떠올리는 질문. 무응답: 바로 할 수 있는 작은 첫 단계. 정답을 대신 써 주지 않고, 고칠 점은 한 번에 하나만 줘요.",
    10: "보완할 것이 있으면 단계 단추를 눌러 바로 갈 수 있어요. 모두 갖추지 않아도 검토를 요청할 수 있어요."
  };
  const mine = d.s1.codes.map(c => c.code), guide = (X.ui.guides || []).map(u => { const t = STEP_SEC[n].map(k => [k, pick(u.sec?.[k] || "", codesIn(u.codes).filter(c => mine.includes(c)))]).filter(x => x[1]); return t.length ? `<h4>${esc(u.subject)} ${esc(unitName(u))}</h4>${t.map(([k, x]) => box(SEC[k], show(x))).join("")}` : ""; }).join("");
  return `${guide ? `<section class="guide"><h3>지도서 자료</h3>${guide}</section>` : ""}<section><h3>도움말</h3><p>${T[n]}</p>${box("K-DOT 사고 수준표", [2, 5].includes(n) ? lv : "", n === 2)}${box("교과별 K-DOT", [2, 5].includes(n) ? sub : "")}${box("질문중심수업 유형", [7].includes(n) ? (ref.lessonTypes || []).map(t => `<dl><dt>${esc(t.name)}</dt><dd>${esc(t.how)}<br><small>${esc(t.when)}</small></dd></dl>`).join("") : "", true)}${n === 4 ? (ref.subjectAssess || []).filter(a => d.s1.subjects.includes(a.subject)).map(a => box(`교육과정의 ${a.subject} 평가 방향과 방법`, `<p class="pre">${esc(a.text)}</p>`)).join("") : ""}${box("참고할 예시 문항", [5, 6].includes(n) ? exs : "")}</section>`;
}

/* ---------------- AI ---------------- */
const elOf = id => X.P.data.s2.elements.find(e => e.id === id);
const itemText = id => { const it = X.P.data.s5.items[id], M = X.ref.methods.find(m => m.name === X.P.data.s4.map[id]?.main); return it && M ? M.fields.map(f => (it.fields?.[f.key] ? `${f.label}: ${it.fields[f.key]}` : "")).filter(Boolean).join("\n") : ""; };
const elLine = (e, i) => `${i + 1}. ${e.text} (${e.cat}${e.kdot ? `, K-DOT ${e.kdot}` : ""})`;
const VARS = {
  "AI-1": () => { const c = X.P.data.s1.codes, j = f => c.map(x => { const t = f(x); return t ? `${x.code} ${t}` : ""; }).filter(Boolean).join("\n"), once = f => [...new Set(c.map(f).filter(Boolean))].join("\n"); return { 성취기준: j(x => x.text), 해설: [j(x => x.note), once(x => x.consider)].filter(Boolean).join("\n").slice(0, 12000), "핵심 아이디어": once(x => [x.big, x.know && "지식·이해: " + x.know, x.skill && "과정·기능: " + x.skill, x.attitude && "가치·태도: " + x.attitude].filter(Boolean).join("\n")).slice(0, 12000), 성취수준: j(x => ["A", "B", "C"].filter(k => x[k]).map(k => `${k}: ${x[k]}`).join(" / ")) }; },
  "AI-2": id => { const e = elOf(id), j = L.judge(e.text, X.P.data.s1.subjects, X.ref.kdotVerbs); return { "평가 요소": e.text, "규칙 판정": j.level ? `K-DOT ${j.level}` : "판정 불가", "동사 목록": j.hits.map(h => `${h.verb}(K-DOT ${h.level}${h.alt ? `, 다른 경우 ${h.alt}` : ""})`).join(", "), "K-DOT 기준": X.ref.kdotLevels.map(k => `${k.level}: ${k.func} – ${k.def} / 지시어: ${k.stems.join(", ")}`).join("\n"), "교과별 예시": X.ref.kdotSubjects.filter(s => X.P.data.s1.subjects.includes(s.subject)).map(s => `${s.subject} ${s.level}: ${s.text}`).join("\n") }; },
  "AI-3": () => ({ "평가 요소 목록": X.P.data.s2.elements.map(elLine).join("\n"), "핵심 아이디어": [...new Set(X.P.data.s1.codes.map(c => c.big).filter(Boolean))].join("\n"), "질문 기준": X.ref.questionCriteria.map(q => `${q.name}: ${q.tip}`).join(" / "), "교사 질문": X.P.data.s3.question }),
  "AI-4": id => { const e = elOf(id), m = X.P.data.s4.map[id], M = X.ref.methods.find(x => x.name === m.main); return { "평가 요소": `${e.text} (K-DOT ${e.kdot || "미정"})`, "평가 방법": m.main + (m.sub ? ` (보조: ${m.sub})` : ""), "입력 칸": M.fields.map(f => `${f.label}: ${f.help}`).join("\n"), "배점 시간": [m.points && m.points + "점", m.minutes && m.minutes + "분", m.when].filter(Boolean).join(" / ") }; },
  "AI-5": id => { const m = X.P.data.s4.map[id] || {}, x = X.P.data.s6.items[id]; return { "평가 요소": elOf(id).text, 문항: itemText(id), "채점 방식": m.mode === "score" ? "점수(0점 포함)" : m.mode === "reach" ? "도달 여부" : "A·B·C", 배점: m.points ? m.points + "점" : "없음", "애매한 표현": X.ref.vague.map(v => v.forms).join(", "), "교사 기준": (x?.checks || []).map(c => c.text).filter(Boolean).join(" / ") }; },
  "AI-6": id => { const x = X.P.data.s6.items[id]; return { 문항: itemText(id), "체크 항목과 규칙": JSON.stringify({ checks: x.checks.map((c, i) => ({ id: "C" + (i + 1), text: c.text })), rule: x.rule.map(r => ({ level: r.level, min: +r.min, condition: r.condition })) }), "경계 예시": JSON.stringify(x.borderline), "답안 목록": x.samples.map((s, i) => `${i + 1}번: ${s.answer || "(무응답)"}`).join("\n") }; },
  "AI-7": () => { const d = X.P.data, tmp = { ...X.P, data: { ...d, s7: { lessons: d.s7.lessons.length ? d.s7.lessons : Array.from({ length: +d.s1.lessons || 1 }, () => ({})) } } }; const rec = [["처음", 0], ["가운데", Math.floor(tmp.data.s7.lessons.length / 2)], ["마지막", tmp.data.s7.lessons.length - 1]].map(([n, i]) => `${n}: ${L.recommendTypes(tmp, i, X.ref).map(r => r.type).join(", ")}`).join(" / "); return { 형태: d.s1.form, "차시 수": d.s1.lessons, "평가 요소와 문항": d.s2.elements.map((e, i) => `${elLine(e, i)} / ${d.s4.map[e.id]?.main || "방법 미정"}\n${itemText(e.id)}`).join("\n"), "평가 차시": X.ui.starNo || L.numberLessons(d.s7.lessons).filter(l => l.star).map(l => l.label).join(", ") || "미정", "수업 유형 메뉴": X.ref.lessonTypes.map(t => `${t.name}(${t.how})`).join(" / "), "공통 뼈대": X.ref.frames.map(f => f.text).join(" / "), "규칙 추천 유형": rec }; },
  "AI-8": id => { const d = X.P.data; return { "평가 장면": d.s9.items[id]?.scene, 문항: itemText(id), "체크 항목": (d.s6.items[id]?.checks || []).map((c, i) => `C${i + 1}. ${c.text}`).join("\n"), "문장 은행": (X.ui.bank || []).slice(0, 12).map(b => `[${b.type}] ${b.say}`).join("\n") }; }
};
const varsFor = (id, ctx) => { const d = X.P.data; return Object.fromEntries(Object.entries({ 학년: X.P.grade, 교과: d.s1.subjects.join(", "), 단원명: `${d.s1.unit} (${d.s1.form})`, "핵심 질문": d.s3.question, "단원 구성": d.s1.outline, "지도서 자료": forAI(id, X.ui.guides || [], (elOf(ctx)?.code ? [elOf(ctx).code] : d.s1.codes.map(c => c.code))), ...VARS[id](ctx) }).map(([k, v]) => [k, String(v ?? "")])); };
const promptFor = (id, ctx) => buildPrompt(X.ref.prompts, id, varsFor(id, ctx));
const plain = v => (v == null ? "" : Array.isArray(v) ? v.map(plain).filter(Boolean).join("\n") : typeof v === "object" ? Object.entries(v).map(([k, x]) => `${k}: ${plain(x)}`).join("\n") : String(v));
// AI 초안을 바로 채웁니다. 이미 쓴 내용이 있으면 변경 기록에 남기고, 되돌릴 수 있게 들고 있습니다.
async function fill(id, ctx, paths, put, msg = "AI 초안으로 채웠어요. 바로 고쳐 써도 돼요.") {
  const P = X.P, step = +paths[0][1], had = L.hasText(paths.map(p => get(D(), p)));
  if (had) await keep(step);
  if (X.P !== P || X.ro) return;
  const prev = had ? paths.map(p => [p, JSON.stringify(get(D(), p) ?? null)]) : null;
  put(); mark(step); X.ui.filled[`${id}|${ctx}`] = { prev }; toast(msg);
}
async function keep(step) { changed.add(step); dirty = true; await flush(); await snapshot(); }
const TAKE = {
  "AI-1": (_, r) => {
    const list = X.ui.cand["AI-1"] = r.elements.filter(e => e.text).map(e => ({ ...e, category: L.CATS.includes(e.category) ? e.category : "과정·기능" }));
    if (D().s2.elements.length) return toast("추천이 왔어요. 이미 담은 평가 요소는 그대로 두었어요.");
    for (const c of L.firstPicks(list, c => codeFor(c.source), Math.min(5, Math.max(3, D().s1.codes.length)))) c.eid = addEl(c.category, c.text, c.source, true);
    X.ui.filled["AI-1|"] = {}; toast("평가 요소를 채웠어요. 바로 고치거나 빼도 돼요.");
  },
  "AI-2": (id, r) => { const e = elOf(id); if (!e) return; Object.assign(e, { kdot: +r.level, reason: `${r.reason} (AI 추천, 확신 ${r.confidence || "보통"})`, judged: "AI", up: r.up?.text && +r.level < 5 ? r.up : null, down: r.down?.text && +r.level > 1 ? r.down : null }); mark(2); },
  "AI-3": (_, r) => { // 선생님이 쓴 질문이 있으면 그대로 두고 점검 결과와 후보만 보여 줍니다
    X.ui.cand["AI-3"] = r; X.ui.checkedQ = D().s3.question; if (D().s3.question.trim() || !r.questions[0]?.text) return;
    putQ(r.questions[0]); mark(3); X.ui.filled["AI-3|"] = {}; toast("핵심 질문을 채웠어요. 바로 고쳐 써도 돼요.");
  },
  "AI-4": (id, r) => {
    const M = X.ref.methods.find(m => m.name === D().s4.map[id]?.main), norm = t => t.replace(/\s|\(.*?\)/g, ""), f = {};
    for (const k of M?.fields || []) { const hit = Object.keys(r.fields).find(q => [k.label, k.key].some(w => norm(w) === norm(q))), v = hit && plain(r.fields[hit]); if (v) f[k.key] = v; }
    if (!Object.keys(f).length) throw new Error("AI 답이 이 평가 방법의 칸과 맞지 않았어요. 다시 한번 눌러 주세요.");
    return fill("AI-4", id, [`s5.items.${id}.fields`], () => { set(D(), `s5.items.${id}.fields`, { ...D().s5.items[id]?.fields, ...f }); X.ui.cand["AI-4|" + id] = { kdot_match: r.kdot_match, materials: r.materials }; });
  },
  "AI-5": (id, r) => {
    const checks = r.checks.filter(k => k.text).slice(0, 4).map(k => ({ id: L.uid("c"), text: k.text })), m = mode6(id);
    let rule = (r.rule || []).map(q => ({ level: String(q.level).replace(/점$/, ""), min: +q.min, condition: q.condition || "" }));
    if (!rule.length || rule.some(q => !Number.isInteger(q.min))) rule = L.defaultRule(m.mode, checks.length, +m.points || 3);
    const x = { ...m, checks, rule, borderline: (r.borderline || []).map(b => ({ answer: b.answer || "", judge: String(b.judge || ""), why: b.why || "" })), samples: (r.samples || []).slice(0, 6).map(s => ({ id: L.uid("a"), level: String(s.level || ""), answer: s.answer || "" })) };
    return fill("AI-5", id, [`s6.items.${id}`], () => { X.ui.cand["AI-5|" + id] = x6(id)?.checks?.some(c => c.text.trim()) ? { vague: r.vague } : {}; D().s6.items[id] = x; if (X.ui.grading?.el === id) X.ui.grading = null; });
  },
  "AI-6": async (id, r) => {
    const x = X.P.data.s6.items[id], marks = {}, unclear = [];
    x.samples.forEach((s, i) => { const a = r.results.find(q => +q.answer_no === i + 1); marks[s.id] = {}; x.checks.forEach((c, k) => { const cid = "C" + (k + 1), u = (a?.unclear || []).find(q => q.id === cid), m = (a?.checks || []).find(q => q.id === cid); marks[s.id][c.id] = u ? null : typeof m?.met === "boolean" ? m.met : null; if (u) unclear.push(`${i + 1}번 답안 ${cid}: ${u.why}`); }); });
    await X.S.setGrade(X.P.id, `${id}_ai_${X.me.uid}`, { el: id, hash: L.rubricHash(x), name: "AI", ai: true, marks, unclear }); X.ui.grades = await X.S.listGrades(X.P.id);
  },
  "AI-7": (_, r) => {
    const els = D().s2.elements, names = X.ref.lessonTypes.map(t => t.name), scenes = {};
    const lessons = r.lessons.map(l => newLesson({ question: l.question || "", activity: l.activity || "", types: (l.types || []).filter(t => names.includes(t)).slice(0, 2), typeReason: l.type_reason || "", formative: plain(l.formative), star: !!l.star, els: els.filter((e, i) => plain(l.formative).includes(e.text) || new RegExp(`평가 요소 ?${i + 1}(?!\\d)`).test(plain(l.formative))).map(e => e.id) }));
    for (const s of r.star_detail || []) { const i = r.lessons.findIndex(l => String(l.no) === String(s.no)); if (i < 0) continue; const o = {}; for (const q of s.steps || []) if (q.step && "THINK".includes(q.step)) o[q.step] = { min: parseInt(q.minutes) || 0, teacher: q.teacher || "", student: q.student || "", scene: q.scene || "", support: q.support || "" }; scenes[lessons[i].id] = { intent: "", steps: o }; }
    return fill("AI-7", "", ["s7", "s8"], () => { D().s7 = { ...D().s7, lessons, experiences: (r.experiences || []).map(e => ({ what: e.what || "", why: e.why || "", lesson: parseInt(e.lesson) || "" })) }; D().s8 = { ...D().s8, scenes }; X.ui.starNo = undefined; changed.add(8); }, "차시 흐름과 평가 장면(8단계)을 채웠어요. 공통 뼈대와 평가 요소 연결을 확인해 주세요.").then(() => { delete D()?.stale[8]; });
  },
  "AI-8": (id, r) => { const o = {}; for (const q of r.responses) { const k = L.BRANCH.find(([, t]) => (q.type || "").startsWith(t.slice(0, 2)))?.[0]; if (k) o[k] = { example: q.example || "", misconception: q.misconception || "", say: q.feedback?.say || "", question: q.feedback?.question || "", next: q.feedback?.next || "" }; } if (!Object.keys(o).length) throw new Error("AI 답의 형식이 맞지 않았어요. 다시 한번 눌러 주세요."); return fill("AI-8", id, L.BRANCH.map(([k]) => `s9.items.${id}.${k}`), () => { for (const k in o) set(D(), `s9.items.${id}.${k}`, o[k]); }); }
};
async function runAI(key) {
  const [id, ctx] = key.split("|"), P = X.P;
  if (!setting().aiOn) return manual(key);
  X.ui.busy[key] = true; delete X.ui.err[key]; render();
  try { const r = await askAI(X.S, id, varsFor(id, ctx)); if (X.P !== P) return; if (X.ro && id !== "AI-6") throw new Error("AI가 답하는 동안 고칠 수 없는 상태로 바뀌어서 채우지 않았어요."); if (!ctx || elOf(ctx)) await TAKE[id](ctx, r); }
  catch (e) { console.error(e); if (X.P === P) { X.ui.err[key] = errText(e); (X.ui.raw ??= {})[key] = e.raw || ""; } }
  if (X.P === P) { delete X.ui.busy[key]; soft(true); }
}
function manual(key) {
  const [id, ctx] = key.split("|"); let p; try { p = promptFor(id, ctx); } catch (e) { return toast(errText(e), true); }
  modal("다른 AI에 물어보기", `${setting().aiOn ? "" : note("앱의 AI가 아직 연결되지 않았어요. 연결 전에는 이 방법으로 쓸 수 있어요.")}<ol><li>아래 질문을 복사해 제미나이나 챗GPT 같은 AI에 붙여 넣으세요.</li><li>AI의 답을 통째로 복사해 아래 칸에 붙여 넣으세요.</li></ol><textarea id="mp" rows="6" readonly aria-label="AI에게 보낼 질문">${esc(p)}</textarea>${btn("copyPrompt", "질문 복사하기", "", "main")}<textarea id="ma" rows="6" placeholder="AI의 답을 여기에 붙여 넣기" aria-label="AI의 답"></textarea><p id="merr" class="note bad" hidden></p>`, btn("manualUse", "답 가져오기", key, "main"));
}

/* ---------------- 동작 ---------------- */
const D = () => X.P.data, re = n => { mark(n); render(); };
const x6 = id => D().s6.items[id];
export const newLesson = o => ({ id: L.uid("l"), span: 1, question: "", activity: "", types: [], typeReason: "", formative: "", els: [], star: false, frame: { a: false, b: false, c: false }, ...o });
function putGuides(now) { // 지도서 단원 목록을 바꾸고 성취기준·단원 구성을 맞춥니다. 평가 요소에 쓴 성취기준은 남깁니다.
  const s = D().s1, was = X.ui.guides || [], keep = new Set([...now.flatMap(g => codesIn(g.codes)), ...D().s2.elements.map(e => e.code)]), old = new Set(was.flatMap(g => codesIn(g.codes))), before = new Set(was.map(unitKey));
  s.codes = s.codes.filter(c => keep.has(c.code) || !old.has(c.code));
  for (const g of now) if (!before.has(unitKey(g))) for (const c of codesIn(g.codes)) { const f = X.ui.std.find(x => x.code === c); if (f && !s.codes.some(x => x.code === c)) s.codes.push({ ...f }); }
  const line = g => [now.length > 1 && `[${g.subject} ${unitName(g)}]`, g.publisher && `출판사: ${g.publisher}`, g.intro && `도입 질문: ${g.intro}`, g.outline && `차시 구성:\n${g.outline}`].filter(Boolean).join("\n");
  Object.assign(s, { guides: now.map(unitKey), outline: now.map(line).join("\n\n"), publisher: [...new Set(now.map(g => g.publisher).filter(Boolean))].join(", ") });
  if (now.length === 1) Object.assign(s, { unit: now[0].project ? now[0].title : unitName(now[0]), lessons: +now[0].lessons || s.lessons, form: now[0].project ? "프로젝트" : "단원" });
}
const acts = {
  login: async () => { try { await X.S.signIn(); } catch (e) { loadMsg = errText(e); render(); } },
  logout: async () => { if (X.P) { await flush(); await snapshot(); } X.P = null; await X.S.signOut(); },
  wish: async () => { await X.S.sendWish($("#wname").value.trim() || X.me.name, $("#wwish").value.trim()); toast("관리자에게 알렸어요."); },
  reload: () => location.reload(), closeModal,
  filter: g => { X.ui.filter = +g; render(); },
  seed: async () => { toast("기준 자료를 넣고 있어요. 잠시만 기다려 주세요."); await seedInto(X.S, await seed(), await stdData()); await loadRef(); toast("기준 자료와 성취기준을 넣었어요."); route(); },
  newPlan: () => { const gs = X.me.role === "head" ? X.me.grades : [1, 2, 3, 4, 5, 6]; if (!gs.length) return toast("맡은 학년이 아직 없어요.", true); if (gs.length === 1) return acts.makePlan(gs[0]); modal("몇 학년 설계안인가요?", `<div class="chips">${gs.map(g => btn("makePlan", g + "학년", g, "big")).join("")}</div>`); },
  makePlan: async g => { closeModal(); const id = await X.S.createPlan({ title: "제목 없는 설계안", grade: +g, subjects: [], semester: 1, status: "draft", data: L.emptyData() }); location.hash = `p/${id}/1`; },
  sample: async () => { if (X.me.role === "head" && !X.me.grades.includes(6)) { modal("예시 설계안", note("예시는 6학년 과학 ‘지구의 운동’이에요. 6학년 설계안을 만들 권한이 없어서 체험판에서 볼 수 있어요.") + `<a class="btn main" href="?demo" target="_blank" rel="noopener">체험판 열기</a>`); return; } location.hash = `p/${await makeSample()}/1`; },
  copy: async id => { const p = await X.S.getPlan(id), d = p.data; for (const x of Object.values(d.s6.items)) { delete x.confirmed; delete x.confirmedRate; } d.s1.unit += " (복사)"; await X.S.createPlan({ title: d.s1.unit, grade: p.grade, subjects: p.subjects, semester: p.semester, status: "draft", data: d }); toast("복사했어요. 시범 채점 확정은 다시 해 주세요."); route(); },
  trash: async id => { const p = X.plans.find(q => q.id === id); if (await ask("설계안 지우기", `‘${esc(p.title)}’을 목록에서 지울까요? 관리자가 되살릴 수 있어요.`, "지우기", true)) { await X.S.savePlan(id, { trashed: true, status: p.status === "requested" ? "draft" : p.status }, p.rev); route(); } },
  go: n => { location.hash = `p/${X.P.id}/${n}`; },
  okStale: n => { delete D().stale[n]; mark(0); dirty = true; render(); },
  // 1
  subject: async s => { const a = D().s1.subjects; a.includes(s) ? a.splice(a.indexOf(s), 1) : a.push(s); const gs = X.ui.guides || []; if (!a.includes(s) && gs.some(g => g.subject === s)) putGuides(gs.filter(g => g.subject !== s)); mark(1); await prep(); render(); },
  setV: a => { const [p, v] = a.split("|"); set(D(), p, v); re(+p[1]); },
  // 같은 교과의 다른 단원을 고르면 바꾸고, 다른 교과 단원은 함께 둡니다. 다시 누르면 뺍니다.
  unit: async i => {
    const u = X.ui.units[+i], cur = X.ui.guides || [], k = unitKey(u), had = cur.some(g => unitKey(g) === k);
    putGuides([...cur.filter(g => g.subject !== u.subject), ...(had ? [] : [u])]); mark(1); await prep(); render();
  },
  pickCode: c => { const s = X.ui.std.find(k => k.code === c); D().s1.codes.push({ ...s }); re(1); },
  dropCode: c => { D().s1.codes = D().s1.codes.filter(k => k.code !== c); re(1); },
  addCode: () => { let c = $("#ncode").value.trim(); const t = $("#ntext").value.trim(); if (!c || !t) return toast("코드와 성취기준을 모두 적어 주세요.", true); if (!c.startsWith("[")) c = `[${c}]`; if (D().s1.codes.some(k => k.code === c)) return toast("이미 고른 성취기준이에요.", true); D().s1.codes.push({ code: c, text: t, subject: D().s1.subjects[0] || "", area: "", note: "", consider: "", big: "", know: "", skill: "", attitude: "", A: "", B: "", C: "" }); re(1); },
  // 2
  pickEl: i => { const c = X.ui.cand["AI-1"][+i]; c.eid = addEl(c.category, c.text, c.source); },
  addEl: c => addEl(c, ""),
  delEl: async id => { const d = D(); if ((d.s5.items[id] || d.s6.items[id]) && !(await ask("평가 요소 빼기", "이 평가 요소로 만든 문항과 채점기준도 함께 사라져요. 뺄까요? (변경 기록에서 되돌릴 수 있어요)", "빼기", true))) return; await flush(); changed.add(2); await snapshot(); d.s2.elements = d.s2.elements.filter(e => e.id !== id); d.s3.links = d.s3.links.filter(k => k !== id); for (const o of [d.s4.map, d.s5.items, d.s6.items, d.s9.items]) delete o[id]; d.s7.lessons.forEach(l => (l.els = l.els.filter(k => k !== id))); X.ui.filled = {}; re(2); },
  setK: a => { const [id, k] = a.split("|"), e = elOf(id); Object.assign(e, { kdot: +k, judged: "교사", reason: "선생님이 정했어요." }); re(2); },
  judge: id => { rule(elOf(id)); re(2); },
  useLv: a => { const [id, w] = a.split("|"), e = elOf(id), v = e[w]; Object.assign(e, { text: v.text, kdot: +v.level, judged: "AI", reason: "AI가 바꾼 문장이에요.", up: null, down: null }); re(2); },
  // 3
  useQ: i => { putQ(X.ui.cand["AI-3"].questions[+i]); re(3); },
  // 4
  method: a => { const [id, w, n] = a.split("|"), m = (D().s4.map[id] ??= {}); m[w] = m[w] === n ? "" : n; if (m.main === m.sub) m.sub = ""; if (!m.mode) m.mode = elOf(id).cat === "가치·태도" ? "none" : "ABC"; re(4); },
  // 5
  // 6
  tab6: id => { X.ui.el6 = id; X.ui.grading = null; render(); },
  start6: id => { D().s6.items[id] = { ...mode6(id), checks: [0, 1, 2].map(() => ({ id: L.uid("c"), text: "" })), rule: [], borderline: [], samples: [] }; acts.autoRule(id); },
  add6: a => { const [id, w] = a.split("|"), x = x6(id); x[w].push({ checks: { id: L.uid("c"), text: "" }, rule: { level: "", min: 1, condition: "" }, borderline: { answer: "", judge: "", why: "" }, samples: { id: L.uid("a"), level: "", answer: "" } }[w]); re(6); },
  blank6: id => { x6(id).samples.push({ id: L.uid("a"), level: "", answer: "" }); re(6); },
  del6: a => { const [id, w, i] = a.split("|"); x6(id)[w].splice(+i, 1); re(6); },
  autoRule: id => { const x = x6(id); Object.assign(x, mode6(id)); x.rule = L.defaultRule(x.mode, x.checks.length, +x.points || 3); re(6); },
  gradeMe: id => { X.ui.grading = { el: id, marks: {}, name: "" }; render(); $(".trial")?.scrollIntoView(); },
  gradeTwo: id => { X.ui.grading = { el: id, marks: {}, name: "", second: true }; render(); $(".trial")?.scrollIntoView(); },
  gradeCancel: () => { X.ui.grading = null; render(); },
  gradeReload: async () => { X.ui.grades = await X.S.listGrades(X.P.id); render(); toast("채점 결과를 새로 불러왔어요."); },
  mark: a => { const [s, c, v] = a.split("|"); (X.ui.grading.marks[s] ??= {})[c] = v === "1"; render(); },
  gradeSave: async () => { const g = X.ui.grading, x = x6(g.el); if (x.samples.some(s => x.checks.some(c => g.marks[s.id]?.[c.id] == null))) return toast("아직 고르지 않은 칸이 있어요.", true); if (g.second && !g.name.trim()) return toast("채점하는 선생님을 적어 주세요.", true); await flush(); await X.S.setGrade(X.P.id, `${g.el}_${X.me.uid}${g.second ? "_2" : ""}`, { el: g.el, hash: L.rubricHash(x), name: g.second ? g.name.trim() : X.me.name, ai: false, marks: g.marks }); X.ui.grading = null; X.ui.grades = await X.S.listGrades(X.P.id); render(); $(".trial")?.scrollIntoView(); },
  confirm6: a => { const [id, r] = a.split("|"), x = x6(id); x.confirmed = L.rubricHash(x); x.confirmedRate = +r; mark(6, true); render(); toast("채점기준을 확정했어요."); },
  // 7
  blank7: () => { D().s7.lessons = Array.from({ length: +D().s1.lessons || 1 }, () => newLesson()); starFrom(); re(7); },
  addExp: () => { D().s7.experiences.push({ what: "", why: "", lesson: "" }); re(7); }, delExp: i => { D().s7.experiences.splice(+i, 1); re(7); },
  addLesson: () => { D().s7.lessons.push(newLesson()); re(7); },
  star: i => { const l = D().s7.lessons[+i]; l.star = !l.star; X.ui.starNo = undefined; re(7); },
  mv: a => { const [i, s] = a.split("|").map(Number); move(i, i + s); },
  merge: i => { const l = D().s7.lessons, a = l[+i], b = l[+i + 1], j = (x, y) => [x, y].filter(Boolean).join("\n"), sc = D().s8.scenes; Object.assign(a, { span: a.span + b.span, question: j(a.question, b.question), activity: j(a.activity, b.activity), formative: j(a.formative, b.formative), types: [...new Set([...a.types, ...b.types])].slice(0, 2), els: [...new Set([...a.els, ...b.els])], star: a.star || b.star, frame: { a: a.frame.a && b.frame.a, b: a.frame.b && b.frame.b, c: a.frame.c && b.frame.c } }); if (!sc[a.id] && sc[b.id]) sc[a.id] = sc[b.id]; l.splice(+i + 1, 1); re(7); },
  split: i => { const l = D().s7.lessons, a = l[+i], n = newLesson({ span: Math.max(1, Math.floor(a.span / 2)), star: a.star && a.span > 1, els: a.span > 1 ? [...a.els] : [] }); a.span = Math.max(1, a.span - Math.floor(a.span / 2)); l.splice(+i + 1, 0, n); re(7); },
  delLes: async i => { const l = D().s7.lessons[+i]; if ((l.question || l.activity) && !(await ask("차시 지우기", "이 차시를 지울까요?", "지우기", true))) return; D().s7.lessons.splice(+i, 1); re(7); },
  ltype: a => { const [i, t] = a.split("|"), l = D().s7.lessons[+i], k = l.types.indexOf(t); if (k >= 0) l.types.splice(k, 1); else if (l.types.length >= 2) return toast("수업 유형은 한 차시에 2개까지 골라요."); else l.types.push(t); l.typeReason = ""; re(7); },
  lel: a => { const [i, id] = a.split("|"), l = D().s7.lessons[+i], k = l.els.indexOf(id); k >= 0 ? l.els.splice(k, 1) : l.els.push(id); re(7); },
  // 9
  bankAdd: async a => { const [id, k] = a.split("|"), r = D().s9.items[id][k]; await X.S.addBank({ grade: X.P.grade, subject: D().s1.subjects.join(", "), type: L.BRANCH.find(b => b[0] === k)[1], unit: D().s1.unit, say: r.say, question: r.question || "", next: r.next || "" }); X.ui.bank = null; toast("학년 문장 은행에 저장했어요."); },
  bankOpen: async a => { const [id, k] = a.split("|"), t = L.BRANCH.find(b => b[0] === k)[1]; X.ui.bank = await X.S.listBank(X.P.grade); const l = X.ui.bank.filter(b => b.type === t); modal(`${X.P.grade}학년 문장 은행 – ${t}`, l.length ? l.map(b => `<div class="pick"><div><p>${esc(b.say)}</p><small>${esc(b.question)} / ${esc(b.next)}</small><small>${esc(b.subject)} ${esc(b.unit || "")} · ${esc(b.byName)}</small></div><div class="row">${btn("bankUse", "쓰기", `${a}|${b.id}`, "main small")}${b.by === X.me.uid || X.me.role === "admin" ? btn("bankDel", "지우기", `${a}|${b.id}`, "small") : ""}</div></div>`).join("") : note("아직 저장한 문장이 없어요.")); },
  bankUse: a => { const [id, k, b] = a.split("|"), s = X.ui.bank.find(q => q.id === b), o = get(D(), `s9.items.${id}.${k}`) || {}; set(D(), `s9.items.${id}.${k}`, { ...o, say: s.say, question: s.question, next: s.next }); closeModal(); re(9); },
  bankDel: async a => { const [id, k, b] = a.split("|"); await X.S.delBank(b); acts.bankOpen(`${id}|${k}`); },
  // 10
  request: async () => { const bad = L.autoCheck(X.P, X.ref).filter(r => !r.ok).length; if (bad && !(await ask("검토 요청하기", `보완할 것이 ${bad}개 남아 있어요. 그래도 검토를 요청할까요?`, "요청하기"))) return; if (await setStatus("requested")) toast("평가 담당에게 검토를 요청했어요."); },
  reopen: async () => { if (await ask("다시 고치기", "‘작성 중’으로 돌아가요. 다 고친 뒤 검토를 다시 요청해야 해요.", "다시 고치기")) await setStatus("draft"); },
  review: async st => { if (st === "revise" && !X.ui.comments.some(c => !c.done)) return toast("무엇을 고칠지 단계별 의견을 먼저 남겨 주세요.", true); if (await setStatus(st, { reviewedBy: X.me.name, reviewedAt: Date.now() })) toast(st === "approved" ? "승인했어요." : "보완을 요청했어요."); },
  hwpx: async w => { try { toast("한글 파일을 만들고 있어요."); await flush(); await (await import("./export.js")).saveHwpx(X, w); } catch (e) { console.error(e); toast("한글 파일을 만들지 못했어요. " + errText(e), true); } },
  pdf: async w => { const m = await import("./export.js"); m.printPlan(X, w); },
  // 의견·기록
  cmAdd: async () => { const t = $("#cmt").value.trim(); if (!t) return toast("의견을 적어 주세요.", true); await X.S.addComment(X.P.id, { step: X.ui.step, text: t }); X.ui.comments = await X.S.listComments(X.P.id); render(); },
  cmDone: async id => { const c = X.ui.comments.find(q => q.id === id); await X.S.doneComment(X.P.id, id, !c.done); c.done = !c.done; render(); },
  versions: async () => { await flush(); await snapshot(); X.ui.vers = await X.S.listVersions(X.P.id); modal("변경 기록", X.ui.vers.length ? X.ui.vers.map(v => `<div class="pick"><div><p>${esc(v.what)}</p><small>${esc(v.byName)} · ${when(v.at)}</small></div>${X.ro ? "" : btn("restore", "이때로 되돌리기", v.id, "small")}</div>`).join("") : note("아직 기록이 없어요. 단계를 옮길 때마다 자동으로 남아요.")); },
  restore: async id => { const v = X.ui.vers.find(q => q.id === id); if (!(await ask("되돌리기", `${when(v.at)} 내용으로 되돌릴까요? 지금 내용도 변경 기록에 남아서 다시 돌아올 수 있어요.`, "되돌리기"))) return; await X.S.addVersion(X.P.id, { what: "되돌리기 전 내용", data: X.P.data }); X.P.data = { ...L.emptyData(), ...v.data }; X.ui.cand = {}; X.ui.filled = {}; mark(0); await flush(); render(true); toast("되돌렸어요."); },
  // AI
  undoAI: async key => { const f = X.ui.filled[key], P = X.P; if (!f?.prev) return; const step = +f.prev[0][0][1]; await keep(step); if (X.P !== P) return; for (const [p, v] of f.prev) set(D(), p, JSON.parse(v) || {}); delete X.ui.filled[key]; delete X.ui.cand[key]; re(step); toast("AI가 채우기 전 내용으로 되돌렸어요."); },
  ai: k => runAI(k), aiManual: k => manual(k),
  copyPrompt: async () => { const t = $("#mp"); try { await navigator.clipboard.writeText(t.value); } catch { t.select(); document.execCommand("copy"); } toast("복사했어요. AI에 붙여 넣으세요."); },
  manualUse: async key => { const [id, ctx] = key.split("|"); let r; try { r = parseAnswer(id, $("#ma").value); } catch { const e = $("#merr"); e.hidden = false; e.textContent = "답의 형식을 읽지 못했어요. AI의 답을 처음부터 끝까지({ 부터 } 까지) 복사했는지 확인해 주세요."; return; } closeModal(); await TAKE[id](ctx, r); render(); },
  ...adminActs
};
const mode6 = id => { const m = D().s4.map[id] || {}; return { mode: m.mode || "ABC", points: +m.points || 3 }; };
function rule(e) { if (e.cat === "가치·태도") return; const j = L.judge(e.text, D().s1.subjects, X.ref.kdotVerbs); Object.assign(e, { kdot: j.level || null, reason: j.reason, judged: "규칙", up: null, down: null }); return j; }
const codeFor = source => { const cs = D().s1.codes; return cs.length === 1 ? cs[0].code : cs.find(c => source && (source.includes(c.code) || c.text.includes(source)))?.code || ""; };
function putQ(q) { const s = D().s3, m = D().s2.elements.filter(e => (q.links || []).some(l => l.includes(e.text) || e.text.includes(l))); Object.assign(s, { question: q.text, from: "추천", subs: [q.sub_questions?.[0] || "", q.sub_questions?.[1] || ""], links: (m.length ? m : D().s2.elements).map(e => e.id), check: {} }); }
function addEl(cat, text, source = "", quiet) {
  const e = { id: L.uid("e"), cat, text, source, kdot: null, reason: "", judged: "", goal: "", code: codeFor(source) };
  D().s2.elements.push(e); const j = text && rule(e); quiet ? mark(2) : re(2);
  if (j?.unsure && setting().aiOn) runAI("AI-2|" + e.id); // 사전에 없거나 두 수준에 걸치면 AI가 거듭니다
  if (!text) { const t = $$(".el textarea.big"); t[t.length - 1]?.focus(); }
  return e.id;
}
function move(i, j) { const l = D().s7.lessons; if (j < 0 || j >= l.length || i === j) return; l.splice(j, 0, l.splice(i, 1)[0]); re(7); }
function starFrom() { const n = (X.ui.starNo || "").match(/\d+/g)?.map(Number) || []; if (!n.length) return; const [a, b = a] = n; D().s7.lessons.forEach((l, i) => (l.star = i + 1 >= a && i + 1 <= b)); }

/* ---------------- 입력 받기 ---------------- */
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
  try { await acts[b.dataset.act]?.(b.dataset.arg, b, e); } catch (err) { console.error(err); toast(errText(err), true); }
});
document.addEventListener("input", e => {
  const t = e.target, k = t.dataset.actInput;
  if (t.tagName === "TEXTAREA") { t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight + 4, 460) + "px"; }
  if (k === "search") { X.ui.q = t.value; const q = t.value.trim(); $("#stdlist").innerHTML = stdList((X.ui.std || []).filter(s => !q || [s.code, s.text, s.area].join(" ").includes(q)), new Set(D().s1.codes.map(c => c.code))); }
  else if (k === "starNo") X.ui.starNo = t.value; else if (k === "gname") X.ui.grading.name = t.value; else if (k) adminInputs[k]?.(t);
  if (t.dataset.b && X.P && !X.ro && t.type !== "checkbox") {
    const p = t.dataset.b, n = +p.match(/^s(\d+)/)[1]; set(D(), p, t.type === "number" ? (t.value === "" ? "" : +t.value) : t.value); mark(n);
    const v = document.querySelector(`[data-vague="${p}"]`); if (v) v.innerHTML = vagueView(t.value, X.ref.vague);
  }
});
document.addEventListener("change", async e => {
  const t = e.target, k = t.dataset.actChange;
  if (k === "setGrade") { const g = +t.value; if (bandOf(g) !== bandOf(X.P.grade)) D().s1.subjects = D().s1.subjects.filter(s => SUBJECTS[bandOf(g)].includes(s)); X.P.grade = g; mark(1); await prep(); return soft(); }
  if (k === "linkQ") { const l = D().s3.links, i = l.indexOf(t.dataset.arg); t.checked ? i < 0 && l.push(t.dataset.arg) : i >= 0 && l.splice(i, 1); return mark(3); }
  if (k) return adminInputs[k]?.(t);
  if (!t.dataset.b || !X.P || X.ro) return;
  const p = t.dataset.b, n = +p.match(/^s(\d+)/)[1];
  if (t.type === "checkbox") { set(D(), p, t.checked); mark(n, true); }
  if (/^s2\.elements\.\d+\.text$/.test(p)) { const el = D().s2.elements[+p.split(".")[2]]; if (el.judged !== "교사") rule(el); mark(2); soft(); if (!el.kdot && setting().aiOn && el.cat !== "가치·태도" && el.text.trim()) runAI("AI-2|" + el.id); return; }
  if (/^s4\.map\.\w+\.(mode|points)$/.test(p)) { const x = x6(p.split(".")[2]); if (x) { Object.assign(x, mode6(p.split(".")[2])); x.rule = L.defaultRule(x.mode, x.checks.length, x.points); } mark(4); return soft(); }
  if (/^s6\.items\.\w+\.(checks|samples)\./.test(p)) return soft();
  if (t.hasAttribute("data-re")) { mark(n, t.type === "checkbox"); soft(); }
});
// 차시 끌어 옮기기
let drag = -1;
document.addEventListener("dragstart", e => { const g = e.target.closest?.(".grip"); if (g) { drag = +g.closest("[data-les]").dataset.les; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", ""); } });
document.addEventListener("dragover", e => { const l = e.target.closest?.("[data-les]"); if (drag >= 0 && l) { e.preventDefault(); $$(".les.over").forEach(o => o.classList.remove("over")); l.classList.add("over"); } });
document.addEventListener("drop", e => { const l = e.target.closest?.("[data-les]"); if (drag >= 0 && l) { e.preventDefault(); move(drag, +l.dataset.les); } drag = -1; });
document.addEventListener("dragend", () => { drag = -1; $$(".les.over").forEach(o => o.classList.remove("over")); });
