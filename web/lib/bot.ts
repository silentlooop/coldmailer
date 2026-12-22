// Bot status from state.json, which the bot writes after each run.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { botDir, isMock } from "./env";
import type { Config } from "./config";
import { isWorkingDay, nowIst, stamp } from "./time";

type State = {
  last_check?: string;
  backoff_until?: string;
  auth_failed?: { at: string; reason: string };
  limiter?: { daily: { tokens: number }; last_refill_date: string };
};

/** ISO time with offset -> the sheet's IST format. */
const ist = (iso: string) => stamp(new Date(Date.parse(iso) + 5.5 * 3_600_000));

export async function botStatus(config: Config) {
  if (isMock()) return null;
  let state: State;
  try {
    state = JSON.parse(await readFile(path.join(botDir, "state.json"), "utf8"));
  } catch {
    return null;
  }
  const now = nowIst();
  // the bot refills the daily bucket on its first run of each working day
  const stale = isWorkingDay(now) && (state.limiter?.last_refill_date ?? "") < stamp(now).slice(0, 10);
  const tokens = !state.limiter || stale ? config.dailyLimit : Math.floor(state.limiter.daily.tokens);

  return {
    lastCheck: state.last_check ? ist(state.last_check) : null,
    tokensLeft: Math.min(tokens, config.dailyLimit),
    backoffUntil: state.backoff_until && Date.parse(state.backoff_until) > Date.now() ? ist(state.backoff_until) : null,
    stopped: state.auth_failed ?? null,
  };
}
