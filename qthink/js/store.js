// 저장소 — Firebase(실제)와 이 기기에만 저장하는 체험판, 두 가지가 같은 함수 이름을 씁니다.
import { firebaseConfig, ALLOWED_DOMAIN, ROOT_ADMINS, bandOf } from "./config.js";

const clean = o => JSON.parse(JSON.stringify(o));
const stdKey = (subject, band) => `${subject}_${band}`.replace(/[\/\s]/g, "");
const now = () => Date.now();
export class ConflictError extends Error {}

export async function openStore(demo) { return demo ? demoStore() : fireStore(); }

/* ---------------------------- Firebase ---------------------------- */
async function fireStore() {
  const base = "https://www.gstatic.com/firebasejs/10.12.2/";
  const [A, F, U] = await Promise.all([import(base + "firebase-app.js"), import(base + "firebase-firestore.js"), import(base + "firebase-auth.js")]);
  const app = A.initializeApp(firebaseConfig);
  const db = F.initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
  const auth = U.getAuth(app);
  const col = (...p) => F.collection(db, ...p), doc = (...p) => F.doc(db, ...p);
  const rows = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
  const S = { demo: false, me: null };

  S.watchUser = cb => U.onAuthStateChanged(auth, async u => {
    if (!u) { S.me = null; return cb(null); }
    try {
      const email = (u.email || "").toLowerCase();
      if (!email.endsWith("@" + ALLOWED_DOMAIN) && !ROOT_ADMINS.includes(email)) {
        await U.signOut(auth);
        return cb(null, `학교 구글 계정(@${ALLOWED_DOMAIN})으로만 로그인할 수 있어요.`);
      }
      const ref = doc("qthink_users", u.uid);
      let snap = await F.getDoc(ref);
      if (!snap.exists()) {
        const root = ROOT_ADMINS.includes(email);
        await F.setDoc(ref, { email, name: u.displayName || email.split("@")[0], role: root ? "admin" : "pending", grades: [], wish: "", createdAt: now() });
        snap = await F.getDoc(ref);
      }
      S.me = { uid: u.uid, ...snap.data() };
      cb(S.me);
    } catch (e) { console.error(e); cb(null, errText(e)); }
  });
  S.signIn = () => { const p = new U.GoogleAuthProvider(); p.setCustomParameters({ hd: ALLOWED_DOMAIN, prompt: "select_account" }); return U.signInWithPopup(auth, p); };
  S.signOut = () => U.signOut(auth);
  S.token = () => auth.currentUser.getIdToken();
  S.sendWish = async (name, wish) => { await F.updateDoc(doc("qthink_users", S.me.uid), { name, wish }); Object.assign(S.me, { name, wish }); };
  S.listUsers = async () => rows(await F.getDocs(col("qthink_users")));
  S.setUser = (uid, patch) => F.updateDoc(doc("qthink_users", uid), clean(patch));

  S.listPlans = async () => {
    if (S.me.role === "head") {
      const all = await Promise.all((S.me.grades || []).map(g => F.getDocs(F.query(col("qthink_plans"), F.where("grade", "==", g)))));
      return all.flatMap(rows);
    }
    return rows(await F.getDocs(col("qthink_plans")));
  };
  S.getPlan = async id => { const s = await F.getDoc(doc("qthink_plans", id)); return s.exists() ? { id: s.id, ...s.data() } : null; };
  S.createPlan = async p => (await F.addDoc(col("qthink_plans"), clean({ ...p, rev: 1, owner: S.me.uid, ownerName: S.me.name, createdAt: now(), updatedAt: now(), updatedBy: S.me.name }))).id;
  // 다른 곳에서 먼저 고쳤으면 덮어쓰지 않고 알려 줍니다.
  S.savePlan = (id, patch, rev) => F.runTransaction(db, async tx => {
    const s = await tx.get(doc("qthink_plans", id));
    if (!s.exists()) throw new Error("설계안을 찾을 수 없어요.");
    if (s.data().rev !== rev) throw new ConflictError("다른 곳에서 먼저 고쳤어요.");
    tx.update(doc("qthink_plans", id), clean({ ...patch, rev: rev + 1, updatedAt: now(), updatedBy: S.me.name }));
    return rev + 1;
  });
  const sub = (id, name) => ({
    list: async () => rows(await F.getDocs(col("qthink_plans", id, name))),
    add: async o => (await F.addDoc(col("qthink_plans", id, name), clean({ ...o, by: S.me.uid, byName: S.me.name, at: now() }))).id
  });
  S.addVersion = (id, o) => sub(id, "versions").add(o);
  S.listVersions = async id => rows(await F.getDocs(F.query(col("qthink_plans", id, "versions"), F.orderBy("at", "desc"), F.limit(40))));
  S.addComment = (id, o) => sub(id, "comments").add({ ...o, done: false });
  S.listComments = async id => (await sub(id, "comments").list()).sort((a, b) => a.at - b.at);
  S.doneComment = (id, cid, done) => F.updateDoc(doc("qthink_plans", id, "comments", cid), { done });
  S.listGrades = id => sub(id, "grades").list();
  S.setGrade = (id, gid, o) => F.setDoc(doc("qthink_plans", id, "grades", gid), clean({ ...o, by: S.me.uid, at: now() }));

  S.getRef = async () => Object.fromEntries(rows(await F.getDocs(col("qthink_ref"))).map(r => [r.id, r.items]));
  S.setRef = (name, items) => F.setDoc(doc("qthink_ref", name), { items: clean(items), at: now(), byName: S.me.name });
  S.getStandards = async (subject, band) => { const s = await F.getDoc(doc("qthink_standards", stdKey(subject, band))); return s.exists() ? s.data().items : []; };
  S.setStandards = (subject, band, items) => F.setDoc(doc("qthink_standards", stdKey(subject, band)), { subject, band, items: clean(items), at: now(), byName: S.me.name });
  S.allStandards = async () => rows(await F.getDocs(col("qthink_standards")));
  S.getUnits = async (grade, subject) => { const s = await F.getDoc(doc("qthink_units", `${grade}_${stdKey(subject, "")}`)); return s.exists() ? s.data().items : []; };
  S.setUnits = (grade, subject, items) => F.setDoc(doc("qthink_units", `${grade}_${stdKey(subject, "")}`), { grade, subject, items: clean(items), at: now(), byName: S.me.name });
  S.allUnits = async () => rows(await F.getDocs(col("qthink_units")));
  S.listBank = async grade => rows(await F.getDocs(F.query(col("qthink_bank"), F.where("grade", "==", grade))));
  S.addBank = o => F.addDoc(col("qthink_bank"), clean({ ...o, by: S.me.uid, byName: S.me.name, at: now() }));
  S.delBank = id => F.deleteDoc(doc("qthink_bank", id));
  S.log = what => F.addDoc(col("qthink_logs"), { what, by: S.me.uid, byName: S.me.name, at: now() }).catch(() => {});
  S.listLogs = async () => rows(await F.getDocs(F.query(col("qthink_logs"), F.orderBy("at", "desc"), F.limit(200))));
  return S;
}

