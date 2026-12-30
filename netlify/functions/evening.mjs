// Runs at the top of every hour. Whoever it's 8pm for gets a reminder if something isn't logged.
import { getStore } from "@netlify/blobs";
import { evening } from "../../lib/server.mjs";

export default async () => {
  const told = await evening(getStore({ name: "keeper", consistency: "strong" }), process.env.URL || "https://example.com");
  console.log("8pm reminders sent:", told.length);
};

export const config = { schedule: "0 * * * *" };
