import { fakeProvider } from "./provider.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import { once } from "node:events";
import { createServer } from "node:net";
import { openStore } from "../lib/store.mjs";
test("production supplier, review, procurement, capacity and recovery", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "portal-"));
  const portProbe = createServer();
  portProbe.listen(0, "127.0.0.1");
  await once(portProbe, "listening");
  const port = portProbe.address().port;
  await new Promise((r) => portProbe.close(r));
  const provider = await fakeProvider(t);
  const server = spawn(process.execPath, [".output/server/index.mjs"], {
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: String(port),
      DATA_DIR: temp,
      CATALOG_DIR: "",
      AI_BASE_URL: provider,
      OPENAI_API_KEY: "fixture",
      SETUP_TOKEN: "test-setup",
    },
    stdio: "ignore",
  });
  t.after(() => server.kill());
  const base = "http://127.0.0.1:" + port;
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(base + "/api/health");
      break;
    } catch {
      await pause(100);
    }
  }
  async function api(route, body, cookie = "", status = 200) {
    const r = await fetch(base + "/api/" + route, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(r.status, status, route + " " + r.statusText);
    return r;
  }
  const password = randomBytes(16).toString("hex");
  const account = (role) => ({
    name: role,
    email: role + "@example.test",
    password,
  });
  const login = async (role) =>
    (await api("login", account(role))).headers.get("set-cookie").split(";")[0];
  await api("setup", { ...account("admin"), token: "test-setup" });
  const admin = await login("admin");
  const data = JSON.parse(readFileSync("sample_data/catalogue.json", "utf8"));
  const p = data.prices[0],
    vendor = p.Vendor;
  for (const role of ["supplier", "manager", "procurement"])
    await api("create", { ...account(role), role, vendor }, admin);
  const supplier = await login("supplier"),
    manager = await login("manager"),
    procurement = await login("procurement");
  await api("queue", null, supplier, 403);
  const quote = {
    item: p.Material,
    currency: p.Crcy,
    price: "999.12",
    per: 1,
    effective: "2027-01-01",
    reason: "Copper costs increased",
  };
  await api("submit", { ...quote, item: "unknown" }, supplier, 400);
  await api("submit", { ...quote, price: "-1" }, supplier, 400);
  await api("submit", { ...quote, reason: " " }, supplier, 400);
  const second = data.prices.find((row) => row.Vendor !== vendor).Vendor;
  await api(
    "create",
    { ...account("second"), role: "supplier", vendor: second },
    admin,
  );
  const secondSession = await login("second");
  const { id } = await (await api("submit", quote, supplier)).json();
  assert.deepEqual(
    await (await api("history", null, secondSession)).json(),
    [],
  );
  await api("submit", quote, supplier, 409);
  const alternative = { ...quote, effective: "2027-02-01" };
  const rejected = await (await api("submit", alternative, supplier)).json();
  await api(
    "decide",
    { id: rejected.id, status: "rejected", decision: "Insufficient evidence" },
    manager,
  );
  await api(
    "decide",
    { id: rejected.id, status: "approved", decision: "Late edit" },
    manager,
    409,
  );
  const product = data.lines[0].Product;
  const report = async (date) =>
    (
      await api(
        "report?product=" + product + "&date=" + date,
        null,
        procurement,
      )
    ).json();
  const baseline = await report("2027-01-01");
  assert.equal(baseline.next, baseline.current);
  assert.equal(
    (await (await api("queue", null, manager)).json())[0].flag,
    true,
  );
  await api(
    "decide",
    { id, status: "approved", decision: "Confirmed quote" },
    manager,
  );
  assert.equal((await report("2026-12-31")).next, baseline.current);
  const next = await report("2027-01-01");
  assert.ok(Number(next.next) > Number(next.current));
  assert.equal(next.lines.flatMap((l) => l.reasons)[0].id, id);
  assert.match(
    (
      await (
        await api("explain", { product, date: "2027-01-01" }, procurement)
      ).json()
    ).text,
    /Copper costs increased/,
  );
  assert.match(await (await api("export", null, manager)).text(), /999.12/);
  const sessions = [procurement];
  for (let n = 1; n < 20; n++) {
    const role = "buyer" + n;
    await api("create", { ...account(role), role: "procurement" }, admin);
    sessions.push(await login(role));
  }
  process.env.SIMULATE_OUTAGE = "yes";
  const offline = await (
    await api("explain", { product, date: "2027-01-01" }, procurement)
  ).json();
  assert.equal(offline.mode, "Evidence summary");
  assert.match(offline.text, /Copper costs increased/);
  delete process.env.SIMULATE_OUTAGE;
  const times = [];
  for (let round = 0; round < 5; round++)
    await Promise.all(
      sessions.map(async (cookie) => {
        const start = performance.now();
        await (
          await api(
            "report?product=" + product + "&date=2027-01-01",
            null,
            cookie,
          )
        ).json();
        times.push(performance.now() - start);
      }),
    );
  times.sort((a, b) => a - b);
  console.log(
    "20 concurrent requests, 100 authenticated product reports, p95 ms:",
    times[94].toFixed(1),
  );
  assert.ok(times[94] < 1000);
  const db = openStore(temp);
  const backup = join(temp, "backup.sqlite");
  db.prepare("VACUUM INTO ?").run(backup);
  const restored = join(temp, "restored");
  mkdirSync(restored);
  copyFileSync(backup, join(restored, "portal.sqlite"));
  const recovered = openStore(restored);
  assert.equal(
    recovered.prepare("SELECT reason FROM submissions WHERE id=?").get(id)
      .reason,
    quote.reason,
  );
  recovered.close();
  db.close();
});
