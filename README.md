# Brother's Keeper

The family habit app. Lives on Netlify, no build step.

- `public/` what you see: `index.html`, `app.css`, `app.js` (the board), `phone.js` (login, saving, alerts), `sw.js` (alerts when the app is closed)
- `lib/server.mjs` logins, saving, photos, sending alerts
- `netlify/functions/api.mjs` connects the server to Netlify

**Setup:** in Netlify, add one environment variable, `FAMILY_CODE` (8 characters or more), then deploy. Data and photos are kept in Netlify Blobs. The first person to log in runs the board (can reset PINs and bring in old data).

**Try it on a computer:** `npm install`, then `npm run dev` (family code: `test-family`). **Test it:** `npm test`.
