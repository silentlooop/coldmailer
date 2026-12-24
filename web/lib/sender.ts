// Starts and stops the bot's `send` command. The bot does all the emailing and
// reports back through send.json.
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { botDir, isMock } from "./env";
import { SheetError } from "./sheet";

export type SendStatus = { running: boolean; sent: number; message: string };

const IDLE: SendStatus = { running: false, sent: 0, message: "" };

async function progress() {
  try {
    return JSON.parse(await readFile(path.join(botDir, "send.json"), "utf8")) as SendStatus & { pid: number };
  } catch {
    return null;
  }
}

function alive(pid: number) {
  try {
    process.kill(pid, 0); // signal 0 only checks that the process exists
    return true;
  } catch {
    return false;
  }
}

export async function sendStatus(): Promise<SendStatus> {
  const data = isMock() ? null : await progress();
  if (!data) return IDLE;
  const { pid, running, sent, message } = data;
  if (running && !alive(pid)) return { running: false, sent, message: "Sending stopped unexpectedly. See coldmailer.log." };
  return { running, sent, message };
}

export async function startSending() {
  if (isMock()) throw new SheetError("Sending is off with mock data.");
  if ((await sendStatus()).running) return;

  let exited = false;
  // detached, so sending carries on if the dashboard is closed
  const bot = spawn(path.join(botDir, ".venv/bin/python"), ["run.py", "send"], {
    cwd: botDir,
    detached: true,
    stdio: "ignore",
  });
  bot.on("error", () => (exited = true));
  bot.on("exit", () => (exited = true));
  bot.unref();

  for (let i = 0; i < 80; i++) {
    if ((await progress())?.pid === bot.pid) return;
    if (exited) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new SheetError("The bot didn't start. Run `python run.py send` in a terminal to see why.");
}

export async function stopSending() {
  const data = isMock() ? null : await progress();
  if (data?.running && alive(data.pid)) process.kill(data.pid, "SIGTERM");
}
