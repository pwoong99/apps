// AI 호출은 모두 이 파일을 거칩니다. 프롬프트는 기준 자료(DB)에서 읽고 {변수}만 채웁니다.
const NEED = { "AI-1": "elements", "AI-2": "level", "AI-3": "questions", "AI-4": "fields", "AI-5": "checks", "AI-6": "results", "AI-7": "lessons", "AI-8": "responses" };

export function buildPrompt(prompts, id, vars) {
  const get = k => (prompts || []).find(p => p.id === k)?.text || "";
  if (!get(id)) throw new Error("AI 지시문이 없어요. 관리자 화면에서 기준 자료를 넣어 주세요.");
  const fill = t => t.replace(/\{([^{}"\n]{1,20})\}/g, (m, k) => (k in vars ? String(vars[k] || "없음") : m));
  return fill(get("common")) + "\n\n" + fill(get(id));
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
export async function askAI(url, token, prompt, id) {
  if (!url) throw new Error("AI가 아직 연결되지 않았어요. 아래 ‘다른 AI에 물어보기’를 쓰거나 관리자에게 연결을 부탁해 주세요.");
  for (let i = 0; i < 2; i++) {
    let r;
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ token, prompt: i ? prompt + "\n\n앞의 답이 정해진 JSON 형식과 달랐다. 설명 없이 [출력 JSON] 형식 그대로만 답하라." : prompt }) });
      r = await res.json();
    } catch { throw new Error("AI 서버에 연결하지 못했어요. 인터넷과 AI 연결 주소를 확인해 주세요."); }
    if (!r.ok) throw new Error(r.error || "AI가 답하지 못했어요.");
    try { return parseAnswer(id, r.text); } catch { /* 한 번 더 */ }
  }
  throw new Error("AI 답의 형식이 맞지 않았어요. 다시 한번 눌러 주세요.");
}
