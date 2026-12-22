// 화면과 상관없는 계산: K-DOT 규칙 판정, 애매한 표현 찾기, 수업 유형 추천, 시범 채점 비교, 자동 점검
import { bandOf } from "./config.js";

export const uid = (p = "x") => p + Math.random().toString(36).slice(2, 8);
export const CATS = ["지식·이해", "과정·기능", "가치·태도"];
export const MODES = { ABC: "수행평가 A·B·C", score: "정기 서·논술형 점수", reach: "형성평가 도달 여부" };
export const BRANCH = [["good", "잘한 반응"], ["partial", "부분 반응"], ["mis", "오개념"], ["none", "무응답·막힘"]];
export const THINK = [["T", "목표 세우기", 5], ["H", "과정 설계하기", 10], ["I", "생각 펼치기", 13], ["N", "생각 다듬기", 9], ["K", "성찰하기", 3]];
export const STEPS = [
  { n: 1, t: "성취기준", q: "무엇을 가르칠까요?", d: "학년·교과·단원을 정하고 성취기준을 골라요." },
  { n: 2, t: "평가 요소", q: "무엇을 평가할까요?", d: "성취기준에서 평가할 것을 고르고 사고 수준(K-DOT)을 붙여요." },
  { n: 3, t: "핵심 질문", q: "어떤 질문으로 이끌까요?", d: "단원 전체를 꿰는 핵심 질문을 하나 정해요." },
  { n: 4, t: "평가 방법", q: "어떻게 확인할까요?", d: "평가 요소마다 알맞은 평가 방법과 시점을 정해요." },
  { n: 5, t: "평가 문항", q: "무엇을 묻거나 시킬까요?", d: "고른 방법에 맞는 문항이나 과제를 만들어요." },
  { n: 6, t: "채점기준", q: "누가 채점해도 같을까요?", d: "있다/없다로 볼 수 있는 기준을 만들고 시범 채점으로 확인해요." },
  { n: 7, t: "학습 경험", q: "어떤 배움이 먼저 필요할까요?", d: "평가에 필요한 경험을 찾아 거꾸로 차시를 짜요." },
  { n: 8, t: "평가 장면", q: "평가는 수업의 어느 장면에서?", d: "평가 차시(★)와 앞뒤 차시만 T-H-I-N-K 단계로 자세히 써요." },
  { n: 9, t: "반응·피드백", q: "학생은 어떻게 반응할까요?", d: "예상 반응 4갈래와 갈래마다 줄 피드백을 준비해요." },
  { n: 10, t: "점검·출력", q: "잘 연결되었을까요?", d: "빠진 것을 확인하고 검토를 받은 뒤 한글·PDF로 내려받아요." }
];

export function emptyData() {
  return {
    s1: { semester: 1, subjects: [], form: "단원", unit: "", lessons: 10, area: "", publisher: "", outline: "", codes: [], guides: [] },
    s2: { elements: [] },
    s3: { question: "", from: "", links: [], subs: ["", ""], check: {} },
    s4: { map: {} }, s5: { items: {} }, s6: { items: {} },
    s7: { experiences: [], lessons: [] }, s8: { scenes: {} }, s9: { items: {} },
    s10: { self: {}, reflectQ: "", next: "" }, stale: {}
  };
}

