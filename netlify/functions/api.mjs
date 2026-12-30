// The one server function. All addresses under /api/ come here.
import { getStore } from "@netlify/blobs";
import { handle } from "../../lib/server.mjs";

export default async (req, context) => {
  // test versions of the site get their own data, so they can't touch the real board
  const live = (context?.deploy?.context ?? "production") === "production";
  const store = getStore({ name: live ? "keeper" : "keeper-test", consistency: "strong" });
  return handle(req, { store, ip: context?.ip || "local", code: process.env.FAMILY_CODE || "", test: !live });
};

export const config = { path: "/api/*" };
