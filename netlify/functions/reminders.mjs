// Runs at the top of every hour. At 8am and 8pm, wherever you are, it reminds you if something isn't logged.
import { getStore } from "@netlify/blobs";
import { reminders } from "../../lib/server.mjs";

export default async () => {
  const told = await reminders(getStore({ name: "keeper", consistency: "strong" }), process.env.URL || "https://example.com");
  console.log("reminders sent:", told.length);
};

export const config = { schedule: "0 * * * *" };
