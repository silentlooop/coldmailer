// Server-only settings. Mock mode is the default and never touches the bot's files.
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";

// Vercel has no bot to run, no .env to edit and no login here, so it never gets real data.
export const isMock = () => !!process.env.VERCEL || process.env.USE_MOCK_DATA !== "false";

/** The folder holding the bot (config.py, .env, templates/). */
export const botDir = path.join(process.cwd(), "..");

/** Outside mock mode, the bot's .env is shared so settings live in one place. */
export function env(): Record<string, string | undefined> {
  if (isMock()) return {};
  let file = {};
  try {
    file = parseEnv(readFileSync(path.join(botDir, ".env"), "utf8"));
  } catch {
    // no .env: fall back to the process environment
  }
  return { ...file, ...process.env };
}
