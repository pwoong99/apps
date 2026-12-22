// 설계 1~10단계 화면
import { SUBJECTS, bandOf, STATUS } from "./config.js";
import * as L from "./logic.js";
import { unitKey, unitName } from "./guide.js";
import { esc, input, area, select, check, btn, chip, field, kbadge, note, when } from "./ui.js";

const opt = (a, f) => a.map(f).join("");
const elName = (e, i) => `<span class="no">${i + 1}</span>${esc(e.text)}`;
const empty = (t, act, arg, label) => `<div class="empty"><p>${t}</p>${act ? btn(act, label, arg, "main") : ""}</div>`;
export const aiBox = (X, id, ctx, label) => {
  const key = id + "|" + (ctx || ""), busy = X.ui.busy[key], err = X.ui.err[key];
  return `<div class="ai"><button type="button" class="btn ai-btn" data-act="ai" data-arg="${key}" ${busy ? "disabled" : ""}>${busy ? "AI가 생각하고 있어요…" : label}</button><button type="button" class="link" data-act="aiManual" data-arg="${key}">다른 AI에 물어보기</button>${err ? note(esc(err), "bad") : ""}</div>`;
};
const needEls = d => (d.s2.elements.length ? "" : empty("먼저 2단계에서 평가 요소를 골라 주세요.", "go", 2, "2단계로 가기"));
const scored = d => d.s2.elements.filter(e => d.s4.map[e.id]?.mode !== "none");