/* ---- K-DOT 규칙 판정: 동사를 찾아 가장 높은 수준을 붙입니다 ---- */
const has = (text, form) => form.split("+").every(f => text.includes(f));
export function judge(text, subjects, verbs) {
  const by = {};
  for (const v of verbs || []) {
    const forms = (v.forms || "").split(",").map(s => s.trim()).filter(Boolean);
    if (!forms.some(f => has(text, f))) continue;
    const mine = v.subject !== "공통" && subjects.includes(v.subject);
    if (v.subject !== "공통" && !mine) continue;
    const o = (by[v.verb] ??= { verb: v.verb, common: null, own: null, alt: "" });
    if (mine) o.own = v; else o.common = v;
    o.alt = o.alt || v.alt || "";
  }
  const hits = Object.values(by).map(o => ({ verb: o.verb, level: +(o.own || o.common).level, alt: o.alt, split: !!(o.own && o.common && +o.own.level !== +o.common.level), memo: o.own?.memo || "" }));
  if (!hits.length) return { level: 0, hits, unsure: true, reason: "사전에 없는 동사예요. 직접 고르거나 AI에게 물어보세요." };
  const level = Math.max(...hits.map(h => h.level)), top = hits.filter(h => h.level === level);
  // 같은 동사도 쓰임에 따라 수준이 달라질 수 있으면 '걸침'으로 봅니다.
  const unsure = top.every(h => h.alt || h.split);
  const names = top.map(h => `‘${h.verb}’`).join(", ");
  return { level, hits, unsure, reason: `${names} 동사가 있어 K-DOT ${level}로 봤어요.` + (hits.length > 1 ? " 여러 수준이 섞이면 가장 높은 수준을 붙여요." : "") + (unsure ? " 다만 자료와 조건에 따라 달라질 수 있어요." : "") };
}
export function rangeOf(grade, ranges) { return (ranges || []).find(r => r.band === bandOf(grade)) || { kmin: 1, kmax: 5 }; }
export function kdotNotes(plan, ref) {
  const els = plan.data.s2.elements.filter(e => e.kdot), out = [], r = rangeOf(plan.grade, ref.gradeRanges);
  if (els.length > 1 && els.every(e => e.kdot === els[0].kdot)) out.push(`평가 요소가 모두 K-DOT ${els[0].kdot}이에요. 다른 수준도 섞어 볼까요?`);
  const off = els.filter(e => e.kdot < r.kmin || e.kdot > r.kmax);
  if (off.length) out.push(`${bandOf(plan.grade)}학년군 권장 범위(K-DOT ${r.kmin}~${r.kmax})를 벗어난 평가 요소가 ${off.length}개 있어요.`);
  return out;
}

/* ---- 애매한 표현 ---- */
export function findVague(text, list) {
  const out = [];
  for (const v of list || []) for (const f of (v.forms || "").split(",")) {
    if (!f.trim()) continue;
    const re = new RegExp((/^\S+ $/.test(f) ? "(^|\\s)" : "()") + f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g");
    let m; while ((m = re.exec(text || ""))) out.push({ at: m.index + m[1].length, len: f.trimEnd().length, word: f.trim(), suggest: v.suggest, example: v.example, why: v.why });
  }
  out.sort((a, b) => a.at - b.at || b.len - a.len);
  return out.filter((x, i) => !out.slice(0, i).some(y => x.at < y.at + y.len));
}

/* ---- 채점기준 ---- */
export function defaultRule(mode, n, points) {
  const all = Array.from({ length: n }, (_, i) => n - i);
  const cond = k => (k === n ? `체크 항목 ${n}개 모두 있음` : k === 0 ? "모두 없음, 관련 없는 답, 무응답" : `${k}개 있음`);
  if (mode === "score") {
    const rows = [...all, 0].map(k => ({ level: String(Math.round((points * k) / n)), min: k, condition: cond(k) }));
    return rows.filter((r, i) => i === rows.length - 1 || r.level !== rows[i + 1].level);
  }
  const L = mode === "reach" ? ["도달", "부분 도달", "지원 필요"] : ["A", "B", "C"];
  const mid = n >= 3 && mode === "ABC" ? 2 : 1;
  if (n < 2) return [{ level: L[0], min: 1, condition: cond(n) }, { level: L[2], min: 0, condition: "없음" }];
  return [{ level: L[0], min: n, condition: cond(n) }, { level: L[1], min: mid, condition: mid === n - 1 ? `${mid}개 있음` : `${mid}~${n - 1}개 있음` }, { level: L[2], min: 0, condition: mid === 1 ? cond(0) : `0~${mid - 1}개 있음, 무응답` }];
}
export const levelOf = (rule, count) => [...(rule || [])].sort((a, b) => b.min - a.min).find(r => count >= +r.min)?.level ?? "-";
export function rubricHash(x) {
  const s = JSON.stringify([x.mode, x.points, (x.checks || []).map(c => [c.id, c.text]), (x.rule || []).map(r => [r.level, +r.min, r.condition]), (x.borderline || []).map(b => [b.answer, b.judge, b.why]), (x.samples || []).map(a => [a.id, a.answer])]);
  let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36);
}
export function rubricProblems(x) {
  const p = [], c = (x.checks || []).filter(k => k.text.trim()), r = x.rule || [];
  if (c.length < 2) p.push("체크 항목을 2개 이상 써 주세요.");
  if (c.length > 4) p.push("체크 항목이 4개보다 많아요. 꼭 볼 것만 남겨 보세요.");
  const mins = r.map(k => +k.min);
  if (r.length) {
    if (new Set(mins).size < mins.length) p.push("판정 규칙에서 같은 개수가 두 번 나와요. 한 답이 두 수준에 걸치게 돼요.");
    if (new Set(r.map(k => k.level)).size < r.length) p.push("판정 규칙에 같은 수준(점수)이 두 번 있어요.");
    if (!mins.includes(0)) p.push("체크 항목이 하나도 없을 때(0개)의 판정이 빠졌어요.");
    if (Math.max(...mins) > c.length) p.push("판정 규칙의 개수가 체크 항목 수보다 커요.");
    if (x.mode === "score") {
      if (!r.some(k => String(k.level).trim() === "0")) p.push("0점 기준이 없어요.");
      if (r.some(k => !/^\d+$/.test(String(k.level).trim()))) p.push("점수는 정수로만 써 주세요.");
      else if (Math.max(...r.map(k => +k.level)) !== +x.points) p.push(`가장 높은 점수가 배점(${x.points}점)과 달라요.`);
      if (c.length && +x.points / c.length >= 4) p.push("체크 항목 하나에 걸린 점수가 4점 이상이에요. 항목을 나눠 보세요.");
    }
  } else p.push("판정 규칙이 아직 없어요.");
  for (const k of c) if ((k.text.match(/ 및 |그리고|또는|거나| and | or /g) || []).length >= 2) p.push(`‘${k.text.slice(0, 18)}…’에 조건이 여러 개 섞여 있어요. 항목을 나눠 보세요.`);
  return p;
}
// graders: [{name, marks:{답안id:{체크id:true/false/null}}}]
export function compareTrial(x, graders) {
  const checks = x.checks || [], samples = x.samples || [], bad = {}, cells = {}; let same = 0, total = 0;
  const dev = graders.map(() => 0), rows = {};
  for (const s of samples) for (const c of checks) {
    const v = graders.map(g => g.marks?.[s.id]?.[c.id] ?? null), ok = v.every(k => k !== null && k === v[0]);
    total++; if (ok) same++; else { bad[c.id] = (bad[c.id] || 0) + 1; rows[s.id] = (rows[s.id] || 0) + 1; }
    cells[s.id + "|" + c.id] = ok;
    if (!ok && graders.length > 2) v.forEach((k, i) => { const rest = v.filter((_, j) => j !== i); if (rest.every(q => q !== null && q === rest[0]) && k !== rest[0]) dev[i]++; });
  }
  const mism = total - same, notes = [];
  if (mism && graders.length > 2) { const i = dev.findIndex(d => d >= 2 && d / mism > 0.6); if (i >= 0) notes.push(`${graders[i].name}의 결과만 자주 달라요. 기준을 다르게 읽었는지 함께 이야기해 보세요.`); }
  const w = Object.entries(rows).filter(([, n]) => n >= 2).map(([id]) => samples.findIndex(s => s.id === id) + 1);
  if (w.length) notes.push(`${w.join(", ")}번 답안에서 여러 항목이 엇갈려요. 기준 문장이 불분명하다는 신호일 수 있어요.`);
  return { rate: total ? Math.round((same / total) * 100) : 0, bad, cells, notes, total };
}

