// Groups: who's in them, who runs them, and who may see whom. No storage in here, just the rules.
//
// A group: { id, name, photo, rules, prizes, owner, at, bet, members: { person: { invited, joined, by } }, news }
//   hide     true keeps it out of search. A group with no name goes by the names of its members
//   invited  decides who takes over when the admin leaves. bet: the $10 month-end bet (the first group only)
export const FIRST = "family";
export const firstGroup = (all, owner) => ({ [FIRST]: {
  id: FIRST, name: "", photo: "", owner, bet: true, at: "2026-12-29T17:32:39.663Z",
  rules: "Check in every morning for the day before. No answer by midnight is a Bad Day.",
  prizes: "Each month, the shortest best streak pays everyone else $10.",
  members: Object.fromEntries(Object.entries(all).map(([p, x]) => [p, { invited: x.at }])),
} });
export const inGroup = (g, p) => !!g && Object.hasOwn(g.members, p);
export const groupsOf = (G, p) => Object.values(G).filter(g => inGroup(g, p));
export const byInvite = g => Object.entries(g.members).sort((a, b) => String(a[1].invited).localeCompare(String(b[1].invited))).map(x => x[0]);
export const mates = (G, p) => new Set(groupsOf(G, p).flatMap(g => Object.keys(g.members)));
// you, everyone who shares a group with you, and anyone whose account is public
export function visible(G, all, me) { const m = mates(G, me).add(me); return Object.keys(all).filter(p => m.has(p) || all[p].pub && all[p].pin); }
// Takes someone out. If they ran the group, the earliest-invited person who has joined takes over.
export function takeOut(g, pid, all, now = new Date().toISOString()) {
  delete g.members[pid];
  if (g.owner !== pid) return null;
  g.owner = byInvite(g).find(p => all[p]?.pin) || null;
  if (g.owner) g.news = { at: now, admin: g.owner, left: all[pid]?.name || "" };
  return g.owner;
}

const given = g => g.id === FIRST && g.name === "Brother's Keeper" && !g.named ? "" : g.name; // the first group was named for everyone at the start, so that doesn't count
export const plainName = given;
export function nameOf(g, all) {
  if (given(g)) return given(g);
  const names = [g.owner, ...byInvite(g).filter(p => p !== g.owner)].filter(p => p && Object.hasOwn(all, p)).map(p => all[p].name);
  return names.slice(0, 5).join(", ") + (names.length > 5 ? " +" + (names.length - 5) : "");
}
// what people outside the group see in search: never who the members are
export const outsideName = (g, all) => given(g) || (all[g.owner]?.name || "Someone") + "'s group";
