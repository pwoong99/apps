// 내려받기: 설계 내용을 '문서 조각'으로 한 번 만들고, 한글(hwpx)과 인쇄(PDF) 두 가지로 바꿉니다.
import * as L from "./logic.js";
import { esc, download } from "./ui.js";

const H = (t, o = {}) => ({ t, head: 1, ...o }), C = (t, o = {}) => ({ t: t ?? "", ...o });
const join = (...a) => a.filter(Boolean).join("\n"), num = i => "①②③④⑤⑥⑦⑧⑨"[i] || `(${i + 1})`;
const box = on => (on ? "■" : "□");

/* ---- 문서 조각: {h} 제목, {p} 문단, {w:[칸 너비], rows:[[칸]]} 표 ---- */
export function docModel(X, which) { return which === "one" ? onePage(X) : full(X); }
const goalsOf = els => els.map(e => e.goal).filter(Boolean);
function methodsLine(X, key) { const u = new Set(X.P.data.s2.elements.filter(e => X.P.data.s4.map[e.id]?.mode !== "none").map(e => X.P.data.s4.map[e.id]?.[key]).filter(Boolean)); return X.ref.methods.map(m => `${box(u.has(m.name))}${m.name}${m.name === "서·논술" ? "형" : ""}`).join(" "); }
const rubricRows = (x) => (x?.rule || []).map(r => `${r.level}${x.mode === "score" ? "점" : ""}: ${r.condition}`).join("\n");
const itemText = (X, id) => { const it = X.P.data.s5.items[id], M = X.ref.methods.find(m => m.name === X.P.data.s4.map[id]?.main); return it && M ? M.fields.filter(f => it.fields?.[f.key]).map(f => `[${f.label}] ${it.fields[f.key]}`).join("\n") : ""; };

function onePage(X) {
  const { P } = X, d = P.data, els = d.s2.elements, ls = L.numberLessons(d.s7.lessons), sc = els.filter(e => d.s4.map[e.id]?.mode !== "none"), open = L.openScenes(d.s7.lessons);
  const w = [9, 13, 78], rows = [
    [H("Q"), H("핵심 질문"), C(d.s3.question, { bold: 1 })],
    [H("T", { rs: 3 }), H("성취기준"), C(d.s1.codes.map(c => `${c.code} ${c.text}`).join("\n"))],
    [H("배움 목표\n(K-DOT 수준)"), C(goalsOf(els).length ? els.filter(e => e.goal).map((e, i) => `${num(i)} ${e.goal}${e.kdot ? ` (K-DOT ${e.kdot})` : ""}`).join("\n") : els.filter(e => e.kdot).map((e, i) => `${num(i)} ${e.text} (K-DOT ${e.kdot})`).join("\n"))],
    [H("평가 요소"), C(els.map((e, i) => `${num(i)} ${e.text}`).join("\n"))],
    [H("H", { rs: 4 }), H("평가 유형"), C(`주: ${methodsLine(X, "main")}\n보조: ${methodsLine(X, "sub")}`)],
    [H("평가 과제"), C(sc.map(e => { const M = X.ref.methods.find(q => q.name === d.s4.map[e.id]?.main), k = d.s4.map[e.id] || {}; return `${num(els.indexOf(e))} ${d.s5.items[e.id]?.fields?.[M?.fields[0].key] || ""}${k.mode === "score" && k.points ? ` (${k.points}점)` : ""}`; }).join("\n"))],
    [H("채점기준"), C(sc.map(e => `${num(els.indexOf(e))} ${(d.s6.items[e.id]?.checks || []).map((c, i) => `C${i + 1}. ${c.text}`).join(" / ")}\n${rubricRows(d.s6.items[e.id]).replace(/\n/g, " / ")}`).join("\n"))],
    [H("단원 흐름\n(거꾸로 설계)"), C(ls.map(l => `${l.star ? "★" : ""}${l.label}차시  ${l.question.replace(/\n/g, " ")} [${l.types.join(", ")}]${l.els.length ? ` → 요소 ${l.els.map(id => els.findIndex(e => e.id === id) + 1).join(", ")}` : ""}`).join("\n"))],
    [H("I"), H("수업 중\n평가 장면"), C(ls.filter(l => l.star && open.has(l.id)).map(l => L.THINK.filter(([k]) => "IN".includes(k)).map(([k, t]) => { const s = d.s8.scenes[l.id]?.steps?.[k]; return s?.scene ? `${l.label}차시 ${k} ${t}: ${s.scene}` : ""; }).filter(Boolean).join("\n")).join("\n"))],
    [H("N"), H("피드백\n(도움 질문)"), C(sc.map(e => `${num(els.indexOf(e))} ${L.BRANCH.map(([k, t]) => { const f = d.s9.items[e.id]?.[k]; return f?.question ? `${t}: ${f.question}` : ""; }).filter(Boolean).join(" / ")}`).join("\n"))],
    [H("K"), H("성찰·환류"), C(join(d.s10.reflectQ && "성찰 질문: " + d.s10.reflectQ, d.s10.next && "다음 설계 반영: " + d.s10.next))]];
  return [{ title: "Q-THINK 수업-평가 설계안 (한 장 요약)" }, { p: `${P.grade}학년 ${d.s1.semester}학기 · ${d.s1.subjects.join(", ")} · ${d.s1.unit} · ${d.s1.lessons}차시` }, { w, rows }];
}

