// Logging in, saving, staying up to date, and phone alerts.
{
const $ = i => document.getElementById(i);
const say = t => (window.keeper.toast || console.log)(t);
const COLORS = 8, CHECK_EVERY = 20000;

async function api(path, { method = "GET", body, raw } = {}) {
  let r;
  try { r = await fetch("/api" + path, { method, headers: { "x-bk": "1", ...(raw ? {} : { "content-type": "application/json" }) }, body: raw || (body && JSON.stringify(body)) }); }
  catch { throw { say: "No connection. Check your signal and try again." }; }
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw { status: r.status, say: out.error || "That didn't work. Try again." };
  return out;
}

/* ---------- the board's data ---------- */
let me = null, rev = null, admin = false, lists = {}, older = {};
const watchers = [];
const tests = { ">=": (a, b) => a >= b, "<": (a, b) => a < b, "==": (a, b) => a === b };
const pick = (col, rules) => Object.entries(lists[col] || {}).filter(([, d]) => rules.every(([f, op, v]) => tests[op](d[f], v)));
const snap = rows => ({ docs: rows.map(([id, d]) => ({ id, data: () => d })), size: rows.length, empty: !rows.length });
const tellAll = col => { for (const w of watchers) if (!col || w.col === col) w.fn(snap(pick(w.col, w.rules))); };

function query(col, rules = []) {
  return {
    where: (f, op, v) => query(col, [...rules, [f, op, v]]),
    onSnapshot(fn) { watchers.push({ col, rules, fn }); if (rev !== null) fn(snap(pick(col, rules))); },
    async get() {
      const from = rules.find(r => r[1] === ">=")[2], to = rules.find(r => r[1] === "<")[2];
      const { posts } = await api(`/posts?from=${from}&to=${to}`);
      Object.assign(older, posts);
      return snap(Object.entries(posts));
    },
  };
}
function doc(path) {
  const [col, id] = path.split("/");
  const send = async (op, data) => {
    const now = (lists[col] || {})[id] || (col === "posts" && older[id]);
    const out = await api("/save", { method: "POST", body: { op, col, id, data, at: now ? { pid: now.pid, date: now.date } : undefined } });
    const l = lists[col] ??= {};
    if (op === "delete") delete l[id];
    else if (op === "set") l[id] = data;
    else if (now) l[id] = { ...now, ...data, props: { ...now.props, ...data.props } };
    if (col !== "nudges" || data?.to === me) tellAll(col); else delete l[id];
    return out;
  };
  return { set: d => send("set", d), update: d => send("update", d), delete: () => send("delete") };
}
const db = { doc, collection: c => query(c) };
const assets = { upload: b => api("/photo", { method: "POST", raw: b }), delete: id => api("/photo/" + id, { method: "DELETE" }) };

let loading = null;
function load() {
  return loading ??= (async () => {
    try { const s = await api("/state"); ({ me, admin, rev, lists } = s); tellAll(); bars(); navigator.clearAppBadge?.().catch(() => {}); }
    finally { loading = null; }
  })();
}
async function check() {
  if (document.hidden || !me) return;
  try { if ((await api("/rev")).rev !== rev) await load(); }
  catch (e) { if (e.status === 401) location.reload(); }
}
setInterval(check, CHECK_EVERY);
document.addEventListener("visibilitychange", check);
addEventListener("online", check);

let done;
window.keeper = { api, load: () => load(), ready: new Promise(r => done = r) };
const enter = async () => { await load(); $("login").hidden = true; if (lists.mine?.[me]) api("/me", { method: "POST", body: { tz: tzNow() } }).catch(() => {}); done({ db, assets, uid: me }); syncAlerts(); };

/* ---------- logging in ---------- */
const hash = k => new RegExp("[#&]" + k + "=([\\w-]{20,60})").exec(location.hash)?.[1] || "", tzNow = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
let token = hash("join"); const pinToken = hash("pin");
const installed = () => matchMedia("(display-mode:standalone)").matches || navigator.standalone === true;
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let code = "", who = null;
function step(id) {
  $("msg").hidden = true; $("login").hidden = false;
  for (const s of ["install", "codeForm", "whoStep", "pinForm", "emailForm", "joinForm", "joined", "newPinForm"]) $(s).hidden = s !== id;
  $(id).querySelector("input:not([type=file])")?.focus();
}
const form = (id, fn) => $(id).onsubmit = async e => {
  e.preventDefault(); const b = e.submitter || $(id).querySelector(".go,button"); if (b.disabled) return; b.disabled = true;
  try { await fn(); } catch (err) { say(err.say || "That didn't work. Try again."); } finally { b.disabled = false; }
};
form("codeForm", async () => {
  code = $("code").value; const { people } = await api("/names", { method: "POST", body: { code } });
  $("who").replaceChildren(...people.map((p, i) => {
    const b = document.createElement("button"), s = document.createElement("small");
    b.className = "c" + i % COLORS; b.textContent = "I'm " + p.name; s.textContent = p.open ? "First time" : "Already set up"; b.append(s);
    b.onclick = () => pinStep(p); return b;
  }));
  step("whoStep");
});
function pinStep(p) {
  who = p; const fresh = !p || p.open;
  $("pinTitle").textContent = p ? "Hi, " + p.name : "Join the board";
  $("pinHow").textContent = fresh ? "Make up a PIN, 4 to 8 numbers. You'll need it if you get a new phone." : "Type the PIN you made.";
  $("nameWrap").hidden = !!p; $("newNameIn").required = !p; $("pin").value = "";
  step("pinForm");
}
$("newName").onclick = () => pinStep(null);
$("pinBack").onclick = () => step("whoStep");
$("skipInstall").onclick = () => step("codeForm");
form("pinForm", async () => {
  await api("/login", { method: "POST", body: { code, id: who?.id, name: $("newNameIn").value, pin: $("pin").value } });
  await enter();
});
$("byEmail").onclick = () => step("emailForm"); $("toCode").onclick = () => step("codeForm");
form("emailForm", async () => { await api("/elogin", { method: "POST", body: { email: $("emIn").value, pin: $("emPin").value } }); await enter(); await joinNow(); });
$("forgot").onclick = async () => {
  const email = $("emIn").value.trim(); if (!email) return say("Type your email first.");
  try { await api("/forgot", { method: "POST", body: { email } }); say("If that email has an account, a link is on its way."); } catch (e) { say(e.say); }
};
form("newPinForm", async () => { await api("/newpin", { method: "POST", body: { token: pinToken, pin: $("newPin").value } }); history.replaceState(null, "", "/"); await enter(); });
/* invitations */
let invite = null;
async function look() {
  try { invite = await api("/join/look", { method: "POST", body: { token } }); } catch (e) { token = ""; history.replaceState(null, "", "/"); step("codeForm"); return say(e.say); }
  if (invite.known) { $("emIn").value = invite.email; $("emailHow").textContent = `${invite.from} invited you to ${invite.group}. Log in to join.`; return step("emailForm"); }
  $("joinTitle").textContent = "Create your profile"; $("joinHow").textContent = `${invite.from} invited you to ${invite.group}. You'll log in as ${invite.email} with the PIN you make here.`; step("joinForm");
}
form("joinForm", async () => {
  await api("/join", { method: "POST", body: { token, name: $("joinName").value, pin: $("joinPin").value, tz: tzNow() } });
  token = ""; history.replaceState(null, "", "/"); if (iphone && !installed()) step("joined"); else await enter();
});
$("joinedGo").onclick = () => enter().catch(e => say(e.say));
// already logged in: an invitation adds one more group
async function joinNow(t = token) {
  if (!t) return; token = ""; history.replaceState(null, "", "/");
  try { const { gid } = await api("/join", { method: "POST", body: { token: t } }); await load(); window.keeper.show?.(gid); say("You joined " + lists.groups[gid].name + "."); } catch (e) { say(e.say || "Try again."); }
}
window.keeper.join = joinNow; addEventListener("hashchange", () => { const t = hash("join"); if (t && me) joinNow(t); });
(async () => {
  if (pinToken) { $("msg").hidden = true; return step("newPinForm"); }
  try { await enter(); await joinNow(); }
  catch (e) {
    if (e.status === 401 && token) await look();
    else if (e.status === 401) step(iphone && !installed() ? "install" : "codeForm");
    else { $("msg").hidden = false; $("msg").textContent = e.say || "Can't open the board. Close the app and try again."; }
  }
})();

/* ---------- alerts ---------- */
const can = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const worker = can ? navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready) : null;
if (can) navigator.serviceWorker.addEventListener("message", () => load().catch(() => {}));
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
let on = false;
async function subscribe() {
  const reg = await worker, { key } = await api("/alerts"), k = bytes(key);
  let sub = await reg.pushManager.getSubscription();
  const old = sub?.options?.applicationServerKey;
  if (old && String(new Uint8Array(old)) !== String(k)) { await sub.unsubscribe(); sub = null; }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k });
  await api("/alerts", { method: "POST", body: { sub: sub.toJSON(), tz: tzNow() } });
  on = true; bars();
}
// each time the app opens, make sure the server still has this phone
async function syncAlerts() {
  try { if (can && Notification.permission === "granted" && localStorage.getItem("alerts") !== "off") await subscribe(); } catch (e) { console.warn(e); }
  bars();
}
async function turnOn() {
  if (!can) return say(iphone && !installed() ? "Add the app to your home screen first, then open it from there." : "This browser can't get alerts.");
  const answer = await Notification.requestPermission();
  if (answer !== "granted") { bars(); return say("Alerts are blocked. Turn them on in your phone's Settings, under Notifications."); }
  try { localStorage.setItem("alerts", "on"); await subscribe(); say("Alerts are on."); }
  catch (e) { console.warn(e); say(e.say || "Alerts didn't turn on. Try again."); }
}
async function turnOff() {
  const sub = await (await worker).pushManager.getSubscription();
  if (sub) { await api("/alerts/off", { method: "POST", body: { endpoint: sub.endpoint } }); await sub.unsubscribe(); }
  localStorage.setItem("alerts", "off"); on = false; bars();
}
function bars() {
  if (!me) return;
  $("alertBar").hidden = on || !can || Notification.permission !== "default";
  $("alertState").textContent = on ? "On. You get nudges, a heads up when someone has a bad day, comments on your posts, your morning checklist and an 8pm reminder to log your day. The reminders skip you if it's already done."
    : !can ? (iphone && !installed() ? "Add the app to your home screen and open it from there to get alerts." : "This browser can't get alerts.")
    : Notification.permission === "denied" ? "Blocked. Turn them on in your phone's Settings, under Notifications." : "Off.";
  $("alertSwitch").textContent = on ? "Turn off alerts" : "Turn on alerts"; $("alertSwitch").className = on ? "" : "go"; $("alertSwitch").hidden = !can;
  $("alertTest").hidden = !on;
  $("morningTest").hidden = $("eveningTest").hidden = !on || !/--|^localhost$/.test(location.hostname);
  $("adminBox").hidden = !admin;
}
$("alertOn").onclick = turnOn;
$("alertSwitch").onclick = () => on ? turnOff().then(() => say("Alerts are off."), e => say(e.say || "Try again.")) : turnOn();
$("alertTest").onclick = async () => { try { say((await api("/alerts/test", { method: "POST" })).pushed ? "Sent. Check your lock screen." : "It didn't go through. Turn alerts off and on again."); } catch (e) { say(e.say); } };

