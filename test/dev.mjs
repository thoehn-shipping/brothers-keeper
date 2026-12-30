// Runs the whole app on this computer: node test/dev.mjs, then open http://localhost:8888
import http from "node:http"; import fs from "node:fs/promises"; import path from "node:path"; import os from "node:os";
import { getStore } from "@netlify/blobs"; import { BlobsServer } from "@netlify/blobs/server";
import { handle } from "../lib/server.mjs";
const port = +(process.env.PORT || 8888), dir = process.env.DATA || await fs.mkdtemp(path.join(os.tmpdir(), "keeper-"));
const blobs = new BlobsServer({ directory: dir, token: "t" }), { port: bp } = await blobs.start(), u = "http://localhost:" + bp;
export const store = getStore({ name: "keeper", siteID: "s", token: "t", edgeURL: u, uncachedEdgeURL: u, consistency: "strong" });
const types = { html: "text/html", js: "text/javascript", css: "text/css", png: "image/png", webmanifest: "application/manifest+json" };
export const server = http.createServer(async (q, r) => {
  const url = "http://" + q.headers.host + q.url;
  if (q.url.startsWith("/api/")) {
    const parts = []; for await (const c of q) parts.push(c);
    const res = await handle(new Request(url, { method: q.method, headers: q.headers, body: ["GET", "HEAD"].includes(q.method) ? undefined : Buffer.concat(parts) }), { store, ip: "local", code: "test-family", test: q.headers.host.startsWith("localhost"), now: q.headers["x-now"] ? new Date(q.headers["x-now"]) : undefined, ask: async x => { console.log("ask", x.what, x.words, !!x.image); return { calories: 520, protein: 38 }; } });
    const h = Object.fromEntries(res.headers); if (h["set-cookie"]) h["set-cookie"] = h["set-cookie"].replace(" Secure;", "");
    r.writeHead(res.status, h); return r.end(Buffer.from(await res.arrayBuffer()));
  }
  const f = q.url.split("?")[0] === "/" ? "/index.html" : path.normalize(q.url.split("?")[0]);
  try { const b = await fs.readFile("public" + f); r.writeHead(200, { "content-type": types[f.split(".").pop()] || "text/plain" }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(port, () => console.log("open http://localhost:" + port));
