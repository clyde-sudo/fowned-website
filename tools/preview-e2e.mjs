#!/usr/bin/env node
/**
 * Local preview check of the whole funnel, with fixtures only.
 *
 *   node tools/preview-e2e.mjs [--keep]
 *
 * It builds the site into a temp folder, makes a throwaway local copy of the
 * fowned-leads D1 (every migration applied), serves both with
 * `wrangler pages dev`, and drives headless Chrome through the real pages:
 * a Google-referred visit, the free audit form on /audit/, the consultation
 * form on /contact/ and a book-a-call click. It then checks what the events
 * and leads tables hold, records the audit as delivered with
 * tools/lead-status.mjs, and reads tools/funnel-report.mjs, all on the local
 * copy.
 *
 * What it never touches:
 *   - production D1: wrangler runs with --local and a temp --persist-to only,
 *     and the run stops if the dev server reports the binding as anything but
 *     local;
 *   - email, Slack and Turnstile: the server sends those itself, so a browser
 *     block cannot stop them; they need secrets, and secrets cannot reach the
 *     dev server: the run refuses while any .env* or .dev.vars* file exists,
 *     starts wrangler with dotenv and process-env loading off and with the
 *     secret names removed from its environment, stops if wrangler reports any
 *     vars, and fails unless both fixture leads stayed unnotified;
 *   - GA4: it loads only on fowned.live (tests/analytics-host.test.mjs);
 *   - other hosts, from the browser: every browser request to a host other
 *     than 127.0.0.1 is blocked and listed. Wrangler's own traffic (its
 *     download, its telemetry) is not intercepted.
 *
 * Ctrl-C or a kill cleans up the same as a normal end, and a Chrome that dies
 * mid-run fails the run instead of hanging it.
 *
 * Needs Node 22 (built-in WebSocket) and a Chrome or Chromium binary (CHROME
 * env, else the usual macOS and Homebrew paths). No npm packages.
 */
import { isEntry } from "./is-entry.mjs";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { local, WRANGLER } from "./d1.mjs";
import { main as leadStatus } from "./lead-status.mjs";
import { main as funnelReport } from "./funnel-report.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const keep = process.argv.includes("--keep");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* writeSync on fd 1, never process.stdout: after a real hangup the first
 * process.stdout write reopens the vanished terminal and blocks forever, while
 * writeSync just fails (EIO), which is caught. */
const log = (s) => { try { writeSync(1, s + "\n"); } catch { /* terminal gone */ } };

const CHROMES = [
  process.env.CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/opt/homebrew/bin/chromium",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].filter(Boolean);

/* Names the server reads secrets from (functions/api/lead.js). */
const SECRET_NAMES = ["RESEND_API_KEY", "LEAD_NOTIFY_FROM", "LEAD_NOTIFY_TO", "SLACK_WEBHOOK_URL", "SLACK_NOTIFY_MENTIONS", "TURNSTILE_SECRET_KEY"];

/** Files wrangler pages dev may load vars from. */
export const secretFiles = (names) => names.filter((f) => /^\.(env|dev\.vars)(\.|$)/.test(f));

/** The smallest Chrome DevTools Protocol client this check needs. A closed
 * socket or a call that never answers fails, so a dead Chrome cannot hang it. */
const CALL_MS = 20000;
class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.n = 0;
    this.wait = new Map();
    this.handlers = [];
    this.ws.onclose = () => {
      for (const { ko } of this.wait.values()) ko(new Error("Chrome connection closed"));
      this.wait.clear();
    };
    this.ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id && this.wait.has(d.id)) {
        const { ok, ko } = this.wait.get(d.id);
        this.wait.delete(d.id);
        d.error ? ko(new Error(`${d.error.message}`)) : ok(d.result);
      } else if (d.method) this.handlers.forEach((h) => h(d));
    };
  }
  open() { return new Promise((ok, ko) => { this.ws.onopen = ok; this.ws.onerror = ko; }); }
  send(method, params = {}, sessionId) {
    const id = ++this.n;
    if (this.ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Chrome connection closed"));
    this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((ok, ko) => {
      const timer = setTimeout(() => { this.wait.delete(id); ko(new Error(`${method} got no answer in ${CALL_MS} ms`)); }, CALL_MS);
      this.wait.set(id, { ok: (v) => { clearTimeout(timer); ok(v); }, ko: (e) => { clearTimeout(timer); ko(e); } });
    });
  }
  on(h) { this.handlers.push(h); }
  close() { try { this.ws.close(); } catch { /* already gone */ } }
}

