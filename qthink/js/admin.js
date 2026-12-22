// 관리자 화면: 사용자, 성취기준, 단원 구성, K-DOT 사전, 평가 방법, 수업 유형, 애매한 표현, AI
import { ROLES, SUBJECTS, BANDS, bandOf } from "./config.js";
import { errText, putStandards } from "./store.js";
import { X, render, loadRef, seed, stdData } from "./app.js";
import { askAI } from "./ai.js";
import { $, esc, btn, note, field, toast, when, ask, parseTable, readText, download, modal } from "./ui.js";

const T = (key, label, w, o = {}) => ({ key, label, w, ...o });
const TABS = { users: "사용자", standards: "성취기준", units: "단원 구성", verbs: "K-DOT 동사 사전", methods: "평가 방법", types: "수업 유형", vague: "애매한 표현", range: "권장 범위", prompts: "AI 지시문", ai: "AI 연결", trash: "지운 설계안", logs: "사용 기록" };
const GRID = {
  verbs: { ref: "kdotVerbs", help: "‘찾는 말’은 쉼표로 나눠요. 두 말이 함께 있어야 하면 +로 이어요(예: 결론+도출). 교과를 정하면 공통보다 먼저 적용돼요.", cols: [T("verb", "동사", 14), T("forms", "찾는 말", 20), T("level", "수준", 5, { num: 1 }), T("subject", "교과", 8, { opts: ["공통", ...SUBJECTS["1~2"].slice(2), ...SUBJECTS["5~6"]] }), T("source", "출처", 9, { opts: ["주 기준", "보조 기준"] }), T("alt", "다른 수준이 되는 경우", 22), T("memo", "조정 메모", 16)], blank: { verb: "", forms: "", level: 2, subject: "공통", source: "보조 기준", example: "", alt: "", memo: "" } },
  types: { ref: "lessonTypes", help: "질문중심수업 유형 메뉴예요.", cols: [T("name", "유형", 14), T("how", "이렇게 해요", 40), T("when", "잘 어울리는 때", 26)], blank: { name: "", how: "", when: "" }, more: "rules" },
  rules: { ref: "typeRules", help: "위에서부터 차례로 맞는 규칙 2개를 추천해요. 비워 두면 ‘아무 때나’라는 뜻이에요.", cols: [T("pos", "단원 위치", 10, { opts: ["", "처음", "가운데", "평가 앞", "평가", "마지막"] }), T("kmin", "K-DOT 부터", 6, { num: 1 }), T("kmax", "까지", 6, { num: 1 }), T("method", "평가 방법", 12), T("band", "학년", 7), T("type", "추천 유형", 14), T("why", "추천 까닭", 34)], blank: { pos: "", kmin: 0, kmax: 5, method: "", band: "", type: "", why: "" } },
  vague: { ref: "vague", help: "채점기준 문장에 ‘찾는 말’이 있으면 밑줄과 함께 바꿀 말을 보여 줘요.", cols: [T("forms", "찾는 말(쉼표로)", 26), T("why", "왜 문제인가", 20), T("suggest", "바꿀 말", 22), T("example", "고친 예", 30)], blank: { label: "", forms: "", why: "", suggest: "", example: "" } },
  range: { ref: "gradeRanges", help: "평가 요소가 이 범위를 벗어나면 알려 줘요. 지금 값은 구상서의 제안(1~2학년 1~3, 3~4학년 2~4, 5~6학년 2~5)이라 학교에서 정하면 고쳐 주세요.", cols: [T("band", "학년군", 10, { opts: BANDS }), T("kmin", "K-DOT 부터", 10, { num: 1 }), T("kmax", "까지", 10, { num: 1 })], blank: { band: "1~2", kmin: 1, kmax: 5 } }
};
const STD = [["code", "코드"], ["subject", "교과"], ["band", "학년군"], ["area", "영역"], ["text", "성취기준"], ["note", "해설"], ["consider", "적용 시 고려 사항"], ["big", "핵심 아이디어"], ["know", "지식·이해"], ["skill", "과정·기능"], ["attitude", "가치·태도"], ["A", "성취수준 A"], ["B", "성취수준 B"], ["C", "성취수준 C"]];
const UNIT = [["grade", "학년"], ["semester", "학기"], ["subject", "교과"], ["publisher", "출판사"], ["no", "단원 번호"], ["title", "단원명"], ["lessons", "차시 수"], ["codes", "성취기준 코드"], ["intro", "도입 질문"], ["outline", "차시 구성"]];
const LET = { 국: "국어", 수: "수학", 사: "사회", 과: "과학", 도: "도덕", 실: "실과", 음: "음악", 미: "미술", 체: "체육", 영: "영어", 바: "바른 생활", 슬: "슬기로운 생활", 즐: "즐거운 생활" };
let rows = [], imp = null;
const isAdmin = () => X.me.role === "admin";