export const pages = {
  /* 1. 성취기준 */
  1(X) {
    const { P, ui, me } = X, d = P.data.s1, subs = SUBJECTS[bandOf(P.grade)], grades = me.role === "head" ? me.grades : [1, 2, 3, 4, 5, 6];
    const picked = new Set(d.codes.map(c => c.code)), q = ui.q || "", pool = (ui.std || []).filter(s => !q || [s.code, s.text, s.area].join(" ").includes(q));
    const units = (ui.units || []).filter(u => !u.semester || +u.semester === +d.semester);
    return `<section class="card"><h3>수업 정보</h3><div class="grid3">
      ${field("학년", "", `<select data-act-change="setGrade" aria-label="학년">${opt(grades, g => `<option ${g === P.grade ? "selected" : ""} value="${g}">${g}학년</option>`)}</select>`)}
      ${field("학기", "", select("s1.semester", d.semester, [[1, "1학기"], [2, "2학기"]]))}
      ${field("차시 수", "", input("s1.lessons", d.lessons, { type: "number", min: 1, max: 60, label: "차시 수" }))}</div>
      ${field("교과", "여러 교과를 함께 고를 수 있어요", `<div class="chips">${opt(subs, s => chip("subject", s, d.subjects.includes(s), s))}</div>`)}
      ${field("형태", "", `<div class="chips">${["단원", "프로젝트"].map(f => chip("setV", f, d.form === f, `s1.form|${f}`)).join("")}</div>`)}
      ${units.length ? field("교과서 단원에서 고르기", "고르면 단원명·차시 수·성취기준·단원 구성이 채워지고, 지도서 자료가 단계마다 함께 나와요. 다시 누르면 빠져요", `<div class="chips">${opt(units, (u, i) => chip("unit", `${d.subjects.length > 1 ? esc(u.subject) + " " : ""}${esc(unitName(u))}`, d.guides.includes(unitKey(u)), String(ui.units.indexOf(u))))}</div>`) : ""}
      ${field(d.form === "단원" ? "단원명" : "프로젝트명", "", input("s1.unit", d.unit, { ph: d.form === "단원" ? "예) 4. 지구의 운동" : "예) 우리 마을 문제 해결단" }))}
      <details ${d.outline ? "open" : ""}><summary>교과서 단원 구성·도입 질문 (있으면 추천이 더 정확해져요)</summary>${area("s1.outline", d.outline, { rows: 3, ph: "차시별 주제, 단원 도입 질문, 출판사 등을 붙여 넣으세요" })}</details></section>
    <section class="card"><h3>고른 성취기준 <span class="cnt">${d.codes.length}</span></h3>
      ${d.codes.length ? opt(d.codes, (c, i) => `<details class="std" ${d.codes.length < 3 ? "open" : ""}><summary><b>${esc(c.code)}</b> ${esc(c.text)}</summary>
        ${[["해설", c.note], ["적용 시 고려 사항", c.consider], ["핵심 아이디어", c.big], ["지식·이해", c.know], ["과정·기능", c.skill], ["가치·태도", c.attitude], ["성취수준 A", c.A], ["성취수준 B", c.B], ["성취수준 C", c.C]].filter(x => x[1]).map(([a, b]) => `<dl><dt>${a}</dt><dd class="pre">${esc(b)}</dd></dl>`).join("") || note("해설과 성취수준 자료가 아직 없어요. 관리자 화면에서 넣거나 아래에 직접 적을 수 있어요.")}
        <details><summary>내용 고치기</summary>${[["text", "성취기준"], ["note", "해설"], ["consider", "적용 시 고려 사항"], ["big", "핵심 아이디어"], ["know", "지식·이해"], ["skill", "과정·기능"], ["attitude", "가치·태도"], ["A", "성취수준 A"], ["B", "성취수준 B"], ["C", "성취수준 C"]].map(([k, t]) => field(t, "", area(`s1.codes.${i}.${k}`, c[k], { rows: 1, label: t }))).join("")}</details>
        ${btn("dropCode", "빼기", c.code, "small")}</details>`) : note("아직 고른 성취기준이 없어요. 아래에서 골라 주세요.")}</section>
    <section class="card"><h3>성취기준 찾기</h3>
      ${!d.subjects.length ? note("교과를 먼저 고르면 그 교과의 성취기준이 나와요.") : `<input id="q" type="search" data-act-input="search" placeholder="코드나 낱말로 찾기 (예: 별자리)" value="${esc(q)}" aria-label="성취기준 찾기">
      <div class="list" id="stdlist">${stdList(pool, picked)}</div>`}
      <details><summary>목록에 없으면 직접 넣기</summary><div class="grid2">${field("코드", "", `<input id="ncode" placeholder="[6과12-03]" aria-label="성취기준 코드">`)}${field("성취기준", "", `<input id="ntext" placeholder="성취기준 원문" aria-label="성취기준 원문">`)}</div>${btn("addCode", "이 성취기준 넣기", "", "")}</details></section>`;
  },

  /* 2. 평가 요소 */
  2(X) {
    const { P, ui, ref } = X, d = P.data, els = d.s2.elements, cand = ui.cand["AI-1"] || [];
    if (!d.s1.codes.length) return empty("먼저 1단계에서 성취기준을 골라 주세요.", "go", 1, "1단계로 가기");
    const codes = d.s1.codes.map(c => c.code);
    return `${aiBox(X, "AI-1", "", "평가 요소 추천 받기")}
    ${cand.length ? `<section class="card cand"><h3>추천 평가 요소 <small>필요한 것만 골라 담으세요</small></h3>${L.CATS.map(cat => { const c = cand.filter(x => x.category === cat); return c.length ? `<h4>${cat}</h4>${opt(c, x => `<div class="pick"><div><p>${esc(x.text)} ${cat === "가치·태도" ? "" : kbadge(L.judge(x.text, d.s1.subjects, ref.kdotVerbs).level)}</p><small>근거: ${esc(x.source || "-")}</small></div>${x.used ? `<span class="done">담았어요</span>` : btn("pickEl", "담기", String(cand.indexOf(x)), "main small")}</div>`)}` : ""; }).join("")}</section>` : ""}
    <section class="card"><h3>우리가 평가할 것 <span class="cnt">${els.length}</span></h3>
      ${L.kdotNotes(P, ref).map(t => note(t, "warn")).join("")}
      ${els.length ? opt(els, (e, i) => elCard(X, e, i, codes)) : note("추천을 받거나 아래에서 직접 추가하세요. 보통 2~3개면 충분해요.")}
      <div class="row">${L.CATS.map(c => btn("addEl", `+ ${c}`, c)).join("")}</div></section>`;
  },

  /* 3. 핵심 질문 */
  3(X) {
    const { P, ui, ref } = X, d = P.data, s = d.s3, c = ui.cand["AI-3"];
    const n = needEls(d); if (n) return n;
    return `<section class="card"><h3>우리 단원의 핵심 질문</h3>${area("s3.question", s.question, { rows: 2, ph: "예) 지구의 공전은 계절마다 보이는 별자리를 어떻게 바꿀까?", cls: "big", label: "핵심 질문" })}
      ${field("이 질문과 이어지는 평가 요소", "", opt(d.s2.elements, (e, i) => `<label class="chk"><input type="checkbox" data-act-change="linkQ" data-arg="${e.id}" ${s.links.includes(e.id) ? "checked" : ""}><span>${elName(e, i)}</span></label>`))}
      ${field("단원 중간에 쓸 작은 질문", "", input("s3.subs.0", s.subs[0], { ph: "작은 질문 1" }) + input("s3.subs.1", s.subs[1], { ph: "작은 질문 2" }))}</section>
    ${aiBox(X, "AI-3", "", s.question.trim() ? "내 질문 점검하고 다른 후보도 보기" : "핵심 질문 추천 받기")}
    ${c?.teacher_check?.length && ui.checkedQ === s.question ? `<section class="card cand"><h3>내 질문 점검</h3>${opt(c.teacher_check, t => `<p class="line ${t.ok ? "ok" : "no"}"><b>${esc(t.criterion)}</b> ${t.ok ? "좋아요" : "고쳐 보세요"} ${t.tip ? "– " + esc(t.tip) : ""}</p>`)}</section>` : ""}
    ${c ? `<section class="card cand"><h3>핵심 질문 후보</h3>${opt(c.questions, (q, i) => `<div class="pick"><div><p class="bigq">${esc(q.text)}</p><small>${esc(q.why || "")}</small><small>이어지는 평가 요소: ${esc((q.links || []).join(", "))}</small><small>작은 질문: ${esc((q.sub_questions || []).join(" / "))}</small></div>${btn("useQ", "이 질문 쓰기", String(i), "main small")}</div>`)}</section>` : ""}
    <section class="card"><h3>좋은 핵심 질문인지 살펴보기</h3>${opt(ref.questionCriteria || [], (q, i) => check(`s3.check.${i}`, s.check[i], `<b>${esc(q.name)}</b> ${esc(q.tip)}`))}</section>`;
  },

  /* 4. 평가 방법 */
  4(X) {
    const { P, ref } = X, d = P.data, n = needEls(d); if (n) return n;
    const used = {}; d.s2.elements.forEach(e => { const m = d.s4.map[e.id]?.main; if (m) used[m] = (used[m] || 0) + 1; });
    return `<details class="card" ><summary><b>평가 방법 6가지 살펴보기</b></summary>${opt(ref.methods, m => `<dl><dt>${m.name}</dt><dd>${esc(m.desc)}<br><small>주로 K-DOT ${m.kmin}~${m.kmax} · ${esc(m.time)} · 볼 것: ${esc(m.look)}</small></dd></dl>`)}</details>
    ${opt(d.s2.elements, (e, i) => { const m = d.s4.map[e.id] || {}, rec = L.recommendMethods(e, ref), b = `s4.map.${e.id}`, mm = ref.methods.find(x => x.name === m.main);
      return `<section class="card"><h3>${elName(e, i)} ${e.cat === "가치·태도" ? "" : kbadge(e.kdot)}</h3>
        ${field("주 방법", rec.length ? `추천: ${rec.map(r => `${r.name}(‘${r.v[0]}’)`).join(", ")}` : "", `<div class="chips">${opt(ref.methods, x => chip("method", x.name + (rec.some(r => r.name === x.name) ? " ·추천" : ""), m.main === x.name, `${e.id}|main|${x.name}`))}</div>`)}
        ${mm ? note(`${esc(mm.desc)} 꼭 만들 것: ${esc(mm.must)}.`) : ""}
        ${mm && e.kdot && (e.kdot < mm.kmin || e.kdot > mm.kmax) ? note(`${mm.name}은(는) 주로 K-DOT ${mm.kmin}~${mm.kmax}에 써요. 이 평가 요소(K-DOT ${e.kdot})에 맞는지 살펴보세요.`, "warn") : ""}
        ${field("보조 방법", "없어도 돼요", `<div class="chips">${opt(ref.methods.filter(x => x.name !== m.main), x => chip("method", x.name, m.sub === x.name, `${e.id}|sub|${x.name}`))}</div>`)}
        <div class="grid3">${field("채점 방식", "", select(b + ".mode", m.mode || "", [["", "고르기"], ...Object.entries(L.MODES), ["none", "관찰만 (점수화 안 함)"]]))}
        ${field("평가 시점", "", input(b + ".when", m.when || "", { ph: "예) 8~9차시" }))}
        ${field("시간(분)", "", input(b + ".minutes", m.minutes || "", { type: "number", min: 0, label: "시간" }))}
        ${m.mode === "score" ? field("배점", "정수로", input(b + ".points", m.points || "", { type: "number", min: 1, max: 20, label: "배점" })) : ""}</div></section>`; })}
    ${Object.keys(used).length === 1 && Object.values(used)[0] > 2 ? note("평가 방법이 한 가지로 몰려 있어요. 다른 방법도 섞어 볼까요?", "warn") : ""}`;
  },

  /* 5. 평가 문항 */
  5(X) {
    const { P, ref, ui } = X, d = P.data, n = needEls(d); if (n) return n;
    const list = scored(d), miss = list.filter(e => !d.s4.map[e.id]?.main);
    if (miss.length) return empty("평가 방법을 정하지 않은 평가 요소가 있어요.", "go", 4, "4단계로 가기");
    return opt(list, (e, i) => { const m = d.s4.map[e.id], M = ref.methods.find(x => x.name === m.main), it = d.s5.items[e.id] || {}, b = `s5.items.${e.id}`, c = ui.cand["AI-4|" + e.id];
      const text = Object.values(it.fields || {}).join(" "), j = L.judge(text, d.s1.subjects, ref.kdotVerbs);
      return `<section class="card"><h3>${elName(e, d.s2.elements.indexOf(e))} ${kbadge(e.kdot)} <span class="tag">${esc(m.main)}</span></h3>
      ${aiBox(X, "AI-4", e.id, "문항 초안 만들기")}
      ${opt(M.fields, f => { const sug = c?.fields?.[f.label] ?? c?.fields?.[f.key]; return field(f.label + (f.required ? "" : " (선택)"), esc(f.help), area(`${b}.fields.${f.key}`, it.fields?.[f.key] || "", { rows: 2, label: f.label }) + (sug ? `<div class="sug"><p>${esc(typeof sug === "string" ? sug : JSON.stringify(sug))}</p>${btn("useField", "받아들이기", `${e.id}|${f.key}`, "main small")}</div>` : "")); })}
      ${c?.kdot_match ? note("AI가 본 사고 수준: " + esc(c.kdot_match), /^맞음/.test(c.kdot_match) ? "" : "warn") : ""}
      ${text.trim() && j.level && e.kdot && j.level < e.kdot ? note(`문항의 동사는 K-DOT ${j.level}로 보여요. 평가 요소(K-DOT ${e.kdot})만큼 생각하게 하는지 살펴보세요.`, "warn") : ""}
      ${M.write ? note("생각 쓰기를 함께 두세요: " + esc(M.write)) : ""}
      <details ${it.intent || it.source ? "open" : ""}><summary>평가 의도와 자료 출처</summary>${field("평가 의도·유의 사항", "", area(b + ".intent", it.intent || "", { rows: 2, label: "평가 의도" }))}${field("자료 출처", "직접 만들었으면 ‘자체 제작’", input(b + ".source", it.source || "", { label: "자료 출처" }))}
      ${c?.materials?.length ? note("자료 찾을 곳: " + c.materials.map(k => esc(`${k.desc} → ${k.where}`)).join(" / ")) : ""}</details></section>`; }) + `<details class="card"><summary><b>문항 점검 8가지</b></summary>${opt(ref.itemChecklist || [], (c, i) => check(`s5.check.${i}`, d.s5.check?.[i], esc(c.text)))}</details>`;
  },

  /* 6. 채점기준 */
  6(X) {
    const { P, ui, ref } = X, d = P.data, n = needEls(d); if (n) return n;
    const list = scored(d); if (!list.length) return empty("채점할 평가 요소가 없어요.", "go", 4, "4단계로 가기");
    const cur = list.find(e => e.id === ui.el6) || list[0], x = d.s6.items[cur.id], b = `s6.items.${cur.id}`, c = ui.cand["AI-5|" + cur.id], m = d.s4.map[cur.id] || {};
    const mode = m.mode || "ABC", V = t => vagueView(t, ref.vague);
    let h = `<div class="tabs" role="tablist">${opt(list, e => { const y = d.s6.items[e.id], ok = y?.confirmed && y.confirmed === L.rubricHash(y); return `<button type="button" role="tab" aria-selected="${e === cur}" class="${e === cur ? "on" : ""}" data-act="tab6" data-arg="${e.id}">평가 요소 ${d.s2.elements.indexOf(e) + 1}${ok ? " · 확정" : ""}</button>`; })}</div>
    <section class="card"><h3>${elName(cur, d.s2.elements.indexOf(cur))}</h3><p class="sub">${esc(L.MODES[mode] || mode)}${mode === "score" ? ` · ${m.points || "?"}점` : ""} ${btn("go", "채점 방식 바꾸기", 4, "small")}</p>${aiBox(X, "AI-5", cur.id, x?.checks?.length ? "내 기준 점검하고 새 초안 보기" : "채점기준 초안 만들기")}
    ${!x?.checks?.length ? btn("start6", "직접 만들기", cur.id) : ""}</section>`;
    if (c) h += `<section class="card cand"><h3>AI 초안</h3><ul>${opt(c.checks, k => `<li>${V(k.text)}</li>`)}</ul><table><tr><th>판정</th><th>기준</th></tr>${opt(c.rule || [], r => `<tr><td>${esc(r.level)}</td><td>${esc(r.condition)}</td></tr>`)}</table>
      ${c.vague?.length ? `<h4>내 기준에서 찾은 애매한 말</h4>${opt(c.vague, v => `<p class="line">‘${esc(v.phrase)}’ → ${esc(v.suggest)}</p>`)}` : ""}
      <small>경계 예시 ${(c.borderline || []).length}개, 예시 답안 ${(c.samples || []).length}개도 함께 들어와요.</small><div class="row">${btn("use5", x?.checks?.length ? "지금 기준을 이 초안으로 바꾸기" : "이 초안으로 시작하기", cur.id, "main")}</div></section>`;
    if (!x?.checks?.length) return h;
    const probs = L.rubricProblems(x), hash = L.rubricHash(x), okd = x.confirmed === hash;
    h += `<section class="card"><h3>체크 항목 <small>답안에서 ‘있다/없다’로 볼 수 있게</small></h3>
      ${opt(x.checks, (k, i) => `<div class="ck"><span class="no">C${i + 1}</span><div>${area(`${b}.checks.${i}.text`, k.text, { rows: 1, label: `체크 항목 ${i + 1}` })}<div class="vg" data-vague="${b}.checks.${i}.text">${V(k.text)}</div></div>${btn("del6", "지우기", `${cur.id}|checks|${i}`, "small")}</div>`)}
      ${x.checks.length < 4 ? btn("add6", "+ 체크 항목", `${cur.id}|checks`) : ""}
      <h3>판정 규칙 <small>있는 항목 수로 정해요</small></h3><table class="edit"><tr><th>${mode === "score" ? "점수" : "수준"}</th><th>있는 항목 수(최소)</th><th>설명</th><th></th></tr>
      ${opt(x.rule, (r, i) => `<tr><td>${input(`${b}.rule.${i}.level`, r.level, { label: "수준", re: 1 })}</td><td>${input(`${b}.rule.${i}.min`, r.min, { type: "number", min: 0, max: 4, label: "최소 개수", re: 1 })}</td><td>${area(`${b}.rule.${i}.condition`, r.condition, { rows: 1, label: "설명" })}</td><td>${btn("del6", "지우기", `${cur.id}|rule|${i}`, "small")}</td></tr>`)}</table>
      <div class="row">${btn("add6", "+ 줄 추가", `${cur.id}|rule`)}${btn("autoRule", "항목 수에 맞춰 다시 만들기", cur.id)}</div>
      ${probs.map(p => note(esc(p), "warn")).join("")}
      <h3>경계 예시 <small>두 수준 사이에 걸치는 답</small></h3>
      ${opt(x.borderline, (k, i) => `<div class="box">${area(`${b}.borderline.${i}.answer`, k.answer, { rows: 1, ph: "걸치는 답" })}<div class="grid2">${input(`${b}.borderline.${i}.judge`, k.judge, { ph: "판정 (예: B)" })}${input(`${b}.borderline.${i}.why`, k.why, { ph: "그렇게 판정한 까닭" })}</div>${btn("del6", "지우기", `${cur.id}|borderline|${i}`, "small")}</div>`)}${btn("add6", "+ 경계 예시", `${cur.id}|borderline`)}</section>
    <section class="card"><h3>시범 채점용 가상 답안 <small>4~6개</small></h3>${note("선생님이 지어낸 답안만 쓰세요. 실제 학생의 답안이나 이름은 넣지 않아요.", "warn")}
      ${opt(x.samples, (k, i) => `<div class="ck"><span class="no">${i + 1}</span><div>${area(`${b}.samples.${i}.answer`, k.answer, { rows: 2, label: `답안 ${i + 1}` })}${input(`${b}.samples.${i}.level`, k.level, { ph: "생각한 수준 (선택)" })}</div>${btn("del6", "지우기", `${cur.id}|samples|${i}`, "small")}</div>`)}
      <div class="row">${x.samples.length < 6 ? btn("add6", "+ 답안", `${cur.id}|samples`) : ""}${x.samples.length < 6 && !x.samples.some(s => !s.answer.trim()) ? btn("blank6", "+ 무응답 답안", cur.id) : ""}</div></section>`;
    return h + trial(X, cur, x, hash, okd, probs) + `<details class="card"><summary><b>채점기준표 점검 11가지</b></summary>${opt(ref.rubricChecklist || [], (k, i) => check(`s6.check.${i}`, d.s6.check?.[i], esc(k.text)))}</details>`;
  },

  /* 7. 학습 경험 */
  7(X) {
    const { P, ref, ui } = X, d = P.data, s = d.s7, n = needEls(d); if (n) return n;
    const ls = L.numberLessons(s.lessons), c = ui.cand["AI-7"];
    return `<section class="card"><p>평가 과제를 해내려면 학생이 무엇을 미리 해 봐야 하는지 찾고, 평가 차시에서 거꾸로 흐름을 짜요.</p>${field("평가 차시", "미리 정했으면 적어 주세요", `<input id="starNo" value="${esc(ui.starNo ?? ls.filter(l => l.star).map(l => l.label).join(", "))}" data-act-input="starNo" placeholder="예) 8~9" aria-label="평가 차시">`)}${aiBox(X, "AI-7", "", "학습 경험 분석하고 차시 흐름 받기")}${!s.lessons.length ? btn("blank7", `빈 ${d.s1.lessons}차시로 직접 짜기`) : ""}</section>
    ${c ? `<section class="card cand"><h3>AI 초안</h3><h4>미리 필요한 경험</h4><ul>${opt(c.experiences || [], e => `<li><b>${esc(e.lesson)}차시</b> ${esc(e.what)} – ${esc(e.why)}</li>`)}</ul><h4>차시 흐름</h4><table><tr><th>차시</th><th>탐구 질문</th><th>활동</th></tr>${opt(c.lessons, l => `<tr><td>${esc(l.no)}${l.star ? " ★" : ""}</td><td>${esc(l.question)}</td><td>[${esc((l.types || []).join(", "))}] ${esc(l.activity)}</td></tr>`)}</table><div class="row">${btn("use7", s.lessons.length ? "지금 흐름을 이 초안으로 바꾸기" : "이 초안으로 시작하기", "", "main")}</div></section>` : ""}
    <section class="card"><h3>평가에 필요한 학습 경험</h3>${s.experiences.length ? `<table class="edit exp"><tr><th>미리 해 볼 경험</th><th>필요한 까닭</th><th>넣을 차시</th><th></th></tr>${opt(s.experiences, (e, i) => `<tr><td>${area(`s7.experiences.${i}.what`, e.what, { rows: 1, label: "경험" })}</td><td>${area(`s7.experiences.${i}.why`, e.why, { rows: 1, label: "까닭" })}</td><td>${input(`s7.experiences.${i}.lesson`, e.lesson, { type: "number", min: 1, label: "차시" })}</td><td>${btn("delExp", "지우기", String(i), "small")}</td></tr>`)}</table>` : note("‘이 평가를 잘하려면 무엇을 먼저 해 봐야 할까?’를 적어 보세요.")}${btn("addExp", "+ 경험")}</section>
    ${ls.length ? `<section class="card"><h3>차시 흐름</h3><p class="sub">줄 왼쪽을 끌어 옮기거나 위·아래 단추를 쓰세요. ★는 평가 차시예요.</p><div id="lessons">${opt(ls, (l, i) => lesson(X, l, i, ls.length))}</div>${btn("addLesson", "+ 차시")}</section>` : ""}`;
  },

  /* 8. 평가 장면 */
  8(X) {
    const { P } = X, d = P.data, ls = L.numberLessons(d.s7.lessons), open = L.openScenes(d.s7.lessons);
    if (!ls.length) return empty("먼저 7단계에서 차시 흐름을 짜 주세요.", "go", 7, "7단계로 가기");
    return `<section class="card"><h3>평가 차시 고르기</h3><div class="chips">${opt(ls, (l, i) => chip("star", `${l.star ? "★ " : ""}${l.label}차시`, l.star, String(i)))}</div>${note("평가 차시와 바로 앞뒤 차시만 단계 칸이 열려요. 나머지 차시는 공통 뼈대 3가지만 지키면 돼요.")}</section>
    ${ls.filter(l => open.has(l.id)).map(l => { const s = d.s8.scenes[l.id] || {}, b = `s8.scenes.${l.id}`, tot = L.THINK.reduce((a, [k, , m]) => a + (+(s.steps?.[k]?.min ?? m * l.span) || 0), 0);
      return `<section class="card ${l.star ? "star" : ""}"><h3>${l.star ? "★ " : ""}${l.label}차시 <small>${esc(l.question || "")}</small></h3>
      ${field("수업 의도", "학생이 어떤 과정을 거치며 평가 과제를 해내나요?", area(b + ".intent", s.intent || "", { rows: 2, label: "수업 의도" }))}
      ${L.THINK.map(([k, t, m]) => { const q = s.steps?.[k] || {}, p = `${b}.steps.${k}`; return `<div class="think"><div class="tk"><b>${k}</b><span>${t}</span>${input(p + ".min", q.min ?? m * l.span, { type: "number", min: 0, label: "분", re: 1 })}<small>분</small></div><div class="grid2">${field("교사 발문", "", area(p + ".teacher", q.teacher || "", { label: "교사 발문" }))}${field("학생 활동", "", area(p + ".student", q.student || "", { label: "학생 활동" }))}${field("수업 중 평가 장면", "", area(p + ".scene", q.scene || "", { label: "평가 장면" }))}${field("지원·피드백", "", area(p + ".support", q.support || "", { label: "지원 방법" }))}</div></div>`; }).join("")}
      ${note(`모두 ${tot}분 / ${40 * l.span}분`, tot === 40 * l.span ? "" : "warn")}</section>`; }).join("") || note("★을 붙이면 단계 칸이 열려요.")}`;
  },

  /* 9. 예상 반응과 피드백 */
  9(X) {
    const { P, ui, ref } = X, d = P.data, n = needEls(d); if (n) return n;
    const ls = L.numberLessons(d.s7.lessons), list = scored(d);
    return opt(list, e => { const it = d.s9.items[e.id] || {}, c = ui.cand["AI-8|" + e.id], b = `s9.items.${e.id}`, at = ls.filter(l => (l.els || []).includes(e.id)).map(l => l.label + "차시").join(", ");
      return `<section class="card"><h3>${elName(e, d.s2.elements.indexOf(e))}</h3>${field("평가 장면", at ? `이 평가 요소를 확인하는 차시: ${at}` : "", area(b + ".scene", it.scene || "", { rows: 1, ph: "예) 관측 자료를 비교해 공통점을 활동지에 쓰는 장면" }))}
      ${aiBox(X, "AI-8", e.id, "예상 반응과 피드백 받기")}
      ${L.BRANCH.map(([k, t]) => { const r = it[k] || {}, p = `${b}.${k}`, g = c?.[k], bad = fbWarn(r);
        return `<div class="branch ${k}"><h4>${t}</h4>${g ? `<div class="sug"><p><b>예상 반응</b> ${esc(g.example)}${g.misconception ? `<br><b>오개념</b> ${esc(g.misconception)}` : ""}<br><b>교사 말</b> ${esc(g.say)}<br><b>도움 질문</b> ${esc(g.question)}<br><b>다음 행동</b> ${esc(g.next)}</p>${btn("use8", "가져오기", `${e.id}|${k}`, "main small")}</div>` : ""}
        ${field("예상 반응", "", area(p + ".example", r.example || "", { rows: 1, label: t + " 예상 반응" }))}${k === "mis" ? field("어떤 오개념인가요?", "", area(p + ".misconception", r.misconception || "", { rows: 1, label: "오개념" })) : ""}
        <div class="grid3">${field("교사가 할 말", "", area(p + ".say", r.say || "", { label: "교사 말" }))}${field("도움 질문", "", area(p + ".question", r.question || "", { label: "도움 질문" }))}${field("학생의 다음 행동", "", area(p + ".next", r.next || "", { label: "다음 행동" }))}</div>
        ${bad ? note(bad, "warn") : ""}<div class="row">${r.say ? btn("bankAdd", "문장 은행에 저장", `${e.id}|${k}`, "small") : ""}${btn("bankOpen", "문장 은행에서 찾기", `${e.id}|${k}`, "small")}</div></div>`; }).join("")}</section>`; });
  },

  /* 10. 점검·검토·출력 */
  10(X) {
    const { P, ref, me, ui } = X, d = P.data, r = L.autoCheck(P, ref), bad = r.filter(x => !x.ok), rev = me.role !== "head", open = (ui.comments || []).filter(c => !c.done).length;
    return `<section class="card"><h3>자동 점검 <small>${bad.length ? `보완할 것 ${bad.length}개` : "모두 적합해요"}</small></h3>${opt(bad, x => `<div class="res no"><span>보완 필요</span><div><b>${x.name}</b><ul>${opt(x.list, t => `<li>${esc(t)}</li>`)}</ul></div>${btn("go", `${x.step}단계로`, x.step, "small")}</div>`)}${bad.length < r.length ? `<details class="oks" ${bad.length ? "" : "open"}><summary>적합한 것 ${r.length - bad.length}개 보기</summary>${opt(r.filter(x => x.ok), x => `<div class="res ok"><span>적합</span><div><b>${x.name}</b><p>${esc(x.why)}</p></div></div>`)}</details>` : ""}</section>
    <section class="card"><h3>스스로 점검</h3>${opt(ref.selfChecklist || [], (c, i) => check(`s10.self.${i}`, d.s10.self[i], `<b>${esc(c.group)}</b> ${esc(c.text)}`))}</section>
    <section class="card"><h3>성찰하며 이어 가기 <small>선택</small></h3>${field("학생 성찰 질문", "", area("s10.reflectQ", d.s10.reflectQ, { rows: 1, ph: "예) 처음 생각과 무엇이 달라졌나요?" }))}${field("다음 설계에 반영할 것", "", area("s10.next", d.s10.next, { rows: 1, label: "다음 설계에 반영할 것" }))}</section>
    <section class="card"><h3>검토 <span class="st ${P.status}">${STATUS[P.status]}</span></h3>
      ${P.reviewedBy ? note(`${esc(P.reviewedBy)} 선생님이 ${when(P.reviewedAt)}에 ${P.status === "approved" ? "승인" : "검토"}했어요.`) : ""}${open ? note(`아직 확인하지 않은 의견이 ${open}개 있어요. 단계마다 오른쪽 ‘검토 의견’에서 볼 수 있어요.`, "warn") : ""}
      <div class="row">${me.role !== "reviewer" && ["draft", "revise"].includes(P.status) ? btn("request", "검토 요청하기", "", "main") : ""}${me.role !== "reviewer" && ["requested", "approved"].includes(P.status) ? btn("reopen", "다시 고치기") : ""}
      ${rev && ["requested", "approved"].includes(P.status) ? (P.status === "requested" ? btn("review", "승인하기", "approved", "main") : "") + btn("review", "보완 요청하기", "revise") : ""}</div></section>
    <section class="card"><h3>내려받기</h3><div class="row">${btn("hwpx", "한글 파일 – 전체 양식", "full", "main")}${btn("hwpx", "한글 파일 – 한 장 요약", "one", "main")}${btn("pdf", "PDF·인쇄 – 전체 양식", "full")}${btn("pdf", "PDF·인쇄 – 한 장 요약", "one")}</div>${note("PDF는 인쇄 창에서 ‘PDF로 저장’을 고르면 돼요.")}</section>`;
  }
};