function full(X) {
  const { P, ref } = X, d = P.data, els = d.s2.elements, ls = L.numberLessons(d.s7.lessons), codes = d.s1.codes, m = id => d.s4.map[id] || {}, sc = els.filter(e => m(e.id).mode !== "none"), out = [];
  const by = f => codes.map(c => (c[f] ? (codes.length > 1 ? c.code + " " : "") + c[f] : "")).filter(Boolean).join("\n"), once = f => [...new Set(codes.map(c => c[f]).filter(Boolean))].join("\n");
  out.push({ title: "Q-THINK 수업-평가 설계안" }, { w: [14, 36, 14, 36], rows: [[H("학년/학기"), C(`${P.grade}학년 ${d.s1.semester}학기`), H("교과"), C(d.s1.subjects.join(", "))], [H(d.s1.form === "단원" ? "단원명" : "프로젝트명"), C(d.s1.unit), H("설계자"), C(P.ownerName || "")], [H("핵심 질문"), C(d.s3.question, { cs: 3, bold: 1 })]] });
  out.push({ h: "T-1. 교육과정 분석표" }, { w: [16, 84], rows: [
    [H("차시"), C(`${d.s1.lessons}차시`)], [H("핵심 아이디어"), C(once("big"))], [H("성취기준"), C(codes.map(c => `${c.code} ${c.text}`).join("\n"))],
    [H("해설·적용 시\n고려 사항"), C(join(by("note"), by("own")))], [H("지식·이해"), C(once("know"))], [H("과정·기능"), C(once("skill"))], [H("가치·태도"), C(once("attitude"))],
    [H("성취수준"), C(["A", "B", "C"].map(k => by(k) && `${k}: ${by(k)}`).filter(Boolean).join("\n"))],
    [H("배움 목표"), C(els.filter(e => e.goal).map((e, i) => `${num(i)} ${e.goal}`).join("\n"))],
    [H("평가 요소와\n사고 수준"), C(els.map((e, i) => `${num(i)} ${e.text}${e.kdot ? ` (K-DOT ${e.kdot})` : ""}`).join("\n"))]] });
  out.push({ h: "배움 목표–평가 요소 연계표" }, { w: [14, 46, 22, 18], rows: [[H("평가 차시"), H("배움 목표 → 평가 요소"), H("평가 방법"), H("채점 방식")], ...els.map((e, i) => [C(m(e.id).when || ls.filter(l => l.els.includes(e.id)).map(l => l.label).join(", ")), C(`${num(i)} ${e.goal ? e.goal + " → " : ""}${e.text}`), C([m(e.id).main, m(e.id).sub && `(보조) ${m(e.id).sub}`].filter(Boolean).join("\n")), C({ ...L.MODES, none: "관찰(점수화 안 함)" }[m(e.id).mode] || "")])] });
  out.push({ h: "T-2. 핵심 질문" }, { w: [16, 84], rows: [[H("핵심 질문"), C(d.s3.question, { bold: 1 })], [H("작은 질문"), C(d.s3.subs.filter(Boolean).map((s, i) => `${num(i)} ${s}`).join("\n"))], [H("이어지는\n평가 요소"), C(els.map((e, i) => (d.s3.links.includes(e.id) ? num(i) + " " + e.text : "")).filter(Boolean).join("\n"))]] });
  for (const e of sc) {
    const x = d.s6.items[e.id], it = d.s5.items[e.id] || {}, k = m(e.id), M = ref.methods.find(q => q.name === k.main), i = els.indexOf(e);
    out.push({ h: `H-1. 평가 도구 개발 카드 ${num(i)}` }, { w: [16, 34, 16, 34], rows: [
      [H("평가 요소"), C(e.text, { cs: 3, bold: 1 })], [H("평가 시점"), C(k.when || ""), H("평가 유형"), C(`주: ${k.main || ""}${k.sub ? ` / 보조: ${k.sub}` : ""}`)],
      [H("K-DOT 수준"), C([1, 2, 3, 4, 5].map(q => `${box(q === e.kdot)}${q}`).join(" ")), H("배점·시간"), C([k.mode === "score" && k.points && k.points + "점", k.minutes && k.minutes + "분"].filter(Boolean).join(" · "))],
      [H("과제·문항"), C(itemText(X, e.id), { cs: 3 })], [H("평가 의도 및\n유의 사항"), C(it.intent || "", { cs: 3 })], [H("자료 출처"), C(it.source || "", { cs: 3 })]] });
    if (x?.checks?.length) out.push({ w: [16, 44, 40], rows: [[H("체크 항목"), C(x.checks.map((c, q) => `C${q + 1}. ${c.text}`).join("\n"), { cs: 2 })], [H(x.mode === "score" ? "점수" : "수준"), H("판정 규칙"), H("예시 답안(가상)")],
      ...x.rule.map(r => [C(r.level + (x.mode === "score" ? "점" : ""), { mid: 1 }), C(r.condition), C(x.samples.filter(s => String(s.level).replace(/점$/, "") === String(r.level)).map(s => (s.answer ? `“${s.answer}”` : "(무응답)")).join("\n"))]),
      [H("경계 예시"), C(x.borderline.map(b => `“${b.answer}” → ${b.judge}${x.mode === "score" ? "점" : ""}: ${b.why}`).join("\n"), { cs: 2 })],
      [H("시범 채점"), C(x.confirmed === L.rubricHash(x) ? `확정 (일치율 ${x.confirmedRate}%)` : "아직 확정하지 않음", { cs: 2 })]] });
    if (M?.write) out.push({ p: `✎ 생각 쓰기: ${M.write}` });
  }
  out.push({ h: "H-2 ①. 평가에 필요한 학습 경험 분석표" }, { w: [42, 44, 14], rows: [[H("학생이 미리 해 볼 경험"), H("필요한 까닭"), H("넣을 차시")], ...d.s7.experiences.map(e => [C(e.what), C(e.why), C(String(e.lesson || ""), { mid: 1 })])] });
  out.push({ h: "H-2. 단원 수업·평가 흐름표" }, { w: [9, 25, 40, 26], rows: [[H("차시"), H("탐구 질문"), H("수업 유형 · 주요 학습 활동"), H("수업 중 확인할 내용\n→ 연계 평가 요소")], ...ls.map(l => [C(l.label + (l.star ? "\n★" : ""), { mid: 1, hot: l.star }), C(l.question), C(`${l.types.length ? `[${l.types.join(", ")}] ` : ""}${l.activity}`), C(join(l.formative, l.els.length && "→ 요소 " + l.els.map(id => els.findIndex(e => e.id === id) + 1).filter(Boolean).join(", ")))])] });
  const open = L.openScenes(d.s7.lessons);
  for (const l of ls.filter(q => open.has(q.id))) {
    const s = d.s8.scenes[l.id]; if (!l.star && !Object.values(s?.steps || {}).some(q => q.teacher || q.student || q.scene || q.support)) continue;
    out.push({ h: `H-3. ${l.star ? "평가 차시 " : ""}수업·평가 설계안 (${l.label}차시${l.star ? " ★" : ""})` }, { w: [14, 20, 26, 22, 18], rows: [[H("탐구 질문"), C(l.question, { cs: 4 })], [H("수업 의도"), C(s?.intent || "", { cs: 4 })], [H("단계(시간)"), H("발문"), H("학습 활동"), H("수업 중 평가 장면"), H("지원·피드백")], ...L.THINK.map(([k, t, min]) => { const q = s?.steps?.[k] || {}; return [H(`${k} ${t}\n(${q.min ?? min * l.span}′)`), C(q.teacher), C(q.student), C(q.scene), C(q.support)]; })] });
  }
  out.push({ h: "N-1. 예상 반응과 피드백 계획표" });
  for (const e of sc) { const it = d.s9.items[e.id] || {}; out.push({ w: [13, 29, 25, 18, 15], rows: [[H("평가 요소"), C(`${num(els.indexOf(e))} ${e.text}`, { cs: 4, bold: 1 })], [H("평가 장면"), C(it.scene || "", { cs: 4 })], [H("갈래"), H("예상 반응"), H("교사가 할 말"), H("도움 질문"), H("다음 행동")], ...L.BRANCH.map(([k, t]) => { const r = it[k] || {}; return [H(t), C(join(r.example, r.misconception && `(오개념) ${r.misconception}`)), C(r.say), C(r.question), C(r.next)]; })] }); }
  out.push({ h: "H-4. 설계안 점검표" }, { w: [16, 72, 12], rows: [[H("구분"), H("점검 내용"), H("확인")], ...(ref.selfChecklist || []).map((c, i) => [H(c.group), C(c.text), C(box(d.s10.self[i]), { mid: 1 })])] });
  const cm = X.ui.comments || []; if (cm.length) out.push({ h: "동료 검토 의견" }, { w: [16, 64, 20], rows: [[H("단계"), H("의견"), H("반영 여부")], ...cm.map(c => [C(`${c.step}단계 ${L.STEPS[c.step - 1].t}`), C(`${c.text} (${c.byName})`), C(c.done ? "반영함" : "확인 전", { mid: 1 })])] });
  if (d.s10.reflectQ || d.s10.next) out.push({ h: "K. 성찰·환류" }, { w: [16, 84], rows: [[H("성찰 질문"), C(d.s10.reflectQ)], [H("다음 설계 반영"), C(d.s10.next)]] });
  return out;
}

