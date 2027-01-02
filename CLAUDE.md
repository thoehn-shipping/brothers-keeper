# Brother's Keeper: notes for whoever (or whichever Claude) works on this

A family habit app for Tim, Kevin, Sean and Dad. Live at https://brotherskeeper-hoehn.netlify.app
This repo is PUBLIC. Never commit the family code, a password, a key, or anyone's real weight, notes, food or photos.

## How a change goes live
1. Start from the newest `main`. Make a branch.
2. Make the change. Run `npm install` once, then `npm test`. All tests must pass.
3. Try it: `npm run dev`, open http://localhost:8888, family code `test-family`. Look at it at phone width (about 390px).
4. Push the branch and open a pull request. Netlify builds a free test link with its own separate data.
5. When it looks right, merge to `main`. That goes live in about a minute.

**Every merge to `main` costs 15 Netlify credits, and the free plan is small.** Batch changes. Test links are free. For notes-only changes, put `[skip netlify]` in the commit message on `main`.
Tell the other person before you merge, and only merge when the person you work for says so.

**To undo a bad update:** revert the pull request on GitHub and merge the revert, or in Netlify (Tim's login) open Deploys, pick the last good one, and choose Publish deploy.

## Where things are
- `public/index.html`: the page and every pop-up. `public/app.css`: the look. `public/app.js`: the board, check-in, streaks, bet, feed.
- `public/phone.js`: login, saving, refresh every 20 seconds, alerts, Settings. `public/sw.js`: alerts while the app is closed.
- `lib/server.mjs`: logins, what may be saved, what is hidden from others, food guesses, reminders. Its top comment lists how data is stored.
- `lib/groups.mjs`: who is in which group, who runs it, who may see whom. `lib/mail.mjs`: sends email.
- `netlify/functions/`: `api.mjs` is every `/api/` address. `reminders.mjs` runs every half hour.
- `test/api.test.mjs`: the tests. `test/dev.mjs`: runs the app on a computer.
There is no build step and no framework. Data and photos live in Netlify Blobs, never in this repo. `FAMILY_CODE` is a setting in Netlify. Email needs two more: `EMAIL_USER` (a Gmail address) and `EMAIL_PASS` (a Google app password). Without them, invites give a link to text or copy.

## The rules of the app
- Everything counts from Jan 1, 2027 (`START` in `app.js`, `firstDay` in `server.mjs`). Before that is practice and goes to 0. Test links count from Dec 29, 2026.
- The morning check-in answers for yesterday. Yes: the streak grows. No, or no answer by midnight: a Bad Day, and the streak is 0.
- Streaks start over each month. "All time" shows only when the run is longer than this month's. Falling off resets both. The leaderboard goes by the longest current streak and shows each person's best ever.
- Groups: each person can be in many. New posts, check-ins and weigh-ins carry `groups`, the list of groups they went to. Anything without it is from before groups and belongs to the first one (`family`). When an admin leaves, the earliest-invited person who has joined takes over.
- After being closed, the app opens to the page each person picked in the group dropdown, or the last one they had open if they haven't picked. If it was only in the background, it stays put (`group()` in `app.js`). Saved per person, per phone. Everyone is you, then people with public profiles, whoever posted last first (`board()` in `app.js`). Groups use the same order. The dropdown at the top switches. A group with no name shows its members' names (`nameOf()` in `groups.mjs`).
- Anyone can find a group unless its admin hides it, and ask to join. Search shows its name, admin and size, never members or posts. The admin lets people in. People already on the app are invited by name, inside the app.
- Who can see someone: people who share a group with them, or everyone if their account is public. That's `visible()`, and every address that returns or changes someone's things must use it.
- Invites last 7 days, work once, and only the sender can resend or take one back. Only a fingerprint of the link is stored.
- The family code opens the first group. Invited people log in with their email and a PIN of 6 or more numbers.
- Reactions are saved in `props` as `{person: emoji}`. `true` is an old like and shows as 💪.
- Monthly bet (first group only): the shortest best streak of the month pays everyone else $10. Tie: more Bad Days loses. All tied: nobody pays. You must be on the board by the 1st. The app only reminds; it moves no money.
- Up to 5 habits in use, each can be paused, archived, or kept off the morning reminder. One goal, 2 snacks a day.
- Your own posts can be edited (not their day). They show "edited".
- Alerts: the morning checklist at each person's own time (7:00 to start), 8pm if the day isn't logged, nudges, comments, someone falling off, a new admin, and who owes on the 1st.

## Don't break these
- Notes are private, always. Posts, weight number, habits, goal, weekly plan, and calories and protein each have a level: only me, my groups, or everyone (`level()` in `server.mjs`). Posts start at my groups, the rest at only me. Name, streak, Bad Days, and workout, meal and snack counts always show to people who can see you. When posts are hidden, others get a bare post (`hid`) so the counts still work. Hiding happens in `state()` in `server.mjs`, so hidden data never reaches another phone. Never do it only on the page.
- Don't rename or delete stored data, and don't change the ids in `ROSTER`: people's history hangs on them. Never delete saved data without asking.
- Calorie goals under 1,200 are refused. Keep that.
- Inputs stay 16px or larger, or iPhones zoom in and the page looks cut off.
- People stay logged in. Don't change how the login cookie is signed, or everyone gets logged out.
- Words: "Bad Day", not "cheat day". Plain, short sentences.

## Not proven yet (as of Jan 1, 2027)
- The morning and 8pm alerts on the live site, and the calorie guesses from a real meal.
- Food guesses need Netlify's AI Gateway, which uses the same credits.
- There is no backup. Idea waiting: a "Download a backup" button for Tim, without other people's notes or food numbers.
