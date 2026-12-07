import { fakeProvider } from "./provider.mjs";
import test from "node:test";
import { chromium } from "playwright";
import { mkdtempSync, readFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { randomBytes } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import assert from "node:assert/strict";
test("browser journey from supplier price to procurement evidence", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "portal-ui-")),
    probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = probe.address().port;
  await new Promise((r) => probe.close(r));
  const base = "http://127.0.0.1:" + port;
  const provider = await fakeProvider(t);
  const server = spawn(process.execPath, [".output/server/index.mjs"], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      DATA_DIR: temp,
      CATALOG_DIR: "",
      AI_BASE_URL: provider,
      OPENAI_API_KEY: "fixture",
      SETUP_TOKEN: "demo",
    },
    stdio: "ignore",
  });
  t.after(() => server.kill());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const recording = !!process.env.RECORD_DEMO;
  const ctx = await browser.newContext({
    viewport: { width: 1120, height: 900 },
    ...(recording
      ? { recordVideo: { dir: temp, size: { width: 1120, height: 900 } } }
      : {}),
  });
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(base + "/api/health");
      break;
    } catch {
      await pause(100);
    }
  }
  const password = randomBytes(16).toString("hex");
  const credentials = (r) => ({
    name: r,
    email: r + "@example.test",
    password,
  });
  const post = async (route, data) => {
    const r = await ctx.request.post(base + "/api/" + route, { data });
    assert.equal(r.status(), 200, route);
  };
  await post("setup", { ...credentials("admin"), token: "demo" });
  await post("login", credentials("admin"));
  const vendor = JSON.parse(readFileSync("sample_data/catalogue.json"))
    .prices[0].Vendor;
  for (const role of ["supplier", "manager", "procurement"])
    await post("create", { ...credentials(role), role, vendor });
  await ctx.clearCookies();
  const page = await ctx.newPage();
  page.setDefaultTimeout(7000);
  const login = async (role) => {
    await page
      .getByLabel("Email", { exact: true })
      .fill(credentials(role).email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  };
  const beat = () => pause(recording ? 1600 : 0);
  await page.goto(base);
  const marks = [performance.now()];
  await login("supplier");
  await page.getByLabel("Price", { exact: true }).fill("34.21");
  await page
    .getByLabel("Reason", { exact: true })
    .fill("Copper input costs increased.");
  await beat();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await page.getByText("#1 · pending").waitFor();
  await beat();
  marks.push(performance.now());
  await page.getByRole("button", { name: "Sign out" }).click();
  await login("manager");
  await page
    .getByText("Review price variance above 30%", { exact: false })
    .waitFor();
  await page.getByLabel("Decision reason").fill("Supplier evidence reviewed.");
  await beat();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await page.getByText("No pending submissions.").waitFor();
  marks.push(performance.now());
  await page.getByRole("button", { name: "Sign out" }).click();
  await login("procurement");
  await page.getByRole("button", { name: "Explain changes" }).click();
  await page
    .locator(".answer")
    .filter({ hasText: "Copper input costs increased." })
    .waitFor();
  await beat();
  marks.push(performance.now());
  console.log(
    "Browser journey seconds (supplier, manager, procurement):",
    marks
      .slice(1)
      .map((v, i) => ((v - marks[i]) / 1000).toFixed(2))
      .join(", "),
  );
  await ctx.close();
  if (recording) {
    mkdirSync("docs", { recursive: true });
    await page.video().saveAs("docs/demo.webm");
  }
});
