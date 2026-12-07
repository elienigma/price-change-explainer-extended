import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { parse } from "csv-parse/sync";
import Decimal from "decimal.js";

export function openStore(folder) {
  mkdirSync(folder, { recursive: true });
  const db = new DatabaseSync(join(folder, "portal.sqlite"));
  db.exec(
    "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000",
  );
  const version = db.prepare("PRAGMA user_version").get().user_version;
  if (version > 1)
    throw Error("This database requires a newer application version");
  if (version === 0)
    db.exec(`BEGIN IMMEDIATE;
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT,email TEXT UNIQUE,hash TEXT,role TEXT,vendor TEXT,active INTEGER DEFAULT 1, failures INTEGER DEFAULT 0, locked INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user INTEGER REFERENCES users,expires INTEGER);
    CREATE TABLE IF NOT EXISTS submissions(id INTEGER PRIMARY KEY,vendor TEXT,item TEXT,price TEXT,currency TEXT,per INTEGER,effective TEXT,reason TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP,status TEXT DEFAULT 'pending',decision TEXT,manager INTEGER REFERENCES users);
    CREATE UNIQUE INDEX IF NOT EXISTS one_quote ON submissions(vendor,item,effective) WHERE status!='rejected';
    CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,actor INTEGER,event TEXT,detail TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TRIGGER IF NOT EXISTS audit_immutable BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT,'immutable'); END;
    CREATE TRIGGER IF NOT EXISTS audit_keep BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT,'immutable'); END;
    CREATE TABLE IF NOT EXISTS catalogue(id INTEGER PRIMARY KEY CHECK(id=1),snapshot TEXT);
    PRAGMA user_version=1; COMMIT;`);
  return db;
}
export function transaction(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function importCatalogue(folder, onlyProduct) {
  function rows(name) {
    return parse(readFileSync(resolve(folder, name + "_clean.csv"), "utf8"), {
      columns: true,
      bom: true,
      skip_empty_lines: true,
    });
  }
  const lines = rows("costed_bom").filter(
    (r) => !onlyProduct || r.Product === onlyProduct,
  );
  const items = new Set(lines.map((r) => r.Component));
  const prices = rows("price_conditions").filter(
    (r) =>
      items.has(r.Material) &&
      r["Valid from"] <= (process.env.COSTING_DATE || "2026-12-01") &&
      r["Valid to"] >= (process.env.COSTING_DATE || "2026-12-01"),
  );
  const history = rows("old_bom").filter(
    (r) => !onlyProduct || r.product_id === onlyProduct,
  );
  const rates = { MYR: "1" };
  for (const r of rows("exchange_rates").sort((a, b) =>
    a.GDATU.localeCompare(b.GDATU),
  )) {
    if (
      r.TCURR === "MYR" &&
      r.GDATU <= (process.env.COSTING_DATE || "2026-12-01")
    )
      rates[r.FCURR] = new Decimal(r.UKURS)
        .times(r.TFACT)
        .div(r.FFACT)
        .toString();
  }
  if (!lines.length || !prices.length) throw Error("Empty catalogue");
  return { lines, prices, history, rates };
}
export function loadCatalogue(db) {
  const saved = db.prepare("SELECT snapshot FROM catalogue").get();
  if (saved) return JSON.parse(saved.snapshot);
  const source = process.env.CATALOG_DIR;
  const data = source
    ? importCatalogue(source)
    : JSON.parse(
        readFileSync(
          resolve(process.env.SAMPLE_FILE || "sample_data/catalogue.json"),
          "utf8",
        ),
      );
  db.prepare("INSERT INTO catalogue VALUES(1,?)").run(JSON.stringify(data));
  return data;
}
export const unit = (price, per, currency, rates) =>
  new Decimal(price).times(rates[currency]).div(per);
export function report(data, approved, product, date) {
  const lines = data.lines
    .filter((r) => r.Product === product)
    .map((row) => {
      const vendors = data.prices.filter(
        (p) => p.Material === row.Component && p.UoM === row.UoM,
      );
      const reasons = [];
      const problems = [];
      let independent = new Decimal(0),
        tolerance = new Decimal(0);
      if (!vendors.length) problems.push("Missing supplier condition");
      if (new Set(vendors.map((p) => p.Vendor)).size !== vendors.length)
        problems.push("Duplicate active supplier");
      for (const p of vendors) {
        if (!data.rates[p.Crcy] || Number(p.Per) <= 0) {
          problems.push("Missing exchange rate or invalid price basis");
          break;
        }
        independent = independent.plus(
          unit(p["Net price"], p.Per, p.Crcy, data.rates),
        );
        tolerance = tolerance.plus(unit("0.005", p.Per, p.Crcy, data.rates));
      }
      if (!problems.length) {
        independent = independent.div(vendors.length);
        tolerance = tolerance.div(vendors.length).plus("0.000005");
        if (independent.minus(row["Unit cost"]).abs().gt(tolerance))
          problems.push(
            "Supplier average differs from SAP beyond export precision",
          );
      }
      let delta = new Decimal(0);
      for (const p of problems.length ? [] : vendors) {
        const s = approved
          .filter(
            (s) =>
              s.vendor === p.Vendor &&
              s.item === p.Material &&
              s.effective <= date,
          )
          .sort((a, b) => b.effective.localeCompare(a.effective))[0];
        if (s) {
          const difference = unit(s.price, s.per, s.currency, data.rates).minus(
            unit(p["Net price"], p.Per, p.Crcy, data.rates),
          );
          delta = delta.plus(difference);
          reasons.push({
            id: s.id,
            vendor: p["Vendor name"],
            date: s.effective,
            reason: s.reason,
          });
        }
      }
      const current = new Decimal(row.Value);
      const next = delta.isZero()
        ? current
        : new Decimal(row["Unit cost"])
            .plus(delta.div(vendors.length))
            .times(row.Qty)
            .toDecimalPlaces(4);
      const old = data.history.find(
        (r) => r.product_id === product && r.component_id === row.Component,
      );
      return {
        item: row.Component,
        name: row["Component description"],
        current: current.toFixed(4),
        next: next.toFixed(4),
        change: next.minus(current).toFixed(4),
        old: old?.old_extended_cost_myr || null,
        reasons,
        supplierAverage: vendors.length ? independent.toFixed(5) : null,
        warning: problems.join(", "),
      };
    });
  for (const r of data.history.filter((r) => r.product_id === product)) {
    if (!lines.some((l) => l.item === r.component_id))
      lines.push({
        item: r.component_id,
        name: r.description || "Historical component",
        old: r.old_extended_cost_myr,
        current: "0.0000",
        next: "0.0000",
        change: "0.0000",
        reasons: [],
        warning: "Removed from current BOM",
      });
  }
  for (const l of lines)
    l.sinceLastYear = new Decimal(l.next).minus(l.old || 0).toFixed(4);
  const sum = (rows, key) =>
    rows.reduce((s, r) => s.plus(r[key]), new Decimal(0)).toFixed(4);
  return {
    lines,
    current: sum(lines, "current"),
    next: sum(lines, "next"),
    old: sum(
      data.history.filter((r) => r.product_id === product),
      "old_extended_cost_myr",
    ),
  };
}