/* ---- 차시 ---- */
export function numberLessons(lessons) { let n = 1; return lessons.map(l => { const s = Math.max(1, +l.span || 1), from = n; n += s; return { ...l, from, to: n - 1, label: s > 1 ? `${from}~${n - 1}` : `${from}` }; }); }
export function openScenes(lessons) { const i = new Set(); lessons.forEach((l, k) => { if (l.star) [k - 1, k, k + 1].forEach(j => lessons[j] && i.add(lessons[j].id)); }); return i; }
export function recommendTypes(plan, idx, ref) {
  const L = plan.data.s7.lessons, l = L[idx], els = plan.data.s2.elements, linked = els.filter(e => (l.els || []).includes(e.id)), pool = linked.length ? linked : els;
  const k = Math.max(0, ...pool.map(e => e.kdot || 0)), methods = pool.map(e => plan.data.s4.map[e.id]?.main).filter(Boolean), g = plan.grade;
  const pos = idx === 0 ? "처음" : idx === L.length - 1 ? "마지막" : l.star ? "평가" : L[idx + 1]?.star ? "평가 앞" : "가운데";
  const out = [];
  for (const r of ref.typeRules || []) {
    if (r.pos && r.pos !== pos) continue;
    if (r.band) { const [a, b] = r.band.split("~").map(Number); if (g < a || g > b) continue; }
    if (r.method && !methods.includes(r.method)) continue;
    if (k < +r.kmin || k > +r.kmax) continue;
    if (!out.some(o => o.type === r.type)) out.push({ type: r.type, why: r.why });
    if (out.length === 2) break;
  }
  return out;
}
export function recommendMethods(el, ref) {
  return (ref.methods || []).map(m => {
    const v = m.verbs.split(",").filter(w => el.text.includes(w)), fit = el.kdot ? el.kdot >= m.kmin && el.kdot <= m.kmax : true;
    return { name: m.name, score: v.length * 2 + (fit ? 1 : -2), v };
  }).filter(m => m.v.length && m.score > 0).sort((a, b) => b.score - a.score).slice(0, 2);
}

