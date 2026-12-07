import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import readExcel from "read-excel-file/node";
import Decimal from "decimal.js";
const id = (s) => String(s).replace(/^0+(?=\d)/, "");
const number = (s) => s.replace(/\./g, "").replace(",", ".");
const iso = (s) => s.split(".").reverse().join("-");
export async function readSources(exportsDir, companyDir) {
  function table(file, header, sep) {
    const lines = readFileSync(join(exportsDir, file), "latin1").split(/\r?\n/);
    const start = lines.findIndex((l) => l.startsWith(header + sep));
    if (start < 0) throw Error("Missing header in " + file);
    const keys = lines[start].split(sep);
    return lines
      .slice(start + 1)
      .filter((l) => /^\d|^M\t/.test(l))
      .map((l) =>
        Object.fromEntries(l.split(sep).map((v, i) => [keys[i], v.trim()])),
      );
  }
  const master = new Set(
    table("SE16_MARA.txt", "MATNR", "\t").map((r) => id(r.MATNR)),
  );
  const suppliers = new Set(
    table("SE16_LFA1.txt", "LIFNR", "\t").map((r) => id(r.LIFNR)),
  );
  const bom = table("SAP_EXPORT_BOM.csv", "Product", ";");
  const lines = table("SAP_EXPORT_COSTED_BOM.csv", "Product", ";");
  const structure = new Set(
    bom.map((r) => [r.Product, r.Item, r.Component].join("/")),
  );
  const warnings = [];
  for (const r of lines) {
    if (!structure.has([r.Product, r.Item, r.Component].join("/")))
      warnings.push("Unmatched BOM line " + r.Product + "/" + r.Item);
    for (const key of ["Product", "Component"]) r[key] = id(r[key]);
    for (const key of ["Qty", "Unit cost", "Value"]) r[key] = number(r[key]);
  }
  const date =
    process.env.COSTING_DATE ||
    iso(
      readFileSync(
        join(exportsDir, "SAP_EXPORT_COSTED_BOM.csv"),
        "latin1",
      ).match(/Costing date:\s*(\d{2}\.\d{2}\.\d{4})/)[1],
    );
  const prices = table("SAP_EXPORT_PRICE_CONDITIONS.csv", "Vendor", ";").filter(
    (r) => iso(r["Valid from"]) <= date && iso(r["Valid to"]) >= date,
  );
  for (const p of prices) {
    p.Material = id(p.Material);
    p.Vendor = id(p.Vendor);
    p.Per = number(p.Per);
    p["Net price"] = number(p["Net price"]);
    if (!master.has(p.Material) || !suppliers.has(p.Vendor))
      warnings.push("Unknown vendor/material " + p.Vendor + "/" + p.Material);
  }
  const rates = { MYR: "1" };
  for (const r of table("SE16_TCURR.txt", "KURST", "\t").sort((a, b) =>
    b.GDATU.localeCompare(a.GDATU),
  )) {
    if (
      r.TCURR === "MYR" &&
      String(99999999 - Number(r.GDATU)) <= date.replaceAll("-", "")
    )
      rates[r.FCURR] = new Decimal(r.UKURS)
        .times(r.TFACT)
        .div(r.FFACT)
        .toString();
  }
  const history = [];
  const dir = join(companyDir, "Old Product Bom");
  for (const file of readdirSync(dir).filter((f) =>
    /^OldBOM_.*\.xlsx$/i.test(f),
  )) {
    const product = file.match(/FY\d+_(\d+)_/i)?.[1];
    if (!product || statSync(join(dir, file)).size > 8e6)
      throw Error("Invalid historical workbook");
    const rows = await readExcel(join(dir, file), { sheet: "Costing FY2025" });
    for (const [idx, row] of rows.entries()) {
      if (!/^\d+$/.test(String(row[1])) || row[12] == null) continue;
      history.push({
        product_id: id(product),
        component_id: id(row[1]),
        old_extended_cost_myr: new Decimal(row[12]).toString(),
        source_file: file,
        source_row: idx + 1,
      });
    }
  }
  if (!lines.length || !prices.length || !history.length)
    throw Error("Source selection contains no costing records");
  return { lines, prices, history, rates, warnings };
}
