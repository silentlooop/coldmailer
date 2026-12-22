// Read-only view of the bot's templates, following the rules in templates_store.py.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { botDir } from "./env";
import type { Contact } from "./types";

const SAMPLE: Record<string, string> = { name: "Priya", full_name: "Priya Sharma", company: "Acme Labs" };

const slugFor = (c: Contact) =>
  c.template.replace(/\.txt$/, "") || c.company.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export async function getTemplates(contacts: Contact[]) {
  const folder = path.join(botDir, "templates");
  const files = (await readdir(folder).catch(() => [])).filter((f) => f.endsWith(".txt")).sort();

  return Promise.all(
    files.map(async (file) => {
      const text = (await readFile(path.join(folder, file), "utf8")).replace(/^\uFEFF/, "").trim();
      const fill = (s: string) => s.replace(/\{(\w+)\}/g, (match, key) => SAMPLE[key] ?? match);
      const [first, ...rest] = text.split("\n");
      const hasSubject = /^\s*subject\s*:/i.test(first);
      const name = file.replace(/\.txt$/, "");

      // "_followup_1" is the shared follow-up; "<slug>.followup_1" overrides it for one slug
      const users = contacts.filter((c) => {
        const slug = slugFor(c);
        if (name.startsWith("_")) return !files.includes(`${slug}.${name.slice(1)}.txt`);
        return slug === name.split(".")[0];
      });

      return {
        file,
        subject: hasSubject ? fill(first.slice(first.indexOf(":") + 1).trim()) : "",
        body: fill(hasSubject ? rest.join("\n").trim() : text),
        contacts: users.length,
      };
    }),
  );
}
