import { settings, saveSettings } from "../../lib/settings.mjs";
import { classify, models } from "../../lib/themes.mjs";
import {
  openStore,
  loadCatalogue,
  transaction,
  unit,
  report,
} from "../../lib/store.mjs";
import bcrypt from "bcryptjs";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { readSources } from "../../lib/raw.mjs";
let db;
const quotas = new Map();
function fail(statusCode, statusMessage) {
  throw createError({ statusCode, statusMessage });
}
function limit(key, max, period) {
  const now = Date.now();
  if (quotas.size > 1000)
    for (const [k, v] of quotas) if (v.until <= now) quotas.delete(k);
  let bucket = quotas.get(key);
  if (!bucket || bucket.until <= now) {
    bucket = { count: 0, until: now + period };
    quotas.set(key, bucket);
  }
  if (++bucket.count > max) fail(429, "Too many requests. Try again later.");
}
const account = z.object({
  name: z.string().trim().min(1).max(100),
  email: z
    .email()
    .max(254)
    .transform((s) => s.toLowerCase()),
  password: z
    .string()
    .min(12)
    .max(72)
    .refine((s) => Buffer.byteLength(s) <= 72),
});
const quote = z.object({
  item: z.string().max(40),
  price: z
    .string()
    .regex(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,6})?$/)
    .refine((s) => Number(s) > 0),
  currency: z.string().length(3),
  per: z.union([z.literal(1), z.literal(100), z.literal(1000)]),
  effective: z.iso.date(),
  reason: z.string().trim().min(1).max(1000),
});
const sha = (s) => createHash("sha256").update(s).digest("hex");
function checked(schema, value) {
  const r = schema.safeParse(value);
  if (!r.success)
    fail(
      400,
      "Check " +
        r.error.issues.map((i) => i.path.join(".") || "input").join(", "),
    );
  return r.data;
}
export default defineEventHandler(async (e) => {
  const action = getRouterParam(e, "action");
  const id = randomUUID();
  setResponseHeader(e, "X-Request-ID", id);
  setResponseHeader(e, "Cache-Control", "no-store");
  console.info(JSON.stringify({ id, action, method: e.method }));
  db ??= openStore(process.env.DATA_DIR || "state");
  if (action === "health")
    return {
      app: "ready",
      database: db.prepare("SELECT 1 AS ok").get().ok === 1,
    };
  limit(getRequestIP(e) || "local", 360, 60000);
  const post = [
    "browse",
    "settings",
    "testkey",
    "setup",
    "login",
    "logout",
    "create",
    "disable",
    "submit",
    "decide",
    "explain",
  ].includes(action);
  if (e.method !== (post ? "POST" : "GET")) fail(405, "Method unavailable");
  let body = {};
  if (post) {
    if (!getHeader(e, "content-type")?.startsWith("application/json"))
      fail(415, "JSON required");
    if (
      getHeader(e, "origin") &&
      getHeader(e, "origin") !== getRequestURL(e).origin
    )
      fail(403, "Origin rejected");
    const chunks = [];
    let bytes = 0;
    for await (const chunk of e.node.req) {
      bytes += chunk.length;
      if (bytes > 8192) fail(413, "Request too large");
      chunks.push(chunk);
    }
    try {
      body = JSON.parse(Buffer.concat(chunks).toString());
    } catch {
      fail(400, "Invalid JSON");
    }
    if (!body || typeof body !== "object" || Array.isArray(body))
      fail(400, "Expected form fields");
  }
  const audit = (actor, event, detail) =>
    db
      .prepare("INSERT INTO audit(actor,event,detail) VALUES(?,?,?)")
      .run(actor, event, JSON.stringify(detail));
  const initialized = !!db.prepare("SELECT id FROM users LIMIT 1").get();
  const cookie = getCookie(e, "portal") || "";
  const user = db
    .prepare(
      "SELECT u.id,name,role,vendor FROM users u JOIN sessions s ON s.user=u.id WHERE token=? AND expires>? AND active=1",
    )
    .get(sha(cookie), Date.now());
  if (action === "session") return { initialized, user: user || null };
  if (["setup", "settings", "testkey", "browse"].includes(action)) {
    if (action === "setup" && initialized) fail(409, "Already configured");
    if ((initialized || action === "settings") && user?.role !== "admin")
      fail(403, "Administrator access required");
    const token = process.env.SETUP_TOKEN;
    const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
      getRequestIP(e),
    );
    if (!initialized && (token ? body.token !== token : !local))
      fail(403, "Operator setup token or local access required");
    if (action === "browse") {
      if (!local || process.platform !== "win32")
        fail(400, "Enter the folder path on the server");
      const { execFile } = await import("node:child_process");
      const script =
        "Add-Type -AssemblyName System.Windows.Forms; $dialog=New-Object System.Windows.Forms.FolderBrowserDialog; if($dialog.ShowDialog() -eq 'OK'){$dialog.SelectedPath}";
      const path = await new Promise((resolve, reject) =>
        execFile(
          "powershell.exe",
          ["-NoProfile", "-STA", "-Command", script],
          { windowsHide: true, timeout: 90000 },
          (err, out) => (err ? reject(err) : resolve(out.trim())),
        ),
      );
      return { path };
    }
    const key = checked(
      z.string().min(1).max(500),
      body.key || process.env.OPENAI_API_KEY || (initialized && settings().key),
    );
    const model = checked(
      z.enum(models),
      body.model || process.env.AI_MODEL || models[0],
    );
    try {
      await classify([{ id: 1, reason: "No detail" }], model, key);
    } catch {
      fail(400, "Provider key or model verification failed");
    }
    if (action === "testkey") return { ok: true };
    const a = action === "setup" ? checked(account, body) : null;
    const source = checked(
      z.enum(["sample", "folders", "keep"]),
      body.source || (initialized ? "keep" : "sample"),
    );
    if (!initialized && source === "keep")
      fail(400, "Choose sample data or source folders");
    let imported;
    if (source !== "keep") {
      try {
        imported =
          source === "sample"
            ? await readSources(
                "sample_data/exports",
                "sample_data/company_files",
              )
            : await readSources(
                checked(z.string().min(1).max(500), body.sap),
                checked(z.string().min(1).max(500), body.company),
              );
      } catch {
        fail(
          400,
          "Could not import the selected SAP export and company folders",
        );
      }
    }
    transaction(db, () => {
      if (a && db.prepare("SELECT id FROM users LIMIT 1").get())
        fail(409, "Already configured");
      if (imported)
        db.prepare("INSERT OR REPLACE INTO catalogue VALUES(1,?)").run(
          JSON.stringify(imported),
        );
      const previous = initialized ? settings() : {};
      saveSettings({
        ...previous,
        key,
        model,
        ...(source === "keep"
          ? {}
          : {
              source,
              sap: source === "folders" ? body.sap : null,
              company: source === "folders" ? body.company : null,
            }),
      });
      if (!a) {
        audit(user.id, "settings_updated", { source, model });
        return;
      }
      db.prepare(
        "INSERT INTO users(name,email,hash,role) VALUES(?,?,?,'admin')",
      ).run(a.name, a.email, bcrypt.hashSync(a.password, 12));
      audit(null, "bootstrap", {});
    });
    return {
      ok: true,
      imported: imported
        ? { lines: imported.lines.length, conditions: imported.prices.length }
        : null,
    };
  }
  if (action === "login") {
    const a = checked(
      z.object({ email: z.email().max(254), password: z.string().max(100) }),
      body,
    );
    const u = db
      .prepare("SELECT * FROM users WHERE email=?")
      .get(a.email.toLowerCase());
    if (
      !u ||
      !u.active ||
      u.locked > Date.now() ||
      !bcrypt.compareSync(a.password, u.hash)
    ) {
      if (u && u.locked <= Date.now())
        db.prepare(
          "UPDATE users SET failures=(failures+1)%5,locked=CASE WHEN failures=4 THEN ? ELSE 0 END WHERE id=?",
        ).run(Date.now() + 900000, u.id);
      audit(u?.id ?? null, "login_failed", {});
      fail(401, "Sign-in failed or account temporarily locked");
    }
    const token = randomBytes(32).toString("hex");
    transaction(db, () => {
      db.prepare("UPDATE users SET failures=0,locked=0 WHERE id=?").run(u.id);
      db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
      db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
        sha(token),
        u.id,
        Date.now() + 28800000,
      );
      audit(u.id, "login", {});
    });
    setCookie(e, "portal", token, {
      httpOnly: true,
      sameSite: "strict",
      secure:
        process.env.HTTPS_ONLY === "1" ||
        getRequestURL(e).protocol === "https:",
      path: "/",
      maxAge: 28800,
    });
    return { ok: true };
  }
  if (!user) fail(401, "Sign in first");
  if (action === "logout") {
    db.prepare("DELETE FROM sessions WHERE token=?").run(sha(cookie));
    deleteCookie(e, "portal", { path: "/" });
    return { ok: true };
  }
  const allow = {
    admin: ["accounts", "create", "disable"],
    supplier: ["items", "submit", "history"],
    manager: ["queue", "decide", "export"],
    procurement: ["products", "report", "explain"],
  };
  if (!allow[user.role]?.includes(action)) fail(403, "Access denied");
  const data = loadCatalogue(db);
  const vendors = Object.fromEntries(
    data.prices.map((p) => [p.Vendor, p["Vendor name"]]),
  );
  if (action === "accounts")
    return {
      vendors,
      model: process.env.AI_MODEL || settings().model || models[0],
      catalogueSize: data.lines.length,
      warnings: data.warnings || [],
      users: db
        .prepare("SELECT id,name,email,role,vendor,active FROM users")
        .all(),
    };
  if (action === "create") {
    const a = checked(
      account.extend({
        role: z.enum(["admin", "supplier", "manager", "procurement"]),
        vendor: z.string().optional(),
      }),
      body,
    );
    if (a.role === "supplier" && !Object.hasOwn(vendors, a.vendor))
      fail(400, "Choose a known supplier");
    if (db.prepare("SELECT id FROM users WHERE email=?").get(a.email))
      fail(409, "Email already registered");
    db.prepare(
      "INSERT INTO users(name,email,hash,role,vendor) VALUES(?,?,?,?,?)",
    ).run(
      a.name,
      a.email,
      bcrypt.hashSync(a.password, 12),
      a.role,
      a.role === "supplier" ? a.vendor : null,
    );
    return { ok: true };
  }
  if (action === "disable") {
    const { id } = checked(z.object({ id: z.int().positive() }), body);
    if (id === user.id) fail(409, "Keep current administrator active");
    db.prepare("UPDATE users SET active=0 WHERE id=?").run(id);
    return { ok: true };
  }
  const own = data.prices.filter((p) => p.Vendor === user.vendor);
  if (action === "items") {
    const today = new Date().toLocaleDateString("en-CA", {
      timeZone: "Asia/Kuala_Lumpur",
    });
    const latest = db.prepare(
      "SELECT price,currency,per,reason FROM submissions WHERE status='approved' AND vendor=? AND item=? AND effective<=? ORDER BY effective DESC LIMIT 1",
    );
    return {
      items: own.map((p) => {
        const q = latest.get(user.vendor, p.Material, today);
        return q
          ? {
              ...p,
              "Net price": q.price,
              Crcy: q.currency,
              Per: q.per,
              reason: q.reason,
            }
          : p;
      }),
      currencies: Object.keys(data.rates),
    };
  }
  if (action === "history")
    return db
      .prepare("SELECT * FROM submissions WHERE vendor=? ORDER BY id DESC")
      .all(user.vendor);
  if (action === "submit") {
    const s = checked(quote, body),
      p = own.find((p) => p.Material === s.item);
    if (!p || !Object.hasOwn(data.rates, s.currency))
      fail(400, "Unknown item or currency");
    return transaction(db, () => {
      if (
        db
          .prepare(
            "SELECT id FROM submissions WHERE vendor=? AND item=? AND effective=? AND status!='rejected'",
          )
          .get(user.vendor, s.item, s.effective)
      )
        fail(409, "A quote exists for this date");
      const row = db
        .prepare(
          "INSERT INTO submissions(vendor,item,price,currency,per,effective,reason) VALUES(?,?,?,?,?,?,?)",
        )
        .run(
          user.vendor,
          s.item,
          s.price,
          s.currency,
          s.per,
          s.effective,
          s.reason,
        );
      audit(user.id, "submitted", { id: Number(row.lastInsertRowid), ...s });
      return { id: Number(row.lastInsertRowid) };
    });
  }
  if (action === "queue")
    return db
      .prepare("SELECT * FROM submissions WHERE status='pending' ORDER BY id")
      .all()
      .map((s) => {
        const previous = db
          .prepare(
            "SELECT price,currency,per FROM submissions WHERE status='approved' AND vendor=? AND item=? AND effective<=? ORDER BY effective DESC LIMIT 1",
          )
          .get(s.vendor, s.item, s.effective);
        const p = data.prices.find(
          (p) => p.Material === s.item && p.Vendor === s.vendor,
        );
        const old = previous
          ? unit(previous.price, previous.per, previous.currency, data.rates)
          : p
            ? unit(p["Net price"], p.Per, p.Crcy, data.rates)
            : null;
        return {
          ...s,
          flag:
            !old ||
            old.isZero() ||
            unit(s.price, s.per, s.currency, data.rates)
              .minus(old)
              .abs()
              .gt(old.times("0.30")),
        };
      });
  if (action === "decide") {
    const s = checked(
      z.object({
        id: z.int().positive(),
        status: z.enum(["approved", "rejected"]),
        decision: z.string().trim().min(1).max(1000),
      }),
      body,
    );
    return transaction(db, () => {
      if (
        !db
          .prepare(
            "UPDATE submissions SET status=?,decision=?,manager=? WHERE id=? AND status='pending'",
          )
          .run(s.status, s.decision, user.id, s.id).changes
      )
        fail(409, "Submission already reviewed or missing");
      audit(user.id, s.status, { old: "pending", ...s });
      if (s.status === "approved") {
        const current = db
          .prepare("SELECT * FROM submissions WHERE id=?")
          .get(s.id);
        const previous = db
          .prepare(
            "SELECT price,currency,per FROM submissions WHERE status='approved' AND vendor=? AND item=? AND effective<? ORDER BY effective DESC LIMIT 1",
          )
          .get(current.vendor, current.item, current.effective);
        const p = data.prices.find(
          (p) => p.Vendor === current.vendor && p.Material === current.item,
        );
        audit(user.id, "price_change_scheduled", {
          previous:
            previous ||
            (p
              ? { price: p["Net price"], currency: p.Crcy, per: p.Per }
              : null),
          new: current,
          effective: current.effective,
        });
      }
      return { ok: true };
    });
  }
  const approved = db
    .prepare(
      "SELECT * FROM submissions WHERE status='approved' ORDER BY effective,id",
    )
    .all();
  if (action === "export") {
    setResponseHeader(
      e,
      "Content-Disposition",
      'attachment; filename="approved-prices.csv"',
    );
    setResponseHeader(e, "Content-Type", "text/csv");
    const keys = [
      "id",
      "vendor",
      "item",
      "price",
      "currency",
      "per",
      "effective",
    ];
    return [
      keys.join(","),
      ...approved.map((s) => keys.map((k) => s[k]).join(",")),
    ].join("\r\n");
  }
  const products = Object.fromEntries(
    data.lines.map((r) => [r.Product, r["Product description"]]),
  );
  if (action === "products") return products;
  const input = checked(
    z.object({
      product: z.string().refine((p) => Object.hasOwn(products, p)),
      date: z.iso.date(),
    }),
    post ? body : getQuery(e),
  );
  const result = report(data, approved, input.product, input.date);
  if (action === "report") return result;
  const evidence = result.lines.flatMap((l) =>
    l.reasons.map((r) => ({ item: l.item, change: l.change, ...r })),
  );
  const fallback = {
    mode: "Evidence summary",
    text: evidence.length
      ? evidence
          .map(
            (r) =>
              r.item +
              " (" +
              r.change +
              " MYR line change), #" +
              r.id +
              " " +
              r.vendor +
              " " +
              r.date +
              ": " +
              r.reason,
          )
          .join("\n")
      : "No effective approved price changes for this product.",
  };
  const aiKey = process.env.OPENAI_API_KEY || settings().key;
  if (!aiKey || !evidence.length) return fallback;
  limit("ai:" + user.id, 5, 60000);
  const day = new Date().toISOString().slice(0, 10);
  if (Buffer.byteLength(JSON.stringify(evidence)) > 6000) return fallback;
  audit(user.id, "ai_request", { version: 2, product: input.product });
  const model = process.env.AI_MODEL || settings().model || models[0];
  for (let attempt = 0; attempt < 2; attempt++) {
    // Reserve before the network await. Each attempt reserves one cent including a retry.
    if (
      db
        .prepare(
          "SELECT count(*) AS n FROM audit WHERE event='ai_reservation' AND created>=?",
        )
        .get(day).n >= 20
    )
      return fallback;
    audit(user.id, "ai_reservation", { usd: "0.01", model });
    const started = Date.now();
    try {
      const { labels, usage } = await classify(evidence, model, aiKey);
      audit(user.id, "ai_success", {
        model,
        usage,
        labels,
        submissions: evidence.map((r) => r.id),
        elapsedMs: Date.now() - started,
      });
      return {
        mode: "AI themes with source evidence",
        text: evidence
          .map(
            (r) =>
              labels[r.id] +
              " · " +
              r.item +
              " #" +
              r.id +
              " " +
              r.vendor +
              " " +
              r.date +
              ": " +
              r.reason,
          )
          .join("\n"),
      };
    } catch {
      audit(user.id, "ai_failure", {
        attempt,
        elapsedMs: Date.now() - started,
      });
    }
  }
  return fallback;
});