async function until(fn, ms, what) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.race([fn(), sleep(5000).then(() => null)]).catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(250);
  }
}

export async function run() {
  const found = secretFiles(readdirSync(root));
  if (found.length) {
    log(`REFUSED: ${found.join(", ")} exists, and wrangler pages dev may load secrets from it (email, Slack, Turnstile). Move it aside for this run.`);
    return 2;
  }
  const chrome = CHROMES.find((p) => existsSync(p));
  if (!chrome) { log("REFUSED: no Chrome or Chromium found; set CHROME=<path>"); return 2; }

  const tmp = mkdtempSync(join(tmpdir(), "fowned-e2e-"));
  const dist = join(tmp, "dist"), state = join(tmp, "d1"), profile = join(tmp, "chrome");
  const db = local(state);
  const procs = [];
  const results = [];
  const check = (name, ok, detail = "") => { results.push({ name, ok: Boolean(ok), detail }); };
  let cdp;
  /* One cleanup, shared: a signal and the normal end both wait on the same
   * promise, so neither exits before the processes and temp folder are gone. */
  let cleaning = null;
  let interrupted = null;
  const cleanup = () => (cleaning ??= (async () => {
    cdp?.close();
    for (const p of procs) { try { process.kill(-p.pid, "SIGTERM"); } catch { /* already exited */ } }
    await sleep(500);
    for (const p of procs) { try { process.kill(-p.pid, "SIGKILL"); } catch { /* already exited */ } }
    if (keep) log(`kept: ${tmp}`); else rmSync(tmp, { recursive: true, force: true });
  })());
  const onSignal = (sig) => {
    if (interrupted) return;
    interrupted = sig;
    const done = cleanup(); /* cleanup starts before anything is written */
    log(`stopped by ${sig}; cleaning up`);
    done.then(() => process.exit(130));
  };
  /* process.on, not once: a second signal during cleanup is absorbed by the
   * same shared cleanup instead of killing Node before the folder is gone.
   * SIGHUP is a closed terminal. */
  const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];
  for (const sg of SIGNALS) process.on(sg, onSignal);
  try {
    /* 1. Build and a fresh local database. */
    const b = spawnSync(process.execPath, ["build.mjs"], { cwd: root, env: { ...process.env, BUILD_OUT: dist }, encoding: "utf8" });
    if (b.status !== 0) throw new Error(`build failed: ${b.stderr || b.stdout}`);
    for (const m of readdirSync(join(root, "migrations")).filter((f) => f.endsWith(".sql")).sort()) db.file(join(root, "migrations", m));

    /* 2. The dev server on a free port, its D1 binding proven local. */
    const port = 20000 + Math.floor(Math.random() * 20000);
    let devOut = "";
    const devEnv = { ...process.env, CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false", CLOUDFLARE_INCLUDE_PROCESS_ENV: "false" };
    for (const k of SECRET_NAMES) delete devEnv[k];
    const dev = spawn("npx", ["--yes", WRANGLER, "pages", "dev", dist, "--persist-to", state, "--port", String(port), "--ip", "127.0.0.1"],
      { cwd: root, env: devEnv, stdio: ["ignore", "pipe", "pipe"], detached: true });
    procs.push(dev);
    dev.stdout.on("data", (d) => { devOut += d; });
    dev.stderr.on("data", (d) => { devOut += d; });
    const base = `http://127.0.0.1:${port}`;
    /* Our own wrangler must say it is ready on our port before anything is
     * sent, so a different server already on that port can never take the
     * fixture leads. */
    await until(async () => devOut.includes(`Ready on ${base}`) && (await fetch(base + "/")).ok, 90000, "the dev server");
    const binding = devOut.split("\n").find((l) => l.includes("fowned_leads")) || "";
    if (!/\blocal\b/.test(binding) || /remote/i.test(binding)) throw new Error(`D1 binding is not local: "${binding.trim()}"`);
    check("dev server D1 binding is local", true, binding.trim().replace(/\s+/g, " "));
    const varsLine = devOut.split("\n").find((l) => /Using vars defined in|Environment Variable|\b(RESEND|SLACK|TURNSTILE|LEAD_NOTIFY)_/.test(l));
    if (varsLine) throw new Error(`the dev server loaded vars, so it could notify: "${varsLine.trim()}"`);
    check("dev server loaded no vars or secrets", true);

    /* 3. Headless Chrome in its own empty profile. */
    const ch = spawn(chrome, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run",
      "--no-default-browser-check", "--disable-extensions", "--disable-background-networking", "--disable-sync", "about:blank"],
      { stdio: "ignore", detached: true });
    procs.push(ch);
    const portFile = join(profile, "DevToolsActivePort");
    const [cport, cpath] = (await until(async () => existsSync(portFile) && readFileSync(portFile, "utf8").trim(), 20000, "Chrome")).split("\n");
    cdp = new Cdp(`ws://127.0.0.1:${cport}${cpath}`);
    await cdp.open();
    const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
    const { sessionId: s } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });

    /* Every request to a host other than the local server is blocked. */
    const blocked = new Set();
    cdp.on((m) => {
      if (m.method !== "Fetch.requestPaused" || m.sessionId !== s) return;
      const { requestId, request } = m.params;
      const host = new URL(request.url).hostname;
      if (host === "127.0.0.1") cdp.send("Fetch.continueRequest", { requestId }, s).catch(() => {});
      else { blocked.add(host); cdp.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }, s).catch(() => {}); }
    });
    await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] }, s);
    await cdp.send("Runtime.enable", {}, s);

    const evaluate = async (expression) => {
      const r = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, s);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    const visit = async (path, referrer) => {
      await cdp.send("Page.navigate", { url: base + path, ...(referrer ? { referrer } : {}) }, s);
      await until(() => evaluate(`location.pathname === ${JSON.stringify(path)} && document.readyState === "complete" && !!window.FownedInstrument`), 20000, path);
    };

    /* 4. The visitor: arrives from Google, requests the free audit, sends the
     * consultation form, clicks book a call. Fixture values only. */
    await visit("/", "http://www.google.com/");
    await visit("/audit/");
    await evaluate(`(() => {
      const u = document.getElementById("auditUrl"); u.focus(); u.value = "https://e2e-fixture.example";
      document.getElementById("auditEmail").value = "e2e-fixture@example.com";
      document.getElementById("auditForm").requestSubmit(); })()`);
    const auditMsg = await until(() => evaluate(`(document.getElementById("auditMsg").textContent || "").includes("Request received") && document.getElementById("auditMsg").textContent`), 20000, "the audit confirmation");
    check("free audit form accepted", true, auditMsg.trim().slice(0, 80));

    await visit("/contact/");
    await evaluate(`(() => {
      const n = document.getElementById("cName"); n.focus(); n.value = "E2E Fixture";
      document.getElementById("cSite").value = "e2e-fixture.example";
      document.getElementById("cEmail").value = "e2e-fixture@example.com";
      document.getElementById("cNote").value = "Fixture from tools/preview-e2e.mjs";
      document.getElementById("contactForm").requestSubmit(); })()`);
    await until(() => evaluate(`document.getElementById("contactForm").textContent.includes("Got it")`), 20000, "the consultation confirmation");
    check("consultation form accepted", true);

    await evaluate(`(() => {
      window.addEventListener("click", (e) => e.preventDefault(), true);
      const a = document.querySelector('a[data-ev="booking_click"]');
      if (!a) throw new Error("no booking link on /contact/");
      a.click(); })()`);
    await sleep(2500); /* the event endpoint stores in waitUntil, after its 204 */

    /* 5. What the tables hold. */
    const events = await db.query("SELECT ev, path, source, evidence, label, state, landing, referrer, utm_source FROM events");
    const n = (ev) => events.filter((e) => e.ev === ev).length;
    const pv = events.filter((e) => e.ev === "page_view");
    check("page_view on each of the 3 pages", pv.length >= 3, `${pv.length}`);
    check("first touch kept: every event is GOOGLE_ORGANIC, OBSERVED", events.length && events.every((e) => e.source === "GOOGLE_ORGANIC" && e.evidence === "OBSERVED"),
      JSON.stringify([...new Set(events.map((e) => `${e.source}/${e.evidence}`))]));
    check("lead_start fired by both forms", n("lead_start") >= 2, `${n("lead_start")}`);
    check("lead_submit once per form", n("lead_submit") === 2, `${n("lead_submit")}`);
    check("audit_request once, after the server accepted", n("audit_request") === 1, `${n("audit_request")}`);
    check("contact_submit once, after the server accepted", n("contact_submit") === 1, `${n("contact_submit")}`);
    check("booking_click once", n("booking_click") === 1, `${n("booking_click")}`);
    check("no event carries the email or the fixture domain", !JSON.stringify(events).match(/@|e2e-fixture/), "");

    const leads = await db.query("SELECT id, source, status, kind, landing_page, notified, notify_error, substr(message, 1, 19) = 'Free audit request.' AS audit_request FROM leads ORDER BY id");
    check("two leads stored", leads.length === 2, `${leads.length}`);
    const auditLead = leads.find((l) => l.audit_request);
    check("audit lead: status NEW, source GOOGLE_ORGANIC", auditLead && auditLead.status === "NEW" && auditLead.source === "GOOGLE_ORGANIC",
      JSON.stringify(auditLead || null));
    const contactLead = leads.find((l) => !l.audit_request);
    check("consultation lead: status NEW, source GOOGLE_ORGANIC", contactLead && contactLead.status === "NEW" && contactLead.source === "GOOGLE_ORGANIC",
      JSON.stringify(contactLead || null));
    /* notified 0 alone also fits a send that was tried and failed; this
     * exact reason means nothing was configured, so nothing was tried. */
    const NOT_TRIED = "EMAIL NOTIFY_NOT_CONFIGURED | SLACK SLACK_NOT_CONFIGURED";
    check("no notification tried: both fixture leads unnotified, nothing configured",
      leads.length === 2 && leads.every((l) => !l.notified && l.notify_error === NOT_TRIED), JSON.stringify(leads.map((l) => [l.notified, l.notify_error])));
    check("no request to GA4 was even attempted", ![...blocked].some((h) => /google-analytics|googletagmanager/.test(h)), "");
    check("blocked outside hosts (listed, not reached)", true, [...blocked].sort().join(", ") || "none");

    /* 6. Delivery recorded and measured, on the local copy. */
    const out = [];
    const capture = (sx) => out.push(String(sx));
    const code = auditLead ? await leadStatus([String(auditLead.id), "AUDIT_DELIVERED", "--by", "CHUDI", "--note", "preview-e2e fixture", "--apply"], db, capture) : 1;
    check("lead-status records the audit as delivered", code === 0 && /^APPLIED/.test(out.join("\n")), out.join(" | "));
    const day = (d) => d.toISOString().slice(0, 10);
    const today = new Date();
    const rep = [];
    await funnelReport(["--since", day(today), "--until", day(new Date(today.getTime() + 86400000)), "--json"], db, (x) => rep.push(x));
    const r = JSON.parse(rep.join("\n"));
    check("report: one audit request, delivered on time", r.leads.audit_requests === 1 && r.leads.audit_delivered === 1 && r.sla_2_business_days.met === 1,
      JSON.stringify({ leads: r.leads, sla: r.sla_2_business_days }));
    check("report: form events counted", r.events.audit_request === 1 && r.events.contact_submit === 1 && r.events.lead_submit === 2,
      JSON.stringify(r.events));
    check("report: never-sent events stay UNMEASURED", Object.values(r.events_never_sent).every((v) => v === "UNMEASURED"), JSON.stringify(r.events_never_sent));
  } catch (e) {
    check("run completed", false, e.message);
  } finally {
    await cleanup();
    for (const sg of SIGNALS) process.removeListener(sg, onSignal);
  }
  for (const c of results) log(`${c.ok ? "PASS" : "FAIL"}  ${c.name}${c.detail ? `: ${c.detail}` : ""}`);
  if (interrupted) { log(`PREVIEW E2E STOPPED by ${interrupted}; not a result`); return 130; }
  const failed = results.filter((c) => !c.ok).length;
  log(failed ? `PREVIEW E2E FAIL (${failed} of ${results.length})` : `PREVIEW E2E PASS (${results.length} checks)`);
  return failed ? 1 : 0;
}

if (isEntry(import.meta.url)) process.exit(await run());
