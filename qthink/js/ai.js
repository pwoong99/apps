// AI 호출은 모두 이 파일을 거칩니다. buildPrompt는 ‘다른 AI에 물어보기’에서만 씁니다.
const NEED = { "AI-1": "elements", "AI-2": "level", "AI-3": "questions", "AI-4": "fields", "AI-5": "checks", "AI-6": "results", "AI-7": "lessons", "AI-8": "responses" };

// server/index.js의 GUIDE_HEAD와 같은 글입니다. 고칠 때 함께 고쳐 주세요.
const GUIDE_HEAD = "\n\n[지도서 참고 자료]\n아래는 이 단원 교사용 지도서를 요약한 자료다. 내용과 수준을 맞추는 데 참고만 하고, 문항·답안·문장을 그대로 옮기지 말고 새로 쓴다. 성취기준이나 교사가 정한 내용과 다르면 그쪽을 따른다. 상·중·하는 지도서의 평가 기준이며 국가 성취수준이 아니다. 답의 모양은 위 [출력 JSON]을 따른다.\n";
export function buildPrompt(prompts, id, vars) {
  const get = k => (prompts || []).find(p => p.id === k)?.text || "";
  if (!get(id)) throw new Error("AI 지시문이 없어요. 관리자 화면에서 기준 자료를 넣어 주세요.");
  const fill = t => t.replace(/\{([^{}"\n]{1,20})\}/g, (m, k) => (k in vars ? String(vars[k] || "없음") : m));
  return fill(get("common")) + "\n\n" + fill(get(id)) + (vars["지도서 자료"] ? GUIDE_HEAD + vars["지도서 자료"] : "");
}
// 글에서 첫 JSON 덩어리를 읽습니다. 문장 안 줄바꿈과 끝 쉼표는 고쳐 읽고, salvage이면 중간에 끊긴 답도 끝까지 온 항목만 살립니다.
function readFrom(t, start, salvage) {
  let out = "", str = false, cut = ""; const st = [];
  for (let i = start; i < t.length; i++) {
    const c = t[i];
    if (str) { if (c === "\\") { out += c + (t[++i] ?? ""); continue; } if (c === '"') str = false; out += c < " " ? JSON.stringify(c).slice(1, -1) : c; continue; }
    if (c === '"') str = true;
    if (c === "," && /^\s*[\]}]/.test(t.slice(i + 1, i + 200))) continue;
    if (c === "{" || c === "[") st.push(c === "{" ? "}" : "]");
    out += c;
    if (c === "}" || c === "]") { if (st.pop() !== c) return undefined; if (!st.length) { try { return JSON.parse(out); } catch { return undefined; } } if (c === "}") cut = out + [...st].reverse().join(""); }
  }
  if (salvage && cut) try { return JSON.parse(cut); } catch { /* 못 살림 */ }
}
const CAT = [["지식", "지식·이해"], ["과정", "과정·기능"], ["가치", "가치·태도"]], catOf = t => CAT.find(([w]) => String(t ?? "").trim().startsWith(w))?.[1];
const flat = v => (v == null ? "" : Array.isArray(v) ? v.map(flat).filter(Boolean).join(", ") : typeof v === "object" ? Object.values(v).map(flat).filter(Boolean).join(", ") : String(v).trim());
function elementsIn(v, cat, out = []) { // 목록만 왔거나, 한 겹 더 싸였거나, 영역별로 묶여 와도 평가 요소를 찾습니다
  if (typeof v === "string") { if (cat && v.trim()) out.push({ category: cat, text: v.trim(), verb: "", source: "" }); return out; }
  if (Array.isArray(v)) { v.forEach(x => elementsIn(x, cat, out)); return out; }
  if (!v || typeof v !== "object") return out;
  const get = (...k) => flat(k.map(n => v[n]).find(x => x != null)), one = ["text", "평가 요소", "평가요소", "평가 요소 문장", "문장", "element"].find(k => typeof v[k] === "string" && v[k].trim());
  if (one) { out.push({ category: catOf(get("category", "영역", "구분", "범주")) || cat || "과정·기능", text: v[one].trim(), verb: get("verb", "핵심 동사", "동사"), source: get("source", "근거") }); return out; }
  for (const [k, x] of Object.entries(v)) if (catOf(k) || (x && typeof x === "object")) elementsIn(x, catOf(k) || catOf(v.category) || cat, out);
  return out;
}
function shape(id, o) { // 기능마다 필요한 모양이면 돌려주고, 아니면 undefined
  const k = NEED[id]; if (!o || typeof o !== "object") return;
  if (id === "AI-1") { const e = elementsIn(o); return e.length ? { elements: e } : undefined; }
  if (Array.isArray(o)) { if (["questions", "results", "responses"].includes(k) && o.length && o.every(x => x && typeof x === "object")) return { [k]: o }; o = o.length === 1 ? o[0] : null; if (!o) return; }
  if (o[k] === undefined) o = Object.values(o).find(x => x && typeof x === "object" && !Array.isArray(x) && x[k] !== undefined); // 한 겹 더 싸인 답
  if (!o) return;
  if (["questions", "checks", "results", "lessons", "responses"].includes(k) && !(Array.isArray(o[k]) && o[k].length)) return;
  if (k === "fields" && (typeof o.fields !== "object" || !o.fields)) return;
  if (k === "level" && !(+o.level >= 1 && +o.level <= 5)) return;
  return o;
}
export function parseAnswer(id, text, salvage) {
  const t = String(text || "");
  // 앞쪽 설명 글의 괄호는 건너뛰고, 끊긴 답에서 한 항목만 읽고 끝내지는 않습니다
  for (let i = 0, n = 0; n < 30 && i < t.length; i++) if (t[i] === "{" || t[i] === "[") { n++; const o = readFrom(t, i, salvage && id === "AI-1"), r = n > 1 && !salvage && id === "AI-1" && !Array.isArray(o) && !o?.elements ? undefined : shape(id, o); if (r) return r; }
  throw new Error("형식 오류");
}
// 서버(server/index.js)에는 기능 번호와 채울 값만 보냅니다. 키와 지시문은 서버가 다룹니다.
export async function askAI(S, id, vars) {
  const as = id === "TEST" ? "AI-2" : id, got = [];
  for (let i = 0; i < 2; i++) {
    got.push(await S.callAI(id, vars, i > 0));
    try { return parseAnswer(as, got[i]); } catch { /* 한 번 더 */ }
  }
  for (const t of got) try { return parseAnswer(as, t, true); } catch { /* 끊긴 답도 못 살림 */ }
  throw Object.assign(new Error("AI 답의 형식이 맞지 않았어요. 다시 한번 눌러 주세요."), { raw: String(got[1] || got[0] || "(빈 답)") });
}
