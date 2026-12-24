// Edits KEY=value lines of a .env file, leaving comments and other keys as they are.

/** Quoted the way both python-dotenv and Node read back unchanged. */
const format = (value: string) => (/[\s#"$]/.test(value) ? `'${value}'` : value);

export function updateEnv(text: string, changes: Record<string, string>) {
  const lines = text.split("\n");
  for (const [key, value] of Object.entries(changes)) {
    const line = `${key}=${format(value)}`;
    const matches = lines.flatMap((l, i) => (new RegExp(`^\\s*(export\\s+)?${key}\\s*=`).test(l) ? [i] : []));
    if (matches.length) matches.forEach((i) => (lines[i] = line));
    else lines.splice(lines.at(-1) === "" ? lines.length - 1 : lines.length, 0, line);
  }
  return lines.join("\n");
}
