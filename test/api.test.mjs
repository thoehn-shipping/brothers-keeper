import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs/promises"; import os from "node:os"; import path from "node:path";
import { createECDH, randomBytes } from "node:crypto";
import { getStore } from "@netlify/blobs"; import { BlobsServer } from "@netlify/blobs/server"; import webpush from "web-push";
import { handle, reminders } from "../lib/server.mjs";
const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bk-")), srv = new BlobsServer({ directory: dir, token: "t" }), { port } = await srv.start(), u = "http://localhost:" + port;
// the local stand-in checks and writes in two steps; the real one does it in one. One write at a time makes it act like the real one
let line = Promise.resolve(); const oneAtATime = (a, o) => o?.method?.toUpperCase() === "PUT" ? (line = line.catch(() => {}).then(() => fetch(a, o))) : fetch(a, o);
const store = getStore({ fetch: oneAtATime, name: "k", siteID: "s", token: "t", edgeURL: u, uncachedEdgeURL: u, consistency: "strong" });
test.after(() => srv.stop());
const T = "my972cq2lijv5j", K = "my8zhvn35bnoyg", D = "my97dad0k1q2w3";
let ip = "1", now, mails = [], mailOn = true, guess = { calories: 520.4, protein: 38 }, asked;
async function call(method, p, body, cookie = "", raw) {
  const r = await handle(new Request("https://x.test/api" + p, { method, headers: { "x-bk": "1", cookie }, body: raw || (body && JSON.stringify(body)) }), { store, ip, code: "our-family", now, ask: async q => { asked = q; return guess; }, mail: async m => { if (mailOn) mails.push(m); return mailOn; } });
  const type = r.headers.get("content-type"); return { s: r.status, b: type === "application/json" ? await r.json() : null, c: (r.headers.get("set-cookie") || "").split(";")[0] };
}
const login = (id, pin) => call("POST", "/login", { code: "Our-Family ", id, pin });
const save = (c, op, col, id, data, at) => call("POST", "/save", { op, col, id, data, at }, c);
let tim, kev;
test("login", async () => {
  assert.equal((await call("GET", "/state")).s, 401);
  assert.equal((await call("POST", "/names", { code: "nope" })).s, 401);
  assert.equal((await call("POST", "/names", { code: "our-family" })).b.people.length, 4);
  tim = (await login(T, "1234")).c; kev = (await login(K, "9999")).c;
  assert.equal((await login(T, "0000")).s, 401);
  const s = (await call("GET", "/state", null, tim)).b;
  assert.equal(s.me, T); assert.equal(s.admin, true); assert.equal(s.lists.people[D].open, true); assert.equal(JSON.stringify(s).includes("pin"), false);
  assert.equal((await call("GET", "/state", null, tim.slice(0, -2) + "xx")).s, 401);
  assert.equal((await call("GET", "/state", null, tim.replace(T, K))).s, 401);
});
test("only your own things", async () => {
  const w = { pid: T, date: "2026-12-30", lb: 190 };
  assert.equal((await save(tim, "set", "weights", T + "_2026-12-30", w)).s, 200);
  assert.equal((await save(kev, "set", "weights", T + "_2026-12-30", { ...w, lb: 1 })).s, 403);
  assert.equal((await save(kev, "delete", "weights", T + "_2026-12-30")).s, 403);
  assert.equal((await save(kev, "set", "goals", T, { pid: T, items: [] })).s, 403);
  assert.equal((await save(tim, "set", "secrets", "x", {})).s, 400);
  const post = { pid: T, date: "2026-12-30", kind: "workout", caption: "3 mile run", at: "x", props: { [K]: true } };
  assert.equal((await save(tim, "set", "posts", "post0001", post)).s, 200);
  const at = { pid: T, date: "2026-12-30" };
  assert.equal((await save(kev, "update", "posts", "post0001", { caption: "lol" }, at)).s, 403);
  assert.equal((await save(kev, "update", "posts", "post0001", { props: { [T]: true } }, at)).s, 403);
  assert.equal((await save(kev, "update", "posts", "post0001", { props: { [K]: true } }, at)).s, 200);
  assert.equal((await save(tim, "update", "posts", "post0001", { caption: "4 mile run" }, at)).s, 200);
  const l = (await call("GET", "/state", null, kev)).b.lists;
  assert.deepEqual(l.posts.post0001.props, { [K]: true }); assert.equal(l.posts.post0001.caption, "4 mile run"); assert.equal(l.weights[T + "_2026-12-30"].lb, undefined); assert.equal(l.weights[T + "_2026-12-30"].pid, T);
  assert.equal((await call("POST", "/resetpin", { id: T }, kev)).s, 403);
});
test("nudge sends a real, encrypted alert at once", async () => {
  const e = createECDH("prime256v1"); e.generateKeys(); const sub = { endpoint: "https://web.push.apple.com/abc", keys: { p256dh: e.getPublicKey("base64url"), auth: randomBytes(16).toString("base64url") } };
  assert.equal((await call("POST", "/alerts", { sub: { ...sub, endpoint: "https://evil.test/x" } }, tim)).s, 400);
  assert.equal((await call("POST", "/alerts", { sub: { ...sub, endpoint: "https://evilpush.apple.com/x" } }, tim)).s, 400);
  assert.equal((await call("POST", "/alerts", { sub }, tim)).s, 200);
  const real = webpush.sendNotification, sent = []; webpush.sendNotification = async (s, body, o) => { const d = webpush.generateRequestDetails(s, body, o); sent.push([s.endpoint, JSON.parse(body), d.headers]); return {}; };
  const n = { from: K, to: T, text: "Show me dinner", at: "2026-12-30T12:00:00Z", seen: false };
  const r = await save(kev, "set", "nudges", T + "_" + K, n);
  assert.equal(r.b.pushed, 1); assert.equal(sent[0][1].title, "Kevin nudged you"); assert.equal(sent[0][1].body, "Show me dinner"); assert.match(sent[0][2].Authorization, /^vapid|^WebPush/);
  assert.equal((await save(kev, "set", "nudges", T + "_" + D, { ...n, from: D })).s, 403);
  assert.equal((await save(tim, "set", "nudges", K + "_" + T, { ...n, from: T, to: K })).b.pushed, 0);
  await save(tim, "set", "nudges", T + "_" + K, { ...n, text: "changed", seen: true });
  const mine = (await call("GET", "/state", null, tim)).b.lists.nudges[T + "_" + K]; assert.equal(mine.seen, true); assert.equal(mine.text, "Show me dinner");
  webpush.sendNotification = async () => { throw Object.assign(new Error("gone"), { statusCode: 410 }); };
  assert.equal((await save(kev, "set", "nudges", T + "_" + K, n)).b.pushed, 0);
  assert.equal((await call("GET", "/state", null, kev)).b.lists.people[T].alerts, false); webpush.sendNotification = real;
});
test("saves at the same moment don't lose anything", async () => {
  const r = await Promise.all(Array.from({ length: 6 }, (_, i) => save(tim, "set", "posts", "same000" + i, { pid: T, date: "2026-12-30", kind: "snack", caption: "s" + i })));
  assert.ok(r.every(x => x.s === 200)); const p = (await call("GET", "/state", null, tim)).b.lists.posts;
  assert.equal(Object.keys(p).filter(k => k.startsWith("same")).length, 6);
});
test("notes are private and scrambled", async () => {
  const id = T + "_2026-12-29"; assert.equal((await save(tim, "set", "notes", id, { pid: T, date: "2026-12-29", text: "my secret note" })).s, 200);
  assert.equal((await save(kev, "set", "notes", id, { pid: K, text: "x" })).s, 403); assert.equal((await save(kev, "delete", "notes", id)).s, 403);
  assert.equal((await call("GET", "/state", null, tim)).b.lists.notes[id].text, "my secret note");
  const k = (await call("GET", "/state", null, kev)).b; assert.deepEqual(k.lists.notes, {}); assert.equal(JSON.stringify(k).includes("secret"), false);
  assert.equal((await store.get("n/" + T + "/2026")).includes("secret"), false);
});
test("calories are private, guesses work", async () => {
  await save(tim, "set", "diet", T, { pid: T, cal: 2400, pro: 170, on: true }); await save(tim, "set", "food", T + "_2026-12-30", { pid: T, items: { a: { cal: 777, pro: 38 } } });
  assert.equal((await save(kev, "set", "diet", T, { pid: K })).s, 403); const l = (await call("GET", "/state", null, tim)).b.lists;
  assert.equal(l.diet[T].cal, 2400); assert.equal(l.food[T + "_2026-12-30"].items.a.cal, 777); const k = (await call("GET", "/state", null, kev)).b.lists; assert.deepEqual(k.food, {}); assert.deepEqual(k.diet, {});
  assert.deepEqual((await call("POST", "/estimate", { what: "Lunch", text: "eggs" }, tim)).b, { cal: 520, pro: 38 });
  const pic = (await call("POST", "/photo", null, kev, new Uint8Array([0xff, 0xd8, 0xff, 9]))).b.id; assert.equal((await call("POST", "/estimate", { what: "Lunch", photo: pic }, tim)).s, 404);
  await call("POST", "/estimate", { what: "Lunch", photo: pic }, kev); assert.ok(asked.image); guess = null; assert.equal((await call("POST", "/estimate", { what: "Lunch", text: "x" }, tim)).s, 502); assert.equal((await call("POST", "/estimate", { what: "Lunch" }, tim)).s, 400);
});
test("likes on check-ins, and no answer by midnight is a bad day", async () => {
  const id = T + "_2027-01-01"; now = new Date("2027-01-02T15:00:00Z"); let l = (await call("GET", "/state", null, tim)).b.lists; assert.deepEqual(l.cheats, {});
  await save(tim, "set", "checks", id, { pid: T, date: "2027-01-01", kept: true }); assert.equal((await save(kev, "update", "checks", id, { props: { [K]: true } })).s, 200); assert.equal((await save(kev, "update", "checks", id, { kept: false })).s, 403);
  now = new Date("2027-01-03T04:59:00Z"); assert.deepEqual((await call("GET", "/state", null, tim)).b.lists.cheats, {});
  now = new Date("2027-01-03T05:01:00Z"); const s = (await call("GET", "/state", null, tim)).b; assert.deepEqual(Object.keys(s.lists.cheats), [K + "_2027-01-01"]); assert.equal(s.lists.cheats[K + "_2027-01-01"].auto, true);
  assert.deepEqual(s.lists.checks[id].props, { [K]: true }); assert.equal((await call("GET", "/rev", null, tim)).b.rev, s.rev); now = undefined;
});
test("private unless you share it, and the server does the hiding", async () => {
  const see = async c => (await call("GET", "/state", null, c)).b.lists, w = T + "_2026-12-30", day = T + "_2026-12-30", set = x => save(tim, "set", "profile", T, { pid: T, ...x });
  await save(tim, "set", "goals", T, { pid: T, items: ["Diet: x"] }); await save(tim, "set", "plans", T, { pid: T, crossfit: 4 }); await save(tim, "set", "aims", T, { pid: T, text: "Hyrox" });
  const none = k => assert.ok(k.weights[w] && !k.weights[w].lb && !k.goals[T] && !k.plans[T] && !k.aims[T] && !k.food[day] && !k.diet[T]);
  none(await see(kev)); const mine = await see(tim); assert.ok(mine.weights[w].lb && mine.goals[T] && mine.plans[T] && mine.diet[T] && mine.aims[T]);
  // choices made before this update: only calories someone chose to show stay shown
  await store.setJSON("own/" + T, { ...(await store.get("own/" + T, { type: "json" })), profile: { [T]: { pid: T, priv: { weight: false, habits: false, goal: false, plan: false, food: false } } } });
  let k = await see(kev); assert.ok(k.diet[T] && !k.goals[T] && !k.plans[T] && !k.aims[T]);
  // the yes or no switches from the version before this meant "my groups"
  await store.setJSON("own/" + T, { ...(await store.get("own/" + T, { type: "json" })), profile: { [T]: { pid: T, share: { habits: true, food: false } } } }); k = await see(kev); assert.ok(k.goals[T] && !k.diet[T]);
  await set({ share: { habits: "group", goal: "all", plan: "nonsense" } }); k = await see(kev); assert.ok(k.goals[T] && k.aims[T].text === "Hyrox" && !k.plans[T] && !k.diet[T]); assert.equal(k.profile[T].share.habits, true);
  await set({ share: { weight: "group" } }); assert.equal((await see(kev)).weights[w].lb, 190);
  await set({ share: {} }); none(await see(kev)); assert.deepEqual((await see(kev)).notes, {}); assert.equal((await save(kev, "set", "profile", T, { pid: K, share: {} })).s, 403);
});
test("month end: tells the loser and the winner, once, when it's final", async () => {
  const s2 = getStore({ fetch: oneAtATime, name: "k2", siteID: "s", token: "t", edgeURL: u, uncachedEdgeURL: u, consistency: "strong" }), keep = {}, off = {};
  await s2.setJSON("people", { [T]: { name: "Tim", at: "2026-12-29T00:00:00Z", pin: "x" }, [K]: { name: "Kevin", at: "2026-12-29T00:00:00Z", pin: "x" }, [D]: { name: "Dad", at: "2027-01-09T00:00:00Z", pin: "x" } });
  const e = createECDH("prime256v1"); e.generateKeys(); for (const [p, n] of [[T, "tim"], [K, "kev"], [D, "dad"]]) await s2.setJSON("subs/" + p, [{ endpoint: "https://web.push.apple.com/" + n, keys: { p256dh: e.getPublicKey("base64url"), auth: randomBytes(16).toString("base64url") }, tz: "America/New_York" }]);
  const d = n => "2027-01-" + String(n).padStart(2, "0"); for (let i = 1; i <= 31; i++) { keep[T + "_" + d(i)] = { kept: true }; if (i === 10) off[K + "_" + d(i)] = {}; else if (i < 31) keep[K + "_" + d(i)] = { kept: true }; }
  const only = (o, p) => Object.fromEntries(Object.entries(o).filter(([k]) => k.startsWith(p))); for (const p of [T, K]) await s2.setJSON(`y/${p}/2027`, { checks: only(keep, p), cheats: only(off, p) });
  const real = webpush.sendNotification; let sent = []; webpush.sendNotification = async (s, b) => { const m = JSON.parse(b); if (m.tag === "bet") sent.push([s.endpoint.split("/").pop(), m.title, m.body]); };
  await reminders(s2, "https://x.test", new Date("2027-02-01T15:00:00Z")); assert.deepEqual(sent, []); // Kevin still has until midnight
  await reminders(s2, "https://x.test", new Date("2027-02-02T14:00:00Z")); await reminders(s2, "https://x.test", new Date("2027-02-02T15:00:00Z"));
  assert.deepEqual(sent, [["tim", "January is over", "Kevin came in last. Look for $10 on Venmo."], ["kev", "January is over", "You came in last. Venmo Tim $10."]]);
  webpush.sendNotification = real;
});
test("8pm reminder: only at 8pm where you are, once, and only what's missing", async () => {
  const e = createECDH("prime256v1"); e.generateKeys(); const keys = { p256dh: e.getPublicKey("base64url"), auth: randomBytes(16).toString("base64url") };
  await call("POST", "/alerts", { sub: { endpoint: "https://web.push.apple.com/tim", keys }, tz: "America/New_York" }, tim); await call("POST", "/alerts", { sub: { endpoint: "https://web.push.apple.com/kev", keys }, tz: "America/Los_Angeles" }, kev);
  await save(tim, "set", "posts", "lunch001", { pid: T, date: "2026-12-30", kind: "meal", slot: "lunch", caption: "eggs" });
  const real = webpush.sendNotification, sent = []; webpush.sendNotification = async (s, b) => { sent.push([s.endpoint.split("/").pop(), JSON.parse(b).body]); };
  assert.deepEqual(await reminders(store, "https://x.test", new Date("2026-12-31T00:00:05Z")), []);
  assert.deepEqual(await reminders(store, "https://x.test", new Date("2026-12-31T01:00:05Z")), [T]); assert.deepEqual(await reminders(store, "https://x.test", new Date("2026-12-31T01:30:00Z")), []);
  assert.deepEqual(sent, [["tim", "Not logged yet: breakfast and dinner."]]);
  assert.deepEqual(await reminders(store, "https://x.test", new Date("2026-12-31T04:00:05Z")), [K]);
  // the morning checklist comes at 7:00 unless you pick another time, once, and not if it's all done
  sent.length = 0; const at = s => reminders(store, "https://x.test", new Date(s));
  await save(tim, "set", "goals", T, { pid: T, habits: [{ id: "habit001", t: "Diet: clean", rem: true, on: true }, { id: "habit002", t: "Sleep: 10:30", rem: false, on: true }, { id: "habit003", t: "Run", rem: true, on: false }] });
  assert.deepEqual(await at("2026-12-31T11:30:05Z"), []); assert.deepEqual(await at("2026-12-31T12:00:05Z"), [T]); assert.deepEqual(await at("2026-12-31T12:30:05Z"), []);
  assert.deepEqual(sent, [["tim", "☐ Weigh in\n☐ Streak check: did yesterday's streak continue or break?\n• Diet: clean"]]);
  assert.equal((await call("POST", "/me", { rem: { time: "6:15" } }, kev)).s, 400); assert.equal((await call("POST", "/me", { rem: { time: "05:30" } }, kev)).s, 200);
  await save(kev, "set", "weights", K + "_2026-12-31", { pid: K, date: "2026-12-31", lb: 200 }); sent.length = 0;
  assert.deepEqual(await at("2026-12-31T13:30:05Z"), [K]); assert.match(sent[0][1], /^✓ Weigh in\n☐ Streak/);
  await save(kev, "set", "checks", K + "_2026-12-31", { pid: K, date: "2026-12-31", kept: true }); await save(kev, "set", "weights", K + "_2027-01-01", { pid: K, date: "2027-01-01", lb: 200 });
  assert.deepEqual(await at("2027-01-01T13:30:05Z"), []);
  webpush.sendNotification = real;
});
test("photos, import, pin reset, too many tries", async () => {
  const id = (await call("POST", "/photo", null, tim, new Uint8Array([0xff, 0xd8, 0xff, 1]))).b.id;
  assert.equal((await call("GET", "/photo/" + id)).s, 401); assert.equal((await call("GET", "/photo/" + id, null, kev)).s, 200); assert.equal((await call("DELETE", "/photo/" + id, null, kev)).s, 403);
  assert.equal((await call("POST", "/photo", null, tim, new TextEncoder().encode("<html>"))).s, 400);
  assert.equal((await call("POST", "/import", { docs: [{ col: "goals", id: K, data: { pid: K, items: ["Sleep: 10"] } }] }, tim)).b.added, 1);
  assert.equal((await call("POST", "/resetpin", { id: K }, tim)).s, 200); assert.equal((await call("GET", "/state", null, kev)).s, 401);
  ip = "9"; let last; for (let i = 0; i < 11; i++) last = await call("POST", "/names", { code: "guess" + i }); assert.equal(last.s, 429);
});