export function stdList(pool, picked) {
  return pool.length ? opt(pool.slice(0, 80), s => `<div class="pick"><div><p><b>${esc(s.code)}</b> ${esc(s.text)}</p><small>${esc([s.subject, s.area].filter(Boolean).join(" · "))}</small></div>${picked.has(s.code) ? `<span class="done">골랐어요</span>` : btn("pickCode", "고르기", s.code, "main small")}</div>`) : note("찾는 성취기준이 없어요. 관리자가 자료를 넣기 전이라면 아래에서 직접 넣을 수 있어요.");
}
function elCard(X, e, i, codes) {
  const { ref, ui, P } = X, b = `s2.elements.${i}`, att = e.cat === "가치·태도", busy = ui.busy["AI-2|" + e.id], lv = n => (ref.kdotLevels || []).find(k => k.level === n), up = e.up, down = e.down;
  return `<div class="el"><div class="elh"><span class="no">${i + 1}</span><span class="tag">${e.cat}</span>${select(b + ".code", e.code || "", [["", "성취기준 고르기"], ...codes], { label: "이어진 성취기준" })}<span class="sp"></span>${btn("delEl", "빼기", e.id, "small")}</div>
    ${area(b + ".text", e.text, { rows: 1, ph: "무엇을 ~하기", cls: "big", label: "평가 요소" })}
    ${att ? note("가치·태도는 수업 중 관찰로 확인하고, 사고 수준은 붙이지 않아도 돼요.") : `<div class="kd"><div class="ks">${[1, 2, 3, 4, 5].map(k => `<button type="button" class="kbtn k${k} ${e.kdot === k ? "on" : ""}" aria-pressed="${e.kdot === k}" data-act="setK" data-arg="${e.id}|${k}" title="${esc(lv(k)?.func || "")}">${k}</button>`).join("")}</div><p>${busy ? "AI가 사고 수준을 살펴보고 있어요…" : esc(e.reason || "문장을 쓰면 동사를 보고 자동으로 정해요.")}</p>${btn("judge", "다시 판정", e.id, "small")}</div>${aiBox(X, "AI-2", e.id, "AI에게 수준 물어보기")}
    ${up || down ? `<div class="updown">${up ? `<div><small>한 단계 위 (K-DOT ${up.level})</small><p>${esc(up.text)}</p>${btn("useLv", "이 문장으로", `${e.id}|up`, "small")}</div>` : ""}${down ? `<div><small>한 단계 아래 (K-DOT ${down.level})</small><p>${esc(down.text)}</p>${btn("useLv", "이 문장으로", `${e.id}|down`, "small")}</div>` : ""}</div>` : ""}`}
    <details ${e.goal ? "open" : ""}><summary>배움 목표 (선택)</summary>${input(b + ".goal", e.goal || "", { ph: "예) 관측 자료를 비교해 위치 변화의 규칙성 찾기" })}</details></div>`;
}
export function vagueView(text, list) {
  const v = L.findVague(text, list); if (!v.length) return esc(text);
  let out = "", at = 0; for (const x of v) { out += esc(text.slice(at, x.at)) + `<u title="${esc(x.why)}">${esc(text.slice(x.at, x.at + x.len))}</u>`; at = x.at + x.len; }
  const seen = new Set();
  return out + esc(text.slice(at)) + v.filter(x => !seen.has(x.word) && seen.add(x.word)).map(x => `<small class="vs">‘${esc(x.word)}’ → ${esc(x.suggest)}. 예: ${esc(x.example)}</small>`).join("");
}
function fbWarn(r) {
  const t = [r.say, r.question, r.next].join(" ");
  if (/(^|\s)너는 왜|^왜 이렇게/.test(t)) return "‘너는 왜’보다 ‘이 답에는 ~가 빠져 있어요’처럼 답을 주어로 써 보세요.";
  if (/\d+점|[ABC]등급|만점/.test(t)) return "점수나 등급은 피드백 문장과 따로 알려 주세요.";
  return "";
}
function lesson(X, l, i, n) {
  const { P, ref } = X, d = P.data, b = `s7.lessons.${i}`, rec = L.recommendTypes(P, i, ref);
  return `<div class="les ${l.star ? "star" : ""}" data-les="${i}"><div class="grip" draggable="${!X.ro}" title="끌어서 옮기기"><b>${l.label}</b><small>차시</small></div><div class="lb">
    <div class="row tight">${chip("star", "★ 평가 차시", l.star, String(i))}${i ? btn("mv", "위로", `${i}|-1`, "small") : ""}${i < n - 1 ? btn("mv", "아래로", `${i}|1`, "small") : ""}${i < n - 1 ? btn("merge", "다음과 합치기", String(i), "small") : ""}${btn("split", "나누기", String(i), "small")}${btn("delLes", "지우기", String(i), "small")}</div>
    <div class="grid2">${field("탐구 질문", "", area(b + ".question", l.question, { rows: 1, label: "탐구 질문" }))}${field("주요 활동", "", area(b + ".activity", l.activity, { rows: 1, label: "주요 활동" }))}</div>
    ${field("질문중심수업 유형", l.typeReason ? esc(l.typeReason) : rec.map(r => `${r.type}: ${esc(r.why)}`).join(" / "), `<div class="chips">${opt(ref.lessonTypes, t => chip("ltype", t.name + (rec.some(r => r.type === t.name) ? " ·추천" : ""), (l.types || []).includes(t.name), `${i}|${t.name}`, `title="${esc(t.how)}"`))}</div>`)}
    ${field("수업 중 확인할 내용", "", area(b + ".formative", l.formative, { rows: 1, label: "수업 중 확인할 내용" }))}
    ${field("확인하는 평가 요소", "", `<div class="chips">${opt(d.s2.elements, (e, k) => chip("lel", `평가 요소 ${k + 1}`, (l.els || []).includes(e.id), `${i}|${e.id}`, `title="${esc(e.text)}"`))}</div>`)}
    <div class="frame"><b>공통 뼈대</b>${["a", "b", "c"].map((k, j) => check(`${b}.frame.${k}`, l.frame?.[k], esc(ref.frames[j]?.text || ""))).join("")}</div></div></div>`;
}
/* 시범 채점 */
function trial(X, e, x, hash, okd, probs) {
  const { ui, me } = X, uidv = me.uid, all = (ui.grades || []).filter(g => g.el === e.id), cur = all.filter(g => g.hash === hash), g = ui.grading;
  const ready = x.checks.filter(c => c.text.trim()).length >= 2 && x.samples.length >= 3 && !probs.length;
  if (g && g.el === e.id) return `<section class="card trial"><h3>${esc(g.name || "내")} 채점 <small>기준 문장만 보고 판단하세요</small></h3>${g.second ? field("채점하는 선생님", "", `<input id="gname" value="${esc(g.name)}" data-act-input="gname" placeholder="예) 2반 선생님" aria-label="채점하는 선생님">`) : ""}
    ${opt(x.samples, (s, i) => { const n = x.checks.filter(c => g.marks[s.id]?.[c.id] === true).length, full = x.checks.every(c => g.marks[s.id]?.[c.id] != null); return `<div class="box"><p class="ans"><span class="no">${i + 1}</span>${esc(s.answer) || "<i>(무응답)</i>"}</p>${opt(x.checks, (c, k) => `<div class="mk"><span>C${k + 1}. ${esc(c.text)}</span>${chip("mark", "있다", g.marks[s.id]?.[c.id] === true, `${s.id}|${c.id}|1`)}${chip("mark", "없다", g.marks[s.id]?.[c.id] === false, `${s.id}|${c.id}|0`)}</div>`)}${full ? `<p class="lv">판정: <b>${esc(L.levelOf(x.rule, n))}</b></p>` : ""}</div>`; })}
    <div class="row">${btn("gradeSave", "채점 마치기", "", "main")}${btn("gradeCancel", "그만두기")}</div></section>`;
  const mine = cur.find(k => k.id === `${e.id}_${uidv}`), latestAI = cur.filter(k => k.ai).sort((a, b) => b.at - a.at)[0], teachers = cur.filter(k => !k.ai), graders = [...teachers, ...(latestAI ? [latestAI] : [])];
  let h = `<section class="card trial"><h3>시범 채점 <small>교사 2명과 AI의 결과를 견줘요</small></h3>${okd ? note(`이 채점기준은 확정되었어요. (일치율 ${x.confirmedRate}%) 고치면 다시 시범 채점을 해 주세요.`, "good") : x.confirmed ? note("확정한 뒤에 기준이 바뀌었어요. 다시 시범 채점을 해 보세요.", "warn") : ""}${!cur.length && all.length ? note("기준이나 답안을 고쳐서 이전 채점은 비교에서 빠졌어요.") : ""}`;
  if (!ready) return h + note("체크 항목 2개 이상, 가상 답안 3개 이상을 넣고 위의 주황색 안내를 모두 해결하면 시작할 수 있어요.") + "</section>";
  h += `<div class="row">${btn("gradeMe", mine ? "내 채점 다시 하기" : "내가 채점하기", e.id, mine ? "" : "main")}${btn("gradeTwo", "이 화면에서 다른 선생님이 채점하기", e.id)}${btn("gradeReload", "다른 기기의 채점 불러오기")}</div>${aiBox(X, "AI-6", e.id, latestAI ? "AI 다시 채점하기" : "AI도 채점하기")}`;
  if (!mine && graders.length) return h + note(`${graders.map(k => esc(k.name)).join(", ")}의 채점이 있어요. 내 채점을 마치면 함께 보여요.`) + "</section>";
  if (graders.length < 2) return h + note("두 사람(또는 나와 AI)의 채점이 모이면 결과를 견줘 보여 줘요.") + "</section>";
  const r = L.compareTrial(x, graders), pass = r.rate >= 80 && !Object.keys(r.bad).length, near = r.rate >= 80, show = v => (v === true ? "있다" : v === false ? "없다" : "어려움");
  h += `<div class="rate ${near ? "ok" : "no"}"><b>${r.rate}%</b><span>일치율 (${graders.length}명, ${r.total}곳 비교)</span></div>
    <div class="scroll"><table class="cmp"><tr><th>답안</th><th>체크 항목</th>${opt(graders, k => `<th>${esc(k.name)}</th>`)}</tr>${opt(x.samples, (s, i) => x.checks.map((c, k) => `<tr class="${r.cells[s.id + "|" + c.id] ? "" : "diff"}">${k ? "" : `<td rowspan="${x.checks.length + 1}" title="${esc(s.answer)}">${i + 1}</td>`}<td>C${k + 1}</td>${opt(graders, q => `<td>${show(q.marks[s.id]?.[c.id])}</td>`)}</tr>`).join("") + `<tr class="sum"><td>판정</td>${opt(graders, q => `<td>${esc(L.levelOf(x.rule, x.checks.filter(c => q.marks[s.id]?.[c.id] === true).length))}</td>`)}</tr>`)}</table></div>
    ${Object.keys(r.bad).map(id => { const k = x.checks.findIndex(c => c.id === id); return note(`<b>C${k + 1}. ${esc(x.checks[k].text)}</b><br>${r.bad[id]}곳에서 엇갈렸어요. 기준 문장을 더 구체적으로 고치거나 경계 예시를 추가하세요.`, "warn"); }).join("")}${r.notes.map(t => note(esc(t))).join("")}
    ${(latestAI?.unclear || []).map(u => note(`AI가 판단하기 어려워한 곳: ${esc(u)}`)).join("")}
    ${teachers.length < 2 ? note("아직 선생님 한 명만 채점했어요. 두 명이 함께 해 보면 더 믿을 수 있어요.") : ""}${!latestAI ? note("AI 채점은 아직 없어요.") : ""}
    <div class="row">${okd || X.ro ? "" : btn("confirm6", near ? "이 채점기준 확정하기" : "일치율 80%가 되면 확정할 수 있어요", `${e.id}|${r.rate}`, "main", near ? "" : "disabled")}${near ? "" : btn("go", "문항 다시 보기", 5)}</div>`;
  return h + "</section>";
}