/* ---- 한글(hwpx): zip 안의 XML을 채웁니다 ---- */
const FULLW = 48190; // 본문 너비 (A4, 좌우 20mm)
let pid = 1000;
const xe = s => String(s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const para = (t, pr, ch) => `<hp:p id="${pid++}" paraPrIDRef="${pr}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${ch}"><hp:t>${xe(t)}</hp:t></hp:run></hp:p>`;
export function tableXml(b) {
  const tot = b.w.reduce((a, c) => a + c, 0), W = b.w.map(v => Math.round((v / tot) * FULLW)); W[W.length - 1] += FULLW - W.reduce((a, c) => a + c, 0);
  const hold = {}; let trs = "", height = 0;
  b.rows.forEach((row, r) => {
    let c = 0, tcs = "", rh = 0;
    for (const x of row) {
      while (hold[`${r},${c}`]) c++;
      const cs = x.cs || 1, rs = x.rs || 1, w = W.slice(c, c + cs).reduce((a, v) => a + v, 0), lines = String(x.t ?? "").split("\n"), pr = x.head || x.mid ? 21 : 20, ch = x.head || x.bold ? 8 : 7;
      for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) if (i || j) hold[`${r + i},${c + j}`] = 1;
      const per = Math.max(1, Math.floor((w - 1020) / 900)), n = lines.reduce((a, l) => a + Math.max(1, Math.ceil(l.length / per)), 0), hgt = 282 + n * 1330; if (rs === 1) rh = Math.max(rh, hgt);
      tcs += `<hp:tc name="" header="0" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="${x.head ? 4 : x.hot ? 6 : 3}"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${lines.map(l => para(l, pr, ch)).join("")}</hp:subList><hp:cellAddr colAddr="${c}" rowAddr="${r}"/><hp:cellSpan colSpan="${cs}" rowSpan="${rs}"/><hp:cellSz width="${w}" height="@H@"/><hp:cellMargin left="510" right="510" top="141" bottom="141"/></hp:tc>`;
      c += cs;
    }
    rh = Math.max(rh, 1612); height += rh; trs += `<hp:tr>${tcs.replaceAll("@H@", rh)}</hp:tr>`;
  });
  return `<hp:p id="${pid++}" paraPrIDRef="20" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="7"><hp:tbl id="${pid++}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="0" rowCnt="${b.rows.length}" colCnt="${W.length}" cellSpacing="0" borderFillIDRef="3" noAdjust="0"><hp:sz width="${FULLW}" widthRelTo="ABSOLUTE" height="${height}" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="0" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="0" right="0" top="0" bottom="283"/><hp:inMargin left="510" right="510" top="141" bottom="141"/>${trs}</hp:tbl></hp:run></hp:p>` + para("", 23, 12);
}
export function sectionXml(model, base) {
  pid = 1000;
  return base.secStart + model.map(b => (b.title ? para(b.title, 21, 9) : b.h ? para(b.h, 22, 10) : b.p ? para(b.p, 21, 12) : tableXml(b))).join("") + base.secEnd;
}
export async function hwpxBlob(X, which) {
  if (!window.JSZip) await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "vendor/jszip.min.js"; s.onload = ok; s.onerror = () => no(new Error("압축 도구를 불러오지 못했어요.")); document.head.append(s); });
  const base = await (await fetch("data/hwpx.json")).json(), z = new JSZip(), model = docModel(X, which);
  z.file("mimetype", "application/hwp+zip", { compression: "STORE" });
  const d = new Date().toISOString().slice(0, 19) + "Z";
  for (const [n, t] of Object.entries(base.files)) z.file(n, n.endsWith("content.hpf") ? t.replace("<opf:title/>", `<opf:title>${xe(X.P.title)}</opf:title>`).replace(/2025-09-17T[\d:]+Z/g, d) : t);
  z.file("Contents/section0.xml", sectionXml(model, base));
  z.file("Preview/PrvText.txt", model.map(b => b.title || b.h || b.p || "").filter(Boolean).join("\r\n"));
  return z.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/hwp+zip" });
}
const fname = (X, which) => `${X.P.grade}학년_${X.P.data.s1.subjects.join("")}_${X.P.data.s1.unit}`.replace(/[^\p{L}\p{N}_\- ]/gu, "").replace(/\s+/g, " ").trim() + (which === "one" ? "_한장요약" : "_설계안");
export async function saveHwpx(X, which) { download(fname(X, which) + ".hwpx", await hwpxBlob(X, which)); }