// ---------- groups ----------
const st = async c => (await call("GET", "/state", null, c)).b.lists, tok = l => l.split("join=")[1];
let amy, A;
test("the board that was there is Tim's group, and nothing else changed", async () => {
  ip = "20"; kev = (await login(K, "9999")).c; const l = await st(tim), g = l.groups.family;
  assert.equal(g.owner, T); assert.deepEqual(g.members.slice(0, 2), [K, T]); assert.equal(g.members.length, 4); assert.equal(l.posts.post0001.caption, "4 mile run");
});
test("invites: 7 days, one use, resend and take back by the sender only", async () => {
  const inv = (c, email, gid = "family") => call("POST", "/invite", { gid, email }, c);
  assert.equal((await inv(kev, "nope")).s, 400); const r = (await inv(kev, "Amy@Mail.com")).b; assert.equal(r.sent, true); assert.equal(mails.at(-1).to, "amy@mail.com"); assert.ok(mails.at(-1).link.includes("#join="));
  const v = (await st(kev)).groups.family.invites[0]; assert.ok(Math.abs(v.exp - Date.now() - 7 * 864e5) < 5000); assert.deepEqual((await st(tim)).groups.family.invites, []);
  assert.equal((await call("POST", "/invite/revoke", { id: v.id }, tim)).s, 403); assert.equal((await call("POST", "/invite/resend", { id: v.id }, tim)).s, 403);
  const two = (await call("POST", "/invite/resend", { id: v.id }, kev)).b; assert.equal((await call("POST", "/join/look", { token: tok(r.link) })).s, 410);
  const look = (await call("POST", "/join/look", { token: tok(two.link) })).b; assert.deepEqual(look, { group: "Tim, Kevin, Dad, Sean", from: "Kevin", email: "amy@mail.com", known: false });
  assert.equal(JSON.stringify(await store.get("invites")).includes(tok(two.link)), false);
  await call("POST", "/invite/revoke", { id: v.id }, kev); assert.equal((await call("POST", "/join", { token: tok(two.link), name: "Amy", pin: "123456" })).s, 410);
  const three = (await inv(kev, "amy@mail.com")).b, real = Date.now; Date.now = () => real() + 8 * 864e5; assert.equal((await call("POST", "/join/look", { token: tok(three.link) })).s, 410); Date.now = real;
});
test("a second group: private, posts go to both, and outsiders see nothing", async () => {
  const g2 = (await call("POST", "/group", { name: "Gym", rules: "Show up" }, tim)).b.id; assert.equal((await st(kev)).groups[g2], undefined);
  assert.equal((await call("POST", "/group/edit", { gid: g2, name: "x" }, kev)).s, 403); assert.equal((await call("POST", "/invite", { gid: g2, email: "a@b.co" }, kev)).s, 403);
  mailOn = false; const r = (await call("POST", "/invite", { gid: g2, email: "amy@mail.com" }, tim)).b; assert.equal(r.sent, false); mailOn = true;
  assert.equal((await call("POST", "/join", { token: tok(r.link), name: "Tim", pin: "123456" })).s, 400); assert.equal((await call("POST", "/join", { token: tok(r.link), name: "Amy", pin: "1234" })).s, 400);
  const j = await call("POST", "/join", { token: tok(r.link), name: "Amy", pin: "123456", tz: "America/Chicago" }); assert.equal(j.s, 200); amy = j.c; A = j.b.me;
  assert.equal((await call("POST", "/join", { token: tok(r.link), name: "Bob", pin: "123456" })).s, 410);
  const a = await st(amy); assert.deepEqual(Object.keys(a.people).sort(), [A, T].sort()); assert.deepEqual(Object.keys(a.groups), [g2]); assert.ok(!JSON.stringify(a).includes("mail.com\",\"pub\":true"));
  assert.ok(a.posts.post0001 && !Object.values(a.posts).some(p => p.pid === K)); assert.equal((await st(kev)).people[A], undefined);
  await save(tim, "set", "posts", "both0001", { pid: T, date: "2026-12-31", kind: "snack", caption: "x", groups: ["fake"] }); assert.deepEqual((await st(amy)).posts.both0001.groups.sort(), ["family", g2].sort());
  const kp = { pid: K, date: "2026-12-31", kind: "snack", caption: "k" }; await save(kev, "set", "posts", "kevs0001", kp);
  assert.equal((await save(amy, "update", "posts", "kevs0001", { props: { [A]: "🔥" } }, kp)).s, 403); assert.equal((await call("POST", "/comment", { on: "posts/kevs0001", pid: K, date: kp.date, text: "hi" }, amy)).s, 403);
  assert.equal((await save(amy, "set", "nudges", K + "_" + A, { from: A, to: K, text: "hey", at: "x", seen: false })).s, 403);
  const pic = (await call("POST", "/photo", null, kev, new Uint8Array([0xff, 0xd8, 0xff, 5]))).b.id; assert.equal((await call("GET", "/photo/" + pic, null, amy)).s, 404); assert.equal((await call("GET", "/photo/" + pic, null, tim)).s, 200);
  // public: now anyone on the app can see him
  await call("POST", "/me", { pub: true, chose: true }, kev); let o = (await st(amy)).posts.kevs0001; assert.equal(o.hid, true); assert.equal(o.caption, undefined); assert.equal(o.kind, "snack");
  assert.equal((await save(amy, "update", "posts", "kevs0001", { props: { [A]: "🔥" } }, kp)).s, 403); assert.equal((await call("POST", "/comment", { on: "posts/kevs0001", pid: K, date: kp.date, text: "hi" }, amy)).s, 403); assert.equal((await call("GET", "/photo/" + pic, null, amy)).s, 404);
  const old = (await call("GET", "/posts?from=2026-12-01&to=2027-01-01", null, amy)).b.posts; assert.equal(old.kevs0001.caption, undefined); await call("POST", "/comment", { on: "posts/kevs0001", pid: K, date: kp.date, text: "insiders" }, tim); assert.equal(JSON.stringify((await st(amy)).comments).includes("insiders"), false);
  await save(kev, "set", "profile", K, { pid: K, share: { posts: "all", habits: "group" } }); await save(kev, "set", "goals", K, { pid: K, items: ["Kev habit"] }); o = await st(amy); assert.equal(o.posts.kevs0001.caption, "k"); assert.equal(o.goals[K], undefined); assert.ok((await st(tim)).goals[K]); assert.equal((await call("GET", "/photo/" + pic, null, amy)).s, 200);
  await save(kev, "set", "profile", K, { pid: K, share: { posts: "me" } }); assert.equal((await st(tim)).posts.kevs0001.hid, true); assert.equal((await st(kev)).posts.kevs0001.caption, "k"); await save(kev, "set", "profile", K, { pid: K, share: { posts: "all" } }); assert.equal((await save(amy, "update", "posts", "kevs0001", { props: { [A]: "🔥" } }, kp)).s, 200);
  assert.equal((await st(tim)).names[A], undefined); await call("POST", "/me", { pub: false }, kev); assert.equal((await st(amy)).posts.kevs0001, undefined);
});
test("reactions and comments", async () => {
  const at = { pid: T, date: "2026-12-31" }, on = { on: "posts/both0001", ...at };
  assert.equal((await save(amy, "update", "posts", "both0001", { props: { [A]: "👏" } }, at)).s, 200); assert.equal((await save(amy, "update", "posts", "both0001", { props: { [A]: "<b>" } }, at)).s, 403);
  const c = (await call("POST", "/comment", { ...on, text: "nice work" }, amy)).b.id; assert.ok(c); assert.equal((await call("POST", "/comment", { ...on, text: " " }, amy)).s, 400);
  const k = await st(kev); assert.equal(k.comments[c].text, "nice work"); assert.equal(k.names[A].name, "Amy"); assert.equal(k.posts.both0001.props[A], "👏");
  assert.equal((await call("POST", "/comment/delete", { ...on, id: c }, kev)).s, 403); assert.equal((await call("POST", "/comment/delete", { ...on, id: c }, tim)).s, 200); assert.equal((await st(amy)).comments[c], undefined);
  await save(tim, "set", "weights", T + "_2026-12-31", { pid: T, date: "2026-12-31", lb: 188.7 }); assert.equal((await save(kev, "update", "weights", T + "_2026-12-31", { props: { [K]: "💪" } })).s, 200);
  const kw = (await st(kev)).weights; assert.ok(kw[T + "_2026-12-31"]); assert.equal(JSON.stringify(kw).includes("188.7"), false); assert.ok(Object.entries(kw).every(([k, x]) => k.startsWith(K) || !("lb" in x)));
});
test("email login, forgotten PIN, and the family list never shows invited people", async () => {
  ip = "30"; assert.equal((await call("POST", "/elogin", { email: "AMY@mail.com", pin: "123456" })).b.me, A); assert.equal((await call("POST", "/elogin", { email: "amy@mail.com", pin: "000000" })).s, 401);
  assert.equal((await call("POST", "/me", { email: "amy@mail.com" }, tim)).s, 400); await call("POST", "/me", { email: "tim@mail.com" }, tim); assert.equal((await call("POST", "/elogin", { email: "tim@mail.com", pin: "1234" })).s, 401);
  assert.equal(JSON.stringify(await st(kev)).includes("tim@mail.com"), false); assert.equal((await call("POST", "/names", { code: "our-family" })).b.people.length, 4); assert.equal((await login(A, "123456")).s, 400);
  await call("POST", "/forgot", { email: "amy@mail.com" }); const t2 = mails.at(-1).link.split("pin=")[1]; assert.equal((await call("POST", "/newpin", { token: t2, pin: "654321" })).b.me, A);
  assert.equal((await call("POST", "/newpin", { token: t2, pin: "654321" })).s, 410); assert.equal((await call("GET", "/state", null, amy)).s, 401); amy = (await call("POST", "/elogin", { email: "amy@mail.com", pin: "654321" })).c;
});
test("removing, leaving, and who takes over", async () => {
  const r = (await call("POST", "/invite", { gid: "family", email: "amy@mail.com" }, tim)).b; assert.equal((await call("POST", "/join", { token: tok(r.link) }, amy)).s, 200); assert.equal(Object.keys((await st(amy)).groups).length, 2);
  assert.equal((await call("POST", "/group/remove", { gid: "family", pid: D }, kev)).s, 403); assert.equal((await call("POST", "/group/remove", { gid: "family", pid: D }, tim)).s, 200); assert.equal((await st(tim)).groups.family.members.includes(D), false);
  await call("POST", "/group/leave", { gid: "family" }, tim); let g = (await st(kev)).groups.family; assert.equal(g.owner, K); assert.equal(g.news.admin, K); assert.equal(g.news.left, "Tim"); // Kevin was there before Amy
  await call("POST", "/group/leave", { gid: "family" }, kev); g = (await st(amy)).groups.family; assert.equal(g.owner, A); // Sean hasn't joined, so it skips him
  assert.equal((await st(kev)).people[A], undefined); assert.equal((await st(tim)).posts.post0001.caption, "4 mile run");
});
test("habits: five in use, archived ones are kept", async () => {
  const h = (n, x = {}) => ({ id: "habit00" + n, t: "H" + n, rem: true, on: true, ...x }), put = l => save(tim, "set", "goals", T, { pid: T, habits: l });
  assert.equal((await put([1, 2, 3, 4, 5, 6].map(n => h(n)))).s, 400); assert.equal((await put([h(1), h(2, { on: false }), h(3, { gone: true })])).s, 200);
  assert.deepEqual((await st(tim)).goals[T].items, ["H1"]); assert.equal((await st(tim)).goals[T].habits.length, 3); assert.equal((await st(amy)).goals[T], undefined); await save(tim, "set", "profile", T, { pid: T, share: { habits: "group" } }); assert.deepEqual((await st(amy)).goals[T].items, ["H1"]); assert.equal((await st(amy)).goals[T].habits, undefined);
});

