// Groups: who's in them, who runs them, and who may see whom. No storage in here, just the rules.
//
// A group: { id, name, photo, rules, prizes, owner, at, bet, members: { person: { invited, joined, by } }, news }
//   invited  decides who takes over when the admin leaves. bet: the $10 month-end bet (the first group only)
export const FIRST = "family";
export const firstGroup = (all, owner) => ({ [FIRST]: {
  id: FIRST, name: "Brother's Keeper", photo: "", owner, bet: true, at: "2026-12-29T17:32:39.663Z",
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