/* ---- 인쇄·PDF ---- */
export function printHtml(X, which) {
  const br = t => esc(t).replace(/\n/g, "<br>");
  const body = docModel(X, which).map(b => (b.title ? `<h1>${esc(b.title)}</h1>` : b.h ? `<h2>${esc(b.h)}</h2>` : b.p ? `<p>${esc(b.p)}</p>` : `<table><colgroup>${b.w.map(w => `<col style="width:${w}%">`).join("")}</colgroup>${b.rows.map(r => `<tr>${r.map(c => `<${c.head ? "th" : "td"} colspan="${c.cs || 1}" rowspan="${c.rs || 1}" class="${c.bold ? "b" : ""} ${c.mid ? "m" : ""} ${c.hot ? "hot" : ""}">${br(c.t)}</${c.head ? "th" : "td"}>`).join("")}</tr>`).join("")}</table>`)).join("");
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${esc(fname(X, which))}</title><style>@page{size:A4;margin:15mm}body{font:${which === "one" ? "10pt/1.42" : "10.5pt/1.5"} "Pretendard Variable",Pretendard,"Malgun Gothic","Noto Sans KR",sans-serif;color:#111;word-break:keep-all;overflow-wrap:anywhere;margin:0 auto;max-width:180mm}h1{font-size:17pt;color:#4b2a63;text-align:center;margin:0 0 4mm}h2{font-size:12.5pt;color:#4b2a63;margin:6mm 0 2mm;break-after:avoid}p{text-align:center;margin:0 0 3mm}table{border-collapse:collapse;width:calc(100% - 1mm);table-layout:fixed;margin-bottom:3mm}th,td{border:.3mm solid #9a8ca8;padding:1.4mm 2mm;vertical-align:middle;text-align:left}th{background:#efe8f5;text-align:center;font-weight:600}.b{font-weight:600}.m{text-align:center}.hot{background:#fdf0e6}${which === "one" ? "" : "tr{break-inside:avoid}"}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}</style></head><body>${body}</body></html>`;
}
export function printPlan(X, which) {
  const w = window.open("", "_blank"); if (!w) throw new Error("팝업이 막혀 있어요. 주소창에서 팝업을 허용해 주세요.");
  w.document.write(printHtml(X, which)); w.document.close(); setTimeout(() => { w.focus(); w.print(); }, 500);
}
