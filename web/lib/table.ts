// The raw grid behind the dashboard: the real Google Sheet, or an in-memory copy in mock mode.
import path from "node:path";
import { GoogleAuth } from "google-auth-library";
import { botDir, env, isMock } from "./env";
import { mockContacts } from "./mock";
import { nowIst } from "./time";
import { COLUMNS } from "./types";

/** `row` and `column` are 1-based, as in the sheet. */
export type Cell = { row: number; column: number; value: string };

export type Table = {
  read(): Promise<string[][]>;
  append(values: string[]): Promise<void>;
  write(cells: Cell[]): Promise<void>;
};

// kept on globalThis so mock edits survive between requests and reloads
const store = globalThis as typeof globalThis & { mockGrid?: string[][] };

function mockTable(): Table {
  const grid = (store.mockGrid ??= [
    [...COLUMNS],
    ...mockContacts(nowIst()).map((c) => COLUMNS.map((column) => c[column])),
  ]);
  return {
    read: async () => grid.map((row) => [...row]),
    append: async (values) => void grid.push(values),
    write: async (cells) => cells.forEach((c) => (grid[c.row - 1][c.column - 1] = c.value)),
  };
}

function a1(row: number, column: number) {
  let letters = "";
  for (; column > 0; column = Math.floor((column - 1) / 26)) {
    letters = String.fromCharCode(65 + ((column - 1) % 26)) + letters;
  }
  return `${letters}${row}`;
}

function googleTable(tabName?: string): Table {
  const values = env();
  const sheetId = values.SPREADSHEET_ID;
  const tab = tabName ?? values.SHEET_TAB;
  const keyFile = values.SERVICE_ACCOUNT_FILE;
  if (!sheetId || !tab || !keyFile) {
    throw new Error("Set SPREADSHEET_ID, SHEET_TAB and SERVICE_ACCOUNT_FILE in the bot's .env.");
  }
  const auth = new GoogleAuth({
    keyFile: path.resolve(botDir, keyFile),
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values`;
  const sheet = `'${tab.replaceAll("'", "''")}'`;

  const call = async <T,>(url: string, method: "GET" | "POST" = "GET", data?: object) => {
    const client = await auth.getClient();
    return (await client.request<T>({ url, method, data, timeout: 30_000 })).data;
  };

  return {
    read: async () =>
      (await call<{ values?: string[][] }>(`${base}/${encodeURIComponent(sheet)}`)).values ?? [],
    // RAW keeps a value such as "=HYPERLINK(...)" from being run as a formula
    append: async (row) => {
      await call(`${base}/${encodeURIComponent(`${sheet}!A1`)}:append?valueInputOption=RAW`, "POST", {
        values: [row],
      });
    },
    write: async (cells) => {
      await call(`${base}:batchUpdate`, "POST", {
        valueInputOption: "RAW",
        data: cells.map((c) => ({ range: `${sheet}!${a1(c.row, c.column)}`, values: [[c.value]] })),
      });
    },
  };
}

/** `tabName` overrides the tab set in .env. */
export const openTable = (tabName?: string) => (isMock() ? mockTable() : googleTable(tabName));