for (const when of ["morning", "evening"]) $(when + "Test").onclick = async () => { try { const o = await api("/alerts/" + when, { method: "POST" }); say(o.pushed ? "Sent. Check your lock screen." : "Nothing sent: it's already logged."); } catch (e) { say(e.say); } };

/* ---------- settings ---------- */
$("gear").onclick = () => {
  if (!me) return; bars();
  $("resetWho").replaceChildren(...Object.entries(lists.people).filter(([p, x]) => p !== me && !x.open).map(([p, x]) => new Option(x.name, p)));
  $("resetForm").hidden = !$("resetWho").options.length; $("settings").showModal();
};
form("resetForm", async () => { const s = $("resetWho"), n = s.selectedOptions[0].text; const o = await api("/resetpin", { method: "POST", body: { id: s.value } }); if (o.link) { await navigator.clipboard?.writeText(o.link).catch(() => {}); return say("Link copied. Send it to " + n + ". It works for one day."); } say(n + " can now log in and make a new PIN."); await load(); $("settings").close(); });
form("importForm", async () => {
  const f = $("importFile").files[0]; if (!f) return say("Choose the file first.");
  let docs; try { docs = JSON.parse(await f.text()).docs; } catch { return say("That's not the right file."); }
  const { added } = await api("/import", { method: "POST", body: { docs } }); say(added + " things brought in."); await load(); $("settings").close();
});
$("logout").onclick = async () => { try { if (on) await turnOff(); localStorage.removeItem("alerts"); await api("/logout", { method: "POST" }); location.reload(); } catch (e) { say(e.say || "Try again."); } };
}
