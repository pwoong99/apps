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
export function parseAnswer(id, text) {
  let t = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("형식 오류");
  const o = JSON.parse(t.slice(a, b + 1)), k = NEED[id];
  if (o[k] === undefined || (["elements", "questions", "checks", "results", "lessons", "responses"].includes(k) && !(Array.isArray(o[k]) && o[k].length))) throw new Error("형식 오류");
  if (k === "fields" && (typeof o.fields !== "object" || !o.fields)) throw new Error("형식 오류");
  if (k === "level" && !(+o.level >= 1 && +o.level <= 5)) throw new Error("형식 오류");
  return o;
}
// 서버(server/index.js)에는 기능 번호와 채울 값만 보냅니다. 키와 지시문은 서버가 다룹니다.
export async function askAI(S, id, vars) {
  for (let i = 0; i < 2; i++) {
    const text = await S.callAI(id, vars, i > 0);
    try { return parseAnswer(id === "TEST" ? "AI-2" : id, text); } catch { /* 한 번 더 */ }
  }
  throw new Error("AI 답의 형식이 맞지 않았어요. 다시 한번 눌러 주세요.");
}
