import { readSources } from "../lib/raw.mjs";
import { openStore } from "../lib/store.mjs";
const [sap, company] = process.argv.slice(2);
const data = await readSources(sap, company);
openStore(process.env.DATA_DIR || "state")
  .prepare("INSERT OR REPLACE INTO catalogue VALUES(1,?)")
  .run(JSON.stringify(data));
console.log(
  JSON.stringify({
    bomLines: data.lines.length,
    conditions: data.prices.length,
    historicalLines: data.history.length,
    warnings: data.warnings,
  }),
);