/* CSV 한 줄 → 성취기준·단원 (오류는 까닭과 함께) */
export function readRows(kind, table) {
  const defs = kind === "standards" ? STD : UNIT, norm = s => s.replace(/[\s·()]/g, ""), head = table[0].map(norm);
  const alias = { 성취수준: "A", 내용요소: "know", 고려사항: "consider", 성취기준해설: "note", 성취기준코드: kind === "standards" ? "code" : "codes", 단원: "title", 차시: "lessons" };
  const idx = head.map(h => defs.find(d => norm(d[1]) === h)?.[0] || alias[h] || null), out = [], bad = [], seen = new Set();
  const must = kind === "standards" ? ["code", "text"] : ["grade", "subject", "title"], miss = must.filter(m => !idx.includes(m));
  if (miss.length) return { out, bad: [{ n: 1, why: `첫 줄에 ${miss.map(m => "‘" + defs.find(d => d[0] === m)[1] + "’").join(", ")} 칸 이름이 없어요` }] };
  table.slice(1).forEach((r, i) => {
    const o = Object.fromEntries(defs.map(d => [d[0], ""])); idx.forEach((k, j) => { if (k && r[j]) o[k] = r[j]; }); const n = i + 2;
    if (kind === "standards") {
      let c = o.code.replace(/\s/g, ""); if (c && !c.startsWith("[")) c = `[${c}]`; o.code = c;
      const m = c.match(/^\[([246])([가-힣])/); if (!m) return bad.push({ n, why: `코드 모양이 달라요: ${esc(o.code || "빈칸")}` });
      if (!o.text) return bad.push({ n, why: `${c} 성취기준 문장이 비어 있어요` });
      if (seen.has(c)) return bad.push({ n, why: `${c} 코드가 두 번 나와요` }); seen.add(c);
      o.band = { 2: "1~2", 4: "3~4", 6: "5~6" }[m[1]]; o.subject = (o.subject || LET[m[2]] || "").replace(/^(바른|슬기로운|즐거운)생활$/, "$1 생활");
      if (!SUBJECTS[o.band].includes(o.subject)) return bad.push({ n, why: `${c} 교과 이름을 확인해 주세요: ${esc(o.subject || "빈칸")}` });
    } else {
      o.grade = parseInt(o.grade); if (!(o.grade >= 1 && o.grade <= 6)) return bad.push({ n, why: "학년은 1~6 숫자로 적어 주세요" });
      if (!SUBJECTS[bandOf(o.grade)].includes(o.subject)) return bad.push({ n, why: `교과 이름을 확인해 주세요: ${esc(o.subject || "빈칸")}` });
      if (!o.title) return bad.push({ n, why: "단원명이 비어 있어요" }); o.semester = parseInt(o.semester) || ""; o.lessons = parseInt(o.lessons) || "";
    }
    out.push(o);
  });
  return { out, bad };
}

export const adminView = {
  async load() {
    const t = X.ui.tab; imp = null;
    if (!isAdmin() && t !== "verbs") X.ui.tab = "verbs";
    if (t === "users") rows = await X.S.listUsers(); else if (t === "standards") rows = await X.S.allStandards(); else if (t === "units") rows = await X.S.allUnits();
    else if (t === "logs") rows = await X.S.listLogs(); else if (t === "trash") rows = (await X.S.listPlans()).filter(p => p.trashed);
    else if (GRID[t]) { rows = JSON.parse(JSON.stringify(X.ref[GRID[t].ref] || [])); X.ui.rules = JSON.parse(JSON.stringify(X.ref.typeRules || [])); }
  },
  html() {
    const t = X.ui.tab, tabs = isAdmin() ? Object.entries(TABS) : [["verbs", TABS.verbs]];
    return `<main class="admin"><h1>${isAdmin() ? "관리자" : "K-DOT 동사 사전 감수"}</h1><div class="tabs">${tabs.map(([k, n]) => `<a class="${k === t ? "on" : ""}" href="#admin/${k}">${n}</a>`).join("")}</div>${VIEW[t] ? VIEW[t]() : grid(t, rows)}</main>`;
  }
};
const cell = (g, r, i, c) => c.opts ? `<select data-act-change="cell" data-g="${g}" data-i="${i}" data-k="${c.key}" aria-label="${c.label}">${[...new Set([...c.opts, r[c.key] ?? ""])].map(o => `<option ${o === (r[c.key] ?? "") ? "selected" : ""} value="${esc(o)}">${esc(o || "아무 때나")}</option>`).join("")}</select>` : c.num ? `<input type="number" data-act-change="cell" data-g="${g}" data-i="${i}" data-k="${c.key}" value="${esc(r[c.key])}" aria-label="${c.label}">` : `<textarea rows="1" data-act-input="cell" data-g="${g}" data-i="${i}" data-k="${c.key}" aria-label="${c.label}">${esc(r[c.key])}</textarea>`;
const grid = (g, list) => { const G = GRID[g]; return `<section class="card"><p>${G.help}</p><div class="scroll"><table class="edit wide"><tr>${G.cols.map(c => `<th style="width:${c.w}em">${c.label}</th>`).join("")}<th></th></tr>${list.map((r, i) => `<tr>${G.cols.map(c => `<td>${cell(g, r, i, c)}</td>`).join("")}<td>${btn("rowDel", "지우기", `${g}|${i}`, "small")}</td></tr>`).join("")}</table></div><div class="row">${btn("rowAdd", "+ 줄 추가", g)}${btn("gridSave", "저장하기", g, "main")}</div></section>${G.more ? `<h2>수업 유형 추천 규칙</h2>${grid(G.more, X.ui.rules)}` : ""}`; };
const listOf = g => (g === "rules" ? X.ui.rules : rows);
const importer = (kind, cols, sample) => `<section class="card"><h3>엑셀(CSV)로 한꺼번에 넣기</h3><p>첫 줄은 칸 이름이에요: ${cols.map(c => c[1]).join(", ")}. ${kind === "standards" ? "코드와 성취기준만 있어도 되고, 교과와 학년군은 코드로 알아내요." : "학년, 교과, 단원명만 있어도 돼요."} 엑셀에서 표를 복사해 바로 붙여 넣어도 돼요.</p>
  <div class="row">${btn("csvSample", "빈 양식 내려받기", kind)}<label class="btn main">CSV 파일 고르기<input type="file" accept=".csv,.tsv,.txt" data-act-change="csvFile" data-kind="${kind}" hidden></label></div><textarea id="csvText" rows="3" placeholder="또는 엑셀에서 복사한 표를 여기에 붙여 넣기" aria-label="표 붙여 넣기"></textarea>${btn("csvPaste", "붙여 넣은 표 살펴보기", kind)}
  ${imp ? `<h4>미리 보기: 넣을 것 ${imp.out.length}개, 고칠 것 ${imp.bad.length}개</h4>${imp.bad.slice(0, 30).map(b => note(`${b.n}번째 줄: ${b.why}`, "bad")).join("")}<div class="scroll"><table><tr>${sample.map(k => `<th>${cols.find(c => c[0] === k)[1]}</th>`).join("")}</tr>${imp.out.slice(0, 15).map(r => `<tr>${sample.map(k => `<td>${esc(r[k])}</td>`).join("")}</tr>`).join("")}</table></div>${imp.out.length ? btn("csvSave", `${imp.out.length}개 넣기 (오류 줄은 빼고)`, kind, "main") : ""}` : ""}</section>`;
const VIEW = {
  users: () => `<section class="card"><p>처음 로그인한 선생님은 ‘승인 대기’로 들어와요. 역할과 학년을 정하면 바로 쓸 수 있어요.</p><div class="scroll"><table class="edit"><tr><th>이름</th><th>계정</th><th>맡은 일(본인이 쓴 글)</th><th>역할</th><th>학년</th></tr>${rows.sort((a, b) => (a.role === "pending" ? -1 : 0) - (b.role === "pending" ? -1 : 0)).map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${esc(u.wish)}</td><td><select data-act-change="role" data-id="${u.id}" aria-label="역할" ${u.id === X.me.uid ? "disabled" : ""}>${Object.entries(ROLES).map(([k, n]) => `<option value="${k}" ${u.role === k ? "selected" : ""}>${n}</option>`).join("")}</select></td><td>${[1, 2, 3, 4, 5, 6].map(g => `<label class="chk in"><input type="checkbox" data-act-change="ugrade" data-id="${u.id}" value="${g}" ${(u.grades || []).includes(g) ? "checked" : ""}><span>${g}</span></label>`).join("")}</td></tr>`).join("")}</table></div></section>`,
  standards: () => `${importer("standards", STD, ["code", "subject", "band", "text", "note", "A"])}<section class="card"><h3>2022 개정 성취기준 넣기</h3><p>초등 전 교과 611개의 성취기준, 해설, 적용 시 고려 사항, 핵심 아이디어, 내용 요소를 한 번에 넣어요. 이미 넣은 성취수준(A·B·C)과 직접 추가한 성취기준은 그대로 남아요.</p>${btn("stdAll", "611개 넣기", "", "main")}</section><section class="card"><h3>들어 있는 성취기준 <span class="cnt">${rows.reduce((a, r) => a + r.items.length, 0)}</span></h3>${rows.length ? rows.sort((a, b) => (a.band + a.subject).localeCompare(b.band + b.subject)).map(r => `<details><summary>${r.band}학년군 ${esc(r.subject)} – ${r.items.length}개 (해설 ${r.items.filter(i => i.note).length}, 성취수준 ${r.items.filter(i => i.A).length})</summary>${r.items.map(i => `<div class="pick"><p><b>${esc(i.code)}</b> ${esc(i.text)}</p>${btn("stdDel", "지우기", `${r.subject}|${r.band}|${i.code}`, "small")}</div>`).join("")}</details>`).join("") : note("아직 없어요.")}</section>`,
  units: () => `${importer("units", UNIT, ["grade", "semester", "subject", "title", "lessons", "intro"])}<section class="card"><h3>들어 있는 단원 <span class="cnt">${rows.reduce((a, r) => a + r.items.length, 0)}</span></h3>${rows.length ? rows.sort((a, b) => a.grade - b.grade).map(r => `<details><summary>${r.grade}학년 ${esc(r.subject)} – ${r.items.length}개 단원</summary>${r.items.map(i => `<p class="line">${esc(i.semester)}학기 ${esc(i.no)} ${esc(i.title)} (${esc(i.lessons)}차시)</p>`).join("")}</details>`).join("") : note("지도서·교과서 자료를 넣으면 1단계에서 단원을 골라 바로 채울 수 있어요.")}</section>`,
  methods: () => `<section class="card"><p>평가 방법 6가지와 방법별 입력 칸이에요. 입력 칸은 칸 이름(label), 설명(help), 필수 여부(required)를 고칠 수 있어요. 영어 이름(key)은 바꾸지 마세요.</p>${(X.ref.methods || []).map((m, i) => `<details><summary><b>${esc(m.name)}</b> ${esc(m.desc)}</summary><textarea rows="12" class="code" id="m${i}" aria-label="${esc(m.name)} 정의">${esc(JSON.stringify(m, null, 1))}</textarea>${btn("methodSave", "저장하기", i, "main")}</details>`).join("")}</section>`,
  prompts: () => `<section class="card"><p>{ } 안은 앱이 채워 넣는 값이라 지우거나 이름을 바꾸지 마세요. [출력 JSON] 모양도 그대로 두세요.</p>${(X.ref.prompts || []).map((p, i) => `<details><summary><b>${esc(p.id === "common" ? "공통" : p.id)}</b> ${esc(p.name)} <small>${esc(p.step)}</small></summary><textarea rows="16" class="code" id="p${i}" aria-label="${esc(p.name)}">${esc(p.text)}</textarea><div class="row">${btn("promptSave", "저장하기", i, "main")}${btn("promptReset", "처음 지시문으로 되돌리기", i)}</div></details>`).join("")}</section>`,
  ai: () => `<section class="card"><h3>AI 연결 <span class="st ${X.ref.settings?.[0]?.aiOn ? "approved" : ""}">${X.ref.settings?.[0]?.aiOn ? "켜짐" : "꺼짐"}</span></h3><p>Gemini 키는 Google Secret Manager에만 있고, 이 화면에서는 볼 수도 넣을 수도 없어요. 서버를 올린 뒤 아래 단추로 확인하면 모든 선생님에게 AI가 켜져요.</p><div class="row">${btn("aiTest", "연결 확인하고 켜기", "", "main")}${X.ref.settings?.[0]?.aiOn ? btn("aiOff", "AI 끄기") : ""}</div></section><section class="card"><h3>기준 자료 다시 넣기</h3><p>K-DOT 사전, 평가 방법, AI 지시문 등을 처음 상태로 되돌려요. 관리자가 고친 내용은 사라져요. 성취기준과 단원 구성은 그대로 두어요.</p>${btn("reseed", "처음 기준 자료로 되돌리기", "", "danger")}</section>`,
  trash: () => `<section class="card">${rows.length ? rows.map(p => `<div class="pick"><div><p>${p.grade}학년 ${esc(p.title)}</p><small>${esc(p.updatedBy)} · ${when(p.updatedAt)}</small></div>${btn("untrash", "되살리기", p.id, "small")}</div>`).join("") : note("지운 설계안이 없어요.")}</section>`,
  logs: () => `<section class="card"><p>AI를 쓴 기록 최근 200개예요.</p>${rows.length ? `<table><tr><th>때</th><th>누가</th><th>무엇을</th></tr>${rows.map(r => `<tr><td>${when(r.at)}</td><td>${esc(r.byName)}</td><td>${esc(r.what)}</td></tr>`).join("")}</table>` : note("아직 기록이 없어요.")}</section>`
};
async function again(msg) { await loadRef(); await adminView.load(); render(); if (msg) toast(msg); }
const table = (text, kind) => { const t = parseTable(text); if (t.length < 2) return toast("칸 이름 줄과 내용 줄이 필요해요.", true); imp = readRows(kind, t); render(); };

export const adminInputs = {
  cell: t => { const c = GRID[t.dataset.g].cols.find(k => k.key === t.dataset.k); listOf(t.dataset.g)[+t.dataset.i][c.key] = c.num ? +t.value : t.value; },
  role: async t => { try { await X.S.setUser(t.dataset.id, { role: t.value }); rows.find(u => u.id === t.dataset.id).role = t.value; toast("바꿨어요."); } catch (e) { toast(errText(e), true); } },
  ugrade: async t => { const u = rows.find(k => k.id === t.dataset.id), g = +t.value; u.grades = t.checked ? [...new Set([...(u.grades || []), g])].sort() : (u.grades || []).filter(k => k !== g); try { await X.S.setUser(u.id, { grades: u.grades }); toast("바꿨어요."); } catch (e) { toast(errText(e), true); } },
  csvFile: async t => { if (t.files[0]) table(await readText(t.files[0]), t.dataset.kind); }
};
export const adminActs = {
  rowDel: a => { const [g, i] = a.split("|"); listOf(g).splice(+i, 1); render(); },
  rowAdd: g => { listOf(g).push({ ...GRID[g].blank }); render(); },
  gridSave: async g => { const l = listOf(g); if (g === "verbs" && l.some(r => !r.verb || !r.forms || !(r.level >= 1 && r.level <= 5))) return toast("동사, 찾는 말, 수준(1~5)을 모두 채워 주세요.", true); await X.S.setRef(GRID[g].ref, l); X.ref[GRID[g].ref] = JSON.parse(JSON.stringify(l)); toast("저장했어요."); },
  csvSample: k => { const c = k === "standards" ? STD : UNIT; download(k === "standards" ? "성취기준_양식.csv" : "단원구성_양식.csv", new Blob(["\uFEFF" + c.map(x => x[1]).join(",") + "\r\n"], { type: "text/csv" })); },
  csvPaste: k => table($("#csvText").value, k),
  csvSave: async k => {
    const g = {}; for (const r of imp.out) (g[k === "standards" ? `${r.subject}|${r.band}` : `${r.grade}|${r.subject}`] ??= []).push(r); const n = imp.out.length;
    for (const [key, list] of Object.entries(g)) { const [a, b] = key.split("|"); let sd; const id = k === "standards" ? r => r.code : r => `${r.semester}|${r.publisher}|${r.title}`, m = new Map(((k === "standards" ? (sd = await X.S.getStdDoc(a, b)).items : await X.S.getUnits(+a, b)) || []).map(r => [id(r), r]));
      for (const r of list) { const old = m.get(id(r)) || {}; m.set(id(r), { ...old, ...Object.fromEntries(Object.entries(r).filter(([q, v]) => v !== "" || !(q in old))) }); }
      const all = [...m.values()].sort((x, y) => id(x).localeCompare(id(y), "ko", { numeric: true })); k === "standards" ? await X.S.setStandards(a, b, all, sd.areas) : await X.S.setUnits(+a, b, all); }
    await again(`${n}개를 넣었어요. 같은 ${k === "standards" ? "코드" : "단원"}는 새 내용으로 고쳤어요.`);
  },
  stdDel: async a => { const [s, b, c] = a.split("|"); if (await ask("성취기준 지우기", `${esc(c)}을 지울까요? 이미 만든 설계안에는 그대로 남아요.`, "지우기", true)) { const sd = await X.S.getStdDoc(s, b); await X.S.setStandards(s, b, sd.items.filter(r => r.code !== c), sd.areas); await again("지웠어요."); } },
  stdAll: async () => { toast("넣고 있어요. 잠시만 기다려 주세요."); await putStandards(X.S, await stdData()); await again("성취기준 611개를 넣었어요."); },
  methodSave: async i => { let m; try { m = JSON.parse($("#m" + i).value); if (!m.name || !Array.isArray(m.fields) || m.fields.some(f => !f.key || !f.label)) throw 0; } catch { return toast("괄호나 쉼표가 빠진 곳이 없는지 확인해 주세요.", true); } const l = [...X.ref.methods]; l[+i] = m; await X.S.setRef("methods", l); await again("저장했어요."); },
  promptSave: async i => { const l = JSON.parse(JSON.stringify(X.ref.prompts)); l[+i].text = $("#p" + i).value; if (l[+i].id !== "common" && !l[+i].text.includes("[출력 JSON]")) return toast("[출력 JSON] 부분이 빠졌어요.", true); await X.S.setRef("prompts", l); await again("저장했어요."); },
  promptReset: async i => { const l = JSON.parse(JSON.stringify(X.ref.prompts)), o = (await seed()).ref.prompts.find(p => p.id === l[+i].id); if (o && (await ask("되돌리기", "처음 지시문으로 되돌릴까요?", "되돌리기"))) { l[+i] = o; await X.S.setRef("prompts", l); await again("되돌렸어요."); } },
  aiTest: async () => { toast("확인하고 있어요…"); try { await askAI(X.S, "TEST", {}); await X.S.setRef("settings", [{ aiOn: true }]); await again("AI가 잘 연결되어 켰어요."); } catch (e) { modal("연결되지 않았어요", note(esc(errText(e)), "bad")); } },
  aiOff: async () => { await X.S.setRef("settings", [{ aiOn: false }]); await again("AI를 껐어요."); },
  reseed: async () => { if (!(await ask("기준 자료 되돌리기", "관리자가 고친 K-DOT 사전, 지시문 등이 모두 처음 상태로 돌아가요. 계속할까요?", "되돌리기", true))) return; for (const [k, v] of Object.entries((await seed()).ref)) await X.S.setRef(k, v); await again("처음 기준 자료로 되돌렸어요."); },
  untrash: async id => { const p = rows.find(r => r.id === id); await X.S.savePlan(id, { trashed: false }, p.rev); await again("되살렸어요."); }
};