export function errText(e) {
  const c = String(e?.code || "");
  if (c.includes("permission-denied")) return "권한이 없어요. 보안 규칙이 게시되었는지, 내 역할과 학년이 맞는지 확인해 주세요.";
  if (c.includes("unauthorized-domain")) return "이 주소가 Firebase 로그인 허용 목록에 없어요. (Authentication → 설정 → 승인된 도메인)";
  if (c.includes("operation-not-allowed") || c.includes("configuration-not-found")) return "Firebase에서 Google 로그인이 아직 켜져 있지 않아요. (Authentication → 로그인 방법)";
  if (c.includes("popup-closed") || c.includes("cancelled-popup")) return "로그인 창이 닫혔어요. 다시 눌러 주세요.";
  if (c.includes("popup-blocked")) return "팝업이 막혀 있어요. 주소창에서 팝업을 허용해 주세요.";
  if (c.includes("resource-exhausted")) return "오늘 쓸 수 있는 데이터 사용량을 넘었어요. 내일 다시 시도해 주세요.";
  if (c.includes("unavailable") || c.includes("network")) return "인터넷 연결을 확인해 주세요.";
  return e?.message || "알 수 없는 오류가 났어요.";
}

/* ---------------------------- 체험판 (이 기기에만 저장) ---------------------------- */
function demoStore() {
  const KEY = "qthink-demo";
  let D = { plans: {}, sub: {}, ref: {}, std: {}, units: {}, bank: {}, logs: [] };
  try { D = Object.assign(D, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch {}
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch {} };
  const nid = () => Math.random().toString(36).slice(2, 10);
  const S = { demo: true, me: { uid: "demo", name: "체험 선생님", email: "", role: "admin", grades: [1, 2, 3, 4, 5, 6] } };
  const subs = (id, n) => ((D.sub[id] ??= {})[n] ??= {});
  const add = (id, n, o) => { const k = nid(); subs(id, n)[k] = clean({ ...o, by: S.me.uid, byName: S.me.name, at: now() }); keep(); return k; };
  const list = o => clean(Object.entries(o || {}).map(([id, v]) => ({ id, ...v })));
  Object.assign(S, {
    watchUser: cb => setTimeout(() => cb(S.me)), signIn: async () => {}, signOut: async () => { location.search = ""; }, token: async () => "",
    sendWish: async () => {}, listUsers: async () => [{ id: "demo", ...S.me }], setUser: async () => {},
    listPlans: async () => list(D.plans),
    getPlan: async id => D.plans[id] ? clean({ id, ...D.plans[id] }) : null,
    createPlan: async p => { const id = nid(); D.plans[id] = clean({ ...p, rev: 1, owner: "demo", ownerName: S.me.name, createdAt: now(), updatedAt: now(), updatedBy: S.me.name }); keep(); return id; },
    savePlan: async (id, patch, rev) => { if (D.plans[id].rev !== rev) throw new ConflictError("다른 곳에서 먼저 고쳤어요."); Object.assign(D.plans[id], clean(patch), { rev: rev + 1, updatedAt: now(), updatedBy: S.me.name }); keep(); return rev + 1; },
    addVersion: async (id, o) => add(id, "versions", o),
    listVersions: async id => list(subs(id, "versions")).sort((a, b) => b.at - a.at).slice(0, 40),
    addComment: async (id, o) => add(id, "comments", { ...o, done: false }),
    listComments: async id => list(subs(id, "comments")).sort((a, b) => a.at - b.at),
    doneComment: async (id, c, done) => { subs(id, "comments")[c].done = done; keep(); },
    listGrades: async id => list(subs(id, "grades")),
    setGrade: async (id, g, o) => { subs(id, "grades")[g] = clean({ ...o, by: S.me.uid, at: now() }); keep(); },
    getRef: async () => clean(D.ref), setRef: async (n, items) => { D.ref[n] = clean(items); keep(); },
    getStandards: async (s, b) => clean(D.std[stdKey(s, b)]?.items || []),
    setStandards: async (subject, band, items) => { D.std[stdKey(subject, band)] = clean({ subject, band, items }); keep(); },
    allStandards: async () => list(D.std),
    getUnits: async (g, s) => clean(D.units[`${g}_${stdKey(s, "")}`]?.items || []),
    setUnits: async (grade, subject, items) => { D.units[`${grade}_${stdKey(subject, "")}`] = clean({ grade, subject, items }); keep(); },
    allUnits: async () => list(D.units),
    listBank: async g => list(D.bank).filter(x => x.grade === g),
    addBank: async o => { D.bank[nid()] = clean({ ...o, by: "demo", byName: S.me.name, at: now() }); keep(); },
    delBank: async id => { delete D.bank[id]; keep(); },
    log: async what => { D.logs.unshift({ what, byName: S.me.name, at: now() }); D.logs.length = Math.min(D.logs.length, 100); keep(); },
    listLogs: async () => clean(D.logs)
  });
  return S;
}

// 기준 자료 처음 넣기 (seed.json → 저장소). 이미 있는 자료는 건드리지 않습니다.
export async function seedInto(S, seed, overwrite = false) {
  const have = await S.getRef(); let n = 0;
  for (const [k, items] of Object.entries(seed.ref)) if (overwrite || !have[k]?.length) { await S.setRef(k, items); n++; }
  const groups = {};
  for (const s of seed.standards) (groups[`${s.subject}|${s.band}`] ??= []).push(s);
  for (const [k, items] of Object.entries(groups)) {
    const [sub, band] = k.split("|"), old = await S.getStandards(sub, band), codes = new Set(old.map(x => x.code));
    const add = items.filter(x => !codes.has(x.code));
    if (add.length) { await S.setStandards(sub, band, [...old, ...add]); n++; }
  }
  return n;
}
export { bandOf };
