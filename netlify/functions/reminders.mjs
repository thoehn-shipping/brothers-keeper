// Runs every half hour. Sends each person's morning checklist at the time they picked, and the 8pm reminder.
import { getStore } from "@netlify/blobs";
import { reminders } from "../../lib/server.mjs";

export default async () => {
  const told = await reminders(getStore({ name: "keeper", consistency: "strong" }), process.env.URL || "https://example.com");
  console.log("reminders sent:", told.length);
};

export const config = { schedule: "*/30 * * * *" };
