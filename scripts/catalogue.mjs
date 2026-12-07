import { writeFileSync } from "node:fs";
import { importCatalogue, openStore } from "../lib/store.mjs";
const [source, product] = process.argv.slice(2);
const snapshot = JSON.stringify(importCatalogue(source, product));
if (product) writeFileSync("sample_data/catalogue.json", snapshot);
else
  openStore(process.env.DATA_DIR || "state")
    .prepare("INSERT OR REPLACE INTO catalogue VALUES(1,?)")
    .run(snapshot);
