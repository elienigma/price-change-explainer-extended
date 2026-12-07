import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
const path = () => join(process.env.DATA_DIR || "state", "settings.json");
export function settings() {
  return existsSync(path()) ? JSON.parse(readFileSync(path(), "utf8")) : {};
}
export function saveSettings(value) {
  const file = path(),
    temp = file + "." + randomUUID();
  writeFileSync(temp, JSON.stringify(value), { mode: 0o600 });
  renameSync(temp, file);
}
