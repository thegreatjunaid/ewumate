// UI test: loads the real page in jsdom against the real server and clicks through it.
// Run with: npm test (after smoke.js) or node test/ui.js
"use strict";
const { spawn } = require("child_process");
const fs = require("fs"), os = require("os"), path = require("path"), crypto = require("crypto");
const { JSDOM } = require("jsdom");
const { io: realIo } = require("socket.io-client");

const ROOT = path.join(__dirname, "..");
const PORT = 4050, URL = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (ok, msg) => { console.log(ok ? "ok:" : "FAIL:", msg); if (!ok) failed = true; };

const srv = spawn("node", ["server.js"], {
  cwd: ROOT, stdio: "ignore",
  env: { ...process.env, PORT, DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "ui-")), HASH_SALT: "t" },
});

async function waitForServer() {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(URL + "/healthz")).ok) return; } catch { /* not up yet */ } await sleep(150); }
  throw new Error("server did not start");
}

function openPage() {
  const html = fs.readFileSync(path.join(ROOT, "public/index.html"), "utf8").replace(/<script[^>]*><\/script>/g, "").replace(/<link[^>]*>/g, "");
  const dom = new JSDOM(html, { url: URL + "/", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  w.io = (o) => realIo(URL, o);
  w.crypto.randomUUID = () => crypto.randomUUID();
  w.fetch = () => Promise.reject(new Error("no network needed for the lists")); // proves the page works without downloading any list
  w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  const errs = []; w.addEventListener("error", (e) => errs.push(e.message));
  w.eval(fs.readFileSync(path.join(ROOT, "public/app.js"), "utf8"));
  return { w, d: w.document, errs };
}

const bot = async (n, opts) => {
  const s = realIo(URL, { auth: { deviceId: "ui-bot-device-" + String(n).padStart(8, "0"), adult: true }, reconnection: false });
  await new Promise((r) => s.once("connect", r));
  if (opts) s.emit("find", opts);
  return s;
};

(async () => {
  await waitForServer();

  // ---- Files and headers ----
  const appJs = fs.readFileSync(path.join(ROOT, "public/app.js"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "public/style.css"), "utf8");
  const html = fs.readFileSync(path.join(ROOT, "public/index.html"), "utf8");
  const inline = JSON.parse(appJs.match(/const DEPT_FALLBACK = (.*);\n/)[1]);
  const file = JSON.parse(fs.readFileSync(path.join(ROOT, "public/departments.json"), "utf8"));
  check(JSON.stringify(inline) === JSON.stringify(file), "department list in app.js is identical to public/departments.json");
  check(/\.stage \{[^}]*url\(\/campus\.jpg\)/.test(css) && fs.existsSync(path.join(ROOT, "public/campus.jpg")), "chat area has the campus photo as a faint background");
  check(/body::before \{[^}]*url\(\/campus\.jpg\)/.test(css), "home page has the campus photo background");
  check(/id="ic-pair"/.test(html) && /id="ic-group"/.test(html) && /id="logo"/.test(html), "cartoon logo and 1-on-1 / group icons are in the page");
  const hdr = (await fetch(URL + "/app.js")).headers.get("cache-control") || "";
  check(/no-cache/.test(hdr), "app.js is always revalidated (no stale copy after an update) -> " + hdr);

  // ---- Page ----
  const { w, d, errs } = openPage();
  const $ = (id) => d.getElementById(id);
  const click = (el) => el.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  const change = (el) => el.dispatchEvent(new w.Event("change", { bubbles: true }));
  await sleep(150);

  check(/EWUMATE/.test(d.querySelector("h1").textContent) && /EWUMATE/.test(d.querySelector(".brand").textContent), "name is EWUMATE");
  check($("deptMenu").hidden && $("deptBtn").getAttribute("aria-expanded") === "false", "department menu starts closed");
  check($("deptMenu").querySelectorAll(".ditem").length === 12, "menu has 11 departments plus a 'don't show' choice even with no network");
  click($("deptBtn"));
  check(!$("deptMenu").hidden && $("deptBtn").getAttribute("aria-expanded") === "true", "clicking the bar opens the menu");
  click($("deptMenu").querySelector('.ditem[data-id="pharm"]'));
  check($("deptMenu").hidden && $("deptBtnText").textContent === "Pharmacy", "choosing Pharmacy closes the menu and shows it in the bar");
  check($("tagChips").textContent.includes("EWU") && $("tagChips").textContent.includes("Pharmacy"), "badge shows EWU and Pharmacy");
  check(!$("similarDept").disabled && /Pharmacy/.test($("similarText").textContent), "similar-department toggle turns on -> " + $("similarText").textContent);
  click($("deptBtn"));
  $("deptMenu").dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  check($("deptMenu").hidden, "Escape closes the menu");
  click($("deptBtn")); click(d.body);
  check($("deptMenu").hidden, "clicking outside closes the menu");
  click($("deptBtn")); click($("deptMenu").querySelector('.ditem[data-id=""]'));
  check($("deptBtnText").textContent === "Choose your department" && $("similarDept").disabled, "'Don't show my department' clears it");
  check($("sizeSeg").hidden, "group size is hidden for 1-on-1");
  d.querySelector('input[name="mode"][value="group"]').checked = true; change(d.querySelector('input[name="mode"][value="group"]'));
  check(!$("sizeSeg").hidden, "group size (3 or 4) appears for group chat");

  // ---- Group flow through the real UI ----
  click($("deptBtn")); click($("deptMenu").querySelector('.ditem[data-id="eee"]'));
  $("similarDept").checked = true; change($("similarDept"));
  d.querySelector('input[name="gsize"][value="3"]').checked = true; change(d.querySelector('input[name="gsize"][value="3"]'));
  const saved = JSON.parse(w.localStorage.getItem("op_prefs"));
  check(saved.dept === "eee" && saved.groupSize === 3 && saved.mode === "group", "choices saved");
  $("agree").checked = true; change($("agree")); click($("start"));
  await sleep(400);
  check(!$("waitCard").hidden && /1 of 3/.test($("waitSub").textContent) && /Electrical/.test($("waitSub").textContent), "waiting card -> " + $("waitSub").textContent);
  const opt = { mode: "group", campus: "ewu", sameCampus: true, similarDept: true, groupSize: 3 };
  const b1 = await bot(1, { ...opt, dept: "ece" }); await sleep(300);
  const b2 = await bot(2, { ...opt, dept: "eee" }); await sleep(600);
  check($("waitCard").hidden && /Group chat, 3 people/.test($("status").textContent), "group of 3 started -> " + $("status").textContent);
  check($("roster").querySelectorAll(".pill").length === 3 && $("roster").textContent.includes("ECE"), "roster shows everyone with department tags");
  b1.emit("message", "hi from ECE", () => {}); await sleep(300);
  const lab = d.querySelector(".row.them .who");
  check(lab && lab.textContent.includes("EWU") && lab.textContent.includes("ECE"), "message shows sender name and tags -> " + (lab && lab.textContent));
  const got = []; b1.on("message", (m) => got.push(m)); b2.on("message", (m) => got.push(m));
  $("input").value = "hello team"; click($("send")); await sleep(400);
  check(got.length === 2 && got.every((m) => m.text === "hello team"), "my message reaches the other two");
  click($("settingsBtn")); await sleep(200);
  check(!$("home").hidden && $("chat").hidden, "Change goes back to the home page");

  check(errs.length === 0, "no script errors " + errs.join("|"));
  [b1, b2].forEach((x) => x.close());
  srv.kill();
  console.log(failed ? "UI TESTS FAILED" : "UI TESTS PASSED");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error("CRASH", e); srv.kill(); process.exit(1); });