test("finding groups, asking to join, and in-app invites", async () => {
  const post = (p, b, c) => call("POST", p, b, c), find = async (c, q = "") => (await post("/group/find", { q }, c)).b.found;
  const a = (await post("/group", { name: "", prizes: "Dinner" }, kev)).b.id; assert.equal((await st(kev)).groups[a].name, "Kevin");
  let f = (await find(tim)).find(x => x.id === a); assert.deepEqual(f, { id: a, name: "Kevin's group", admin: "Kevin", size: 1, asked: false }); assert.equal((await find(tim, "zzz")).length, 0); assert.equal((await find(tim, "kevin")).length, 1);
  assert.equal((await post("/group/ask", { gid: a }, tim)).s, 200); assert.equal((await find(tim)).find(x => x.id === a).asked, true); assert.equal((await st(tim)).groups[a], undefined);
  assert.deepEqual((await st(kev)).groups[a].asks, [{ pid: T, name: "Tim" }]); assert.equal((await post("/group/letin", { gid: a, pid: T }, tim)).s, 403); assert.equal((await post("/group/letin", { gid: a, pid: A }, kev)).s, 410);
  assert.equal((await post("/group/letin", { gid: a, pid: T }, kev)).s, 200); assert.equal((await st(tim)).groups[a].name, "Kevin, Tim"); assert.deepEqual((await st(tim)).groups[a].asks, []);
  await post("/group/ask", { gid: a }, amy); await post("/group/turnaway", { gid: a, pid: A }, kev); assert.deepEqual((await st(kev)).groups[a].asks, []);
  await post("/group/edit", { gid: a, hide: true }, kev); assert.equal((await find(amy)).some(x => x.id === a), false); assert.equal((await post("/group/ask", { gid: a }, amy)).s, 404); assert.equal((await st(kev)).groups[a].prizes, "Dinner");
  // Tim shares a group with Amy, Kevin doesn't
  assert.equal((await post("/invite/person", { gid: a, pid: A }, kev)).s, 400); assert.equal((await post("/invite/person", { gid: a, pid: A }, tim)).s, 200);
  const [id, c] = Object.entries((await st(amy)).calls)[0]; assert.equal(c.from, "Tim"); assert.equal((await post("/invite/accept", { id }, kev)).s, 410); assert.equal((await st(tim)).groups[a].invites[0].email, "Amy");
  assert.equal((await post("/invite/accept", { id }, amy)).b.gid, a); assert.equal((await st(amy)).groups[a].members.length, 3); assert.deepEqual((await st(amy)).calls, {});
});
