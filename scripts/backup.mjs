import { openStore } from "../lib/store.mjs";
import { resolve } from "node:path";
if (!process.argv[2]) throw Error("Provide a new backup filename");
const db = openStore(process.env.DATA_DIR || "state");
db.prepare("VACUUM INTO ?").run(resolve(process.argv[2]));
db.close();