// 추천받은 평가 요소에서 먼저 담을 것: 아직 없는 성취기준 → 아직 없는 범주 → 과정·기능 순서로 고릅니다
export function firstPicks(list, codeOf, max) {
  const left = list.map((c, i) => ({ c, i, code: codeOf(c) })), out = [], rank = ["과정·기능", "지식·이해", "가치·태도"];
  while (out.length < max && left.length) {
    const score = x => (x.code && !out.some(o => o.code === x.code) ? 20 : 0) + (out.some(o => o.c.category === x.c.category) ? 0 : 10) - rank.indexOf(x.c.category);
    left.sort((a, b) => score(b) - score(a) || a.i - b.i); out.push(left.shift());
  }
  return out.sort((a, b) => a.i - b.i).map(x => x.c);
}
// 사람이나 AI가 쓴 글이 들어 있는지 (id나 빈 칸은 세지 않음)
export function hasText(v, k = "") { return typeof v === "string" ? !!v.trim() && !["id", "mode", "level", "condition"].includes(k) : v && typeof v === "object" ? Object.entries(v).some(([q, x]) => hasText(x, Array.isArray(v) ? k : q)) : false; }

/* ---- 앞 단계를 고치면 뒤 단계에 '다시 검토' 표시 ---- */
const AFTER = { 1: [2, 3], 2: [3, 4, 5, 6, 7, 9], 3: [5, 7], 4: [5, 6, 7], 5: [6, 7, 9], 6: [9], 7: [8] };
export function filled(d, n) {
  const any = o => Object.values(o || {}).some(v => JSON.stringify(v).replace(/"[a-zA-Z0-9]+":|[\[\]{}",:]|null|false|true|\d/g, "").trim());
  switch (n) {
    case 1: return !!(d.s1.unit && d.s1.codes.length);
    case 2: return d.s2.elements.length > 0;
    case 3: return !!d.s3.question.trim();
    case 4: return d.s2.elements.length > 0 && d.s2.elements.every(e => d.s4.map[e.id]?.main);
    case 5: return any(d.s5.items);
    case 6: return Object.values(d.s6.items).some(x => x.checks?.some(c => c.text.trim()));
    case 7: return d.s7.lessons.length > 0;
    case 8: return any(d.s8.scenes);
    case 9: return any(d.s9.items);
    default: return false;
  }
}
export function touch(d, n) { delete d.stale[n]; for (const k of AFTER[n] || []) if (filled(d, k)) d.stale[k] = n; }

/* ---- 10단계 자동 점검 ---- */
export function autoCheck(plan, ref) {
  const d = plan.data, els = d.s2.elements, L = numberLessons(d.s7.lessons), out = [];
  const add = (name, bad, step, okText) => out.push({ name, ok: !bad.length, list: bad, why: okText, step });
  const nm = e => `평가 요소 ${els.indexOf(e) + 1} ‘${e.text.length > 40 ? e.text.slice(0, 40) + "…" : e.text}’`;
  const scored = els.filter(e => d.s4.map[e.id]?.mode !== "none");
  const noCode = d.s1.codes.filter(c => !els.some(e => e.code === c.code));
  add("성취기준 – 평가 요소 연결", !d.s1.codes.length ? ["성취기준을 고르지 않았어요"] : [...noCode.map(c => `${c.code}에 이어진 평가 요소가 없어요`), ...els.filter(e => !e.code).map(e => `${nm(e)}의 성취기준을 정해 주세요`)], 2, "모든 성취기준에 평가 요소가 있어요");
  add("핵심 질문", !d.s3.question.trim() ? ["핵심 질문이 비어 있어요"] : els.filter(e => scored.includes(e) && !d.s3.links.includes(e.id)).map(e => `${nm(e)}와 이어지지 않았어요`), 3, "핵심 질문이 평가 요소와 이어져요");
  add("평가 요소마다 문항", !els.length ? ["평가 요소가 없어요"] : scored.filter(e => !Object.values(d.s5.items[e.id]?.fields || {}).some(v => v?.trim())).map(e => `${nm(e)} 문항이 없어요`), 5, "모두 문항(과제)이 있어요");
  add("평가 요소마다 채점기준", !els.length ? ["평가 요소가 없어요"] : scored.flatMap(e => { const x = d.s6.items[e.id]; if (!x?.checks?.some(c => c.text.trim())) return [`${nm(e)} 채점기준이 없어요`]; const p = rubricProblems(x); return p.length ? [`${nm(e)}: ${p[0]}`] : []; }), 6, "모두 채점기준이 있어요");
  add("시범 채점 확정", !scored.length ? ["확정할 채점기준이 없어요"] : scored.filter(e => { const x = d.s6.items[e.id]; return !x?.confirmed || x.confirmed !== rubricHash(x); }).map(e => `${nm(e)} 시범 채점이 아직 확정되지 않았어요`), 6, "모두 시범 채점을 마쳤어요");
  add("수업 중 확인 장면", !L.length ? ["차시 흐름이 없어요"] : els.filter(e => !L.some(l => (l.els || []).includes(e.id))).map(e => `${nm(e)}를 확인하는 차시가 없어요`), 7, "평가 요소마다 확인하는 차시가 있어요");
  const star = L.findIndex(l => l.star), exp = d.s7.experiences;
  add("평가 앞 학습 경험", star < 0 ? ["평가 차시(★)를 정해 주세요"] : !exp.length ? ["평가에 필요한 학습 경험을 적어 주세요"] : exp.filter(x => !+x.lesson || +x.lesson > L.findLast(l => l.star).to).map(x => `‘${(x.what || "").slice(0, 18)}’을 평가 차시보다 앞에 넣어 주세요`), 7, "평가 전에 필요한 경험이 들어 있어요");
  add("평가 뒤 고쳐 쓰기 차시", star < 0 ? ["평가 차시(★)를 정해 주세요"] : L[L.length - 1].star ? ["평가 다음에 피드백을 받아 고쳐 보는 차시를 넣어 주세요"] : [], 7, "평가 뒤에 다시 해 보는 차시가 있어요");
  const noFrame = L.filter(l => !(l.frame?.a && l.frame?.b && l.frame?.c));
  add("모든 차시 공통 뼈대", !L.length ? ["차시 흐름이 없어요"] : noFrame.length ? [`${noFrame.length === L.length ? "모든" : noFrame.map(l => l.label).join(", ")} 차시에서 공통 뼈대 3가지를 확인하고 체크해 주세요`] : [], 7, "모든 차시에 공통 뼈대 3가지가 있어요");
  add("차시 수", !L.length ? ["차시 흐름이 없어요"] : L[L.length - 1].to !== +d.s1.lessons ? [`계획은 ${d.s1.lessons}차시인데 흐름은 ${L[L.length - 1].to}차시예요`] : [], 7, `${d.s1.lessons}차시가 맞아요`);
  const os = openScenes(d.s7.lessons);
  add("평가 차시 T-H-I-N-K", !os.size ? ["평가 차시(★)를 정해 주세요"] : L.filter(l => l.star && THINK.some(([k]) => !d.s8.scenes[l.id]?.steps?.[k]?.student?.trim())).map(l => `${l.label}차시의 단계 칸이 비어 있어요`), 8, "평가 차시의 다섯 단계가 채워졌어요");
  add("예상 반응 4갈래", scored.filter(e => BRANCH.some(([k]) => !d.s9.items[e.id]?.[k]?.say?.trim())).map(e => `${nm(e)} 피드백이 빠진 갈래가 있어요`), 9, "갈래마다 피드백이 있어요");
  const group = scored.filter(e => ["토의·토론", "프로젝트", "실험·실습"].includes(d.s4.map[e.id]?.main) && !d.s5.items[e.id]?.fields?.personal?.trim());
  add("모둠 평가의 개인 기록", group.map(e => `${nm(e)}에 개인 기록을 넣어 주세요`), 5, "개인 기록이 있거나 모둠 평가가 아니에요");
  add("K-DOT 분포", kdotNotes(plan, ref), 2, "수준이 고르게 들어 있어요: " + ([1, 2, 3, 4, 5].map(k => [k, els.filter(e => e.kdot === k).length]).filter(x => x[1]).map(([k, n]) => `K${k} ${n}개`).join(", ") || "-"));
  const st = Object.keys(d.stale || {}).filter(k => filled(d, +k));
  add("다시 검토할 단계", st.length ? [`${st.join(", ")}단계를 다시 살펴봐 주세요. 앞 단계가 바뀌었어요`] : [], +st[0] || 10, "없어요");
  return out;
}
