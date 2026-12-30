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
let ip = "1", now, guess = { calories: 520.4, protein: 38 }, asked;
async function call(method, p, body, cookie = "", raw) {
  const r = await handle(new Request("https://x.test/api" + p, { method, headers: { "x-bk": "1", cookie }, body: raw || (body && JSON.stringify(body)) }), { store, ip, code: "our-family", now, ask: async q => { asked = q; return guess; } });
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
  assert.deepEqual(l.posts.post0001.props, { [K]: true }); assert.equal(l.posts.post0001.caption, "4 mile run"); assert.equal(l.weights[T + "_2026-12-30"].lb, 190);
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
  assert.equal(l.diet[T].cal, 2400); assert.equal(l.food[T + "_2026-12-30"].items.a.cal, 777); const k = JSON.stringify((await call("GET", "/state", null, kev)).b); assert.ok(!k.includes("777") && !k.includes("2400"));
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
test("privacy switches are enforced by the server", async () => {
  const see = async c => (await call("GET", "/state", null, c)).b.lists, w = T + "_2026-12-30", set = priv => save(tim, "set", "profile", T, { pid: T, priv });
  await save(tim, "set", "goals", T, { pid: T, items: ["Diet: x"] }); await save(tim, "set", "plans", T, { pid: T, crossfit: 4 });
  let k = await see(kev); assert.ok(k.weights[w] && k.goals[T] && k.plans[T]); assert.ok(!k.food[w] && !k.diet[T]);
  await set({ weight: true, habits: true, plan: true, food: true }); k = await see(kev); assert.ok(!k.weights[w] && !k.goals[T] && !k.plans[T] && !k.food[w] && !k.diet[T]);
  const mine = await see(tim); assert.ok(mine.weights[w] && mine.goals[T] && mine.plans[T] && mine.diet[T]);
  await save(tim, "set", "aims", T, { pid: T, text: "Hyrox" }); assert.equal((await see(kev)).aims[T].text, "Hyrox"); await set({ goal: true }); assert.ok(!(await see(kev)).aims[T] && (await see(tim)).aims[T]);
  await set({ food: false }); k = await see(kev); assert.ok(k.weights[w] && k.food[w].items.a.cal === 777 && k.diet[T].cal === 2400); assert.deepEqual(k.notes, {});
  await set({}); k = await see(kev); assert.ok(!k.food[w]); assert.equal((await save(kev, "set", "profile", T, { pid: K, priv: {} })).s, 403);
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
  // 8am: Kevin weighed in, Tim didn't
  sent.length = 0; await save(kev, "set", "weights", K + "_2026-12-31", { pid: K, date: "2026-12-31", lb: 200 });
  assert.deepEqual(await reminders(store, "https://x.test", new Date("2026-12-31T13:00:05Z")), [T]); assert.deepEqual(await reminders(store, "https://x.test", new Date("2026-12-31T16:00:05Z")), []);
  assert.deepEqual(sent, [["tim", "Time to weigh in and check in on yesterday."]]);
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
