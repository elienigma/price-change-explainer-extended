import test from "node:test";
import assert from "node:assert/strict";
import { readSources } from "../lib/raw.mjs";
import { report } from "../lib/store.mjs";
test("sample SAP and Excel imports reproduce the archived rice-cooker totals", async () => {
  const data = await readSources(
    "sample_data/exports",
    "sample_data/company_files",
  );
  const r = report(data, [], "200001", "2026-12-01");
  assert.equal(r.current, "61.6005");
  assert.equal(r.old, "58.0214");
  assert.equal(r.next, r.current);
  assert.ok(r.lines.every((l) => !l.warning));
});
test("approved foreign bulk prices affect their vendor share and are quantity-weighted", () => {
  const data = {
    rates: { USD: "4", MYR: "1" },
    history: [],
    lines: [
      {
        Product: "P",
        Component: "M",
        "Component description": "Part",
        "Unit cost": "3",
        Qty: "2",
        Value: "6",
        UoM: "EA",
      },
    ],
    prices: [
      {
        Vendor: "A",
        Material: "M",
        Crcy: "USD",
        Per: "100",
        "Net price": "50",
        UoM: "EA",
      },
      {
        Vendor: "B",
        Material: "M",
        Crcy: "MYR",
        Per: "1000",
        "Net price": "4000",
        UoM: "EA",
      },
    ],
  };
  const quotes = [
    {
      vendor: "A",
      item: "M",
      price: "75",
      currency: "USD",
      per: 100,
      effective: "2027-01-01",
      id: 1,
      reason: "Freight surcharge",
    },
  ];
  assert.equal(report(data, quotes, "P", "2026-12-31").next, "6.0000");
  assert.equal(report(data, quotes, "P", "2027-01-01").next, "7.0000");
  quotes.push({
    vendor: "B",
    item: "M",
    price: "3",
    currency: "MYR",
    per: 1,
    effective: "2027-01-01",
    id: 2,
    reason: "Discount",
  });
  const r = report(data, quotes, "P", "2027-01-01");
  assert.equal(r.next, "6.0000");
  assert.deepEqual(
    r.lines[0].reasons.map((r) => r.id),
    [1, 2],
  );
});
