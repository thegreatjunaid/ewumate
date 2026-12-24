"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const home = $("home"), chat = $("chat"), log = $("log"), input = $("input");
  const sendBtn = $("send"), nextBtn = $("next"), reportBtn = $("report"), micBtn = $("mic");
  const statusEl = $("status"), typingEl = $("typing"), onlineEl = $("online");
  const agree = $("agree"), startBtn = $("start"), dlg = $("reportDlg");
  const composer = $("composer"), recBar = $("recBar"), recTime = $("recTime");
  const picker = $("picker");
  const campusSel = $("campus"), deptSel = $("dept"), sameCampusChk = $("sameCampus"), similarChk = $("similarDept");
  const similarText = $("similarText"), tagChips = $("tagChips"), roster = $("roster"), dotEl = $("dot");
  const waitCard = $("waitCard"), waitTitle = $("waitTitle"), waitSub = $("waitSub"), waitDots = $("waitDots");
  const fallbackBtn = $("fallback"), settingsBtn = $("settingsBtn");
  const reportWho = $("reportWho"), reportTarget = $("reportTarget"), reportTitle = $("reportTitle");

  const MAX_VOICE_SEC = 60;
  const MAX_VOICE_BYTES = 580 * 1024;           // a little under the server limit
  const EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
  const ICON_PLAY = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z"/></svg>';
  const ICON_PAUSE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z"/></svg>';

  let socket = null;
  let state = "idle"; // idle | waiting | chatting | ended
  let typingTimer = null, iAmTyping = false, maskHintShown = false;

  // What the person picked on the home page (kept in this browser).
  let prefs = { mode: "pair", campus: "ewu", sameCampus: true, dept: "", similarDept: false, groupSize: 3 };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem("op_prefs") || "{}")); } catch { /* ignore */ }
  if (prefs.mode !== "group") prefs.mode = "pair";
  prefs.campus = typeof prefs.campus === "string" ? prefs.campus : "";
  prefs.sameCampus = prefs.sameCampus === true;
  prefs.dept = typeof prefs.dept === "string" ? prefs.dept : "";
  prefs.similarDept = prefs.similarDept === true;
  prefs.groupSize = prefs.groupSize === 4 ? 4 : 3;
  const savePrefs = () => { try { localStorage.setItem("op_prefs", JSON.stringify(prefs)); } catch { /* ignore */ } };

  let campuses = [];             // [{ id, short, name }] from /campuses.json
  const campusShort = (id) => { const c = campuses.find((x) => x.id === id); return c ? c.short : ""; };
  const ICONS = {
    cse: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4M10 8l-2 2 2 2M14 8l2 2-2 2"/>',
    eee: '<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z"/>',
    ece: '<circle cx="12" cy="11" r="2"/><path d="M12 13v8M8 7a5.6 5.6 0 0 0 0 8M16 7a5.6 5.6 0 0 1 0 8M5 4a9.5 9.5 0 0 0 0 14M19 4a9.5 9.5 0 0 1 0 14"/>',
    ce: '<path d="M2 19h20M4 19V9M20 19V9M4 9c4 0 4 6 8 6s4-6 8-6M8 19v-3M16 19v-3"/>',
    geb: '<path d="M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9M9 7h6M9 17h6"/>',
    pharm: '<path d="m10.5 20.5-7-7a4.95 4.95 0 0 1 7-7l7 7a4.95 4.95 0 0 1-7 7ZM8.5 8.5l7 7"/>',
    eng: '<path d="M2 5.5C4 4 8 4 12 6c4-2 8-2 10-.5V19c-2-1.5-6-1.5-10 .5-4-2-8-2-10-.5ZM12 6v13.5"/>',
    llb: '<path d="M12 3v18M7 21h10M5 7h14M5 7l-3 7a3.5 3.5 0 0 0 6 0L5 7ZM19 7l-3 7a3.5 3.5 0 0 0 6 0l-3-7Z"/>',
    sr: '<circle cx="12" cy="6" r="2.5"/><circle cx="5.5" cy="17" r="2.5"/><circle cx="18.5" cy="17" r="2.5"/><path d="M10.7 8.2 6.8 14.8M13.3 8.2l3.9 6.6M8 17h8"/>',
    soc: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2c2.9-.2 5 1.8 5 4.8"/>',
    is: '<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  };
  const DCOLOR = { cse: "#2f6fab", eee: "#b97700", ece: "#6a4c93", ce: "#8a5a2b", geb: "#2a8f5a", pharm: "#b83a74", eng: "#0a6a66", llb: "#8b2e2e", sr: "#d8402a", soc: "#2b7a8c", is: "#4b5fa8" };
  const iconSvg = (id, px) => '<svg viewBox="0 0 24 24" width="' + px + '" height="' + px + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[id] || "") + "</svg>";
  // Same data as public/departments.json (the server uses that file). test/ui.js checks the two are identical.
  const DEPT_FALLBACK = [{"id":"computing","name":"Computing","depts":[{"id":"cse","short":"CSE","name":"Computer Science & Engineering"}]},{"id":"electrical","name":"Electrical & Electronics","depts":[{"id":"eee","short":"EEE","name":"Electrical & Electronic Engineering"},{"id":"ece","short":"ECE","name":"Electronics & Communications Engineering"}]},{"id":"civil","name":"Civil Engineering","depts":[{"id":"ce","short":"Civil","name":"Civil Engineering"}]},{"id":"lifesci","name":"Genetic Engineering & Biotech","depts":[{"id":"geb","short":"GEB","name":"Genetic Engineering & Biotechnology"}]},{"id":"pharmacy","name":"Pharmacy","depts":[{"id":"pharm","short":"Pharmacy","name":"Pharmacy"}]},{"id":"english","name":"English","depts":[{"id":"eng","short":"English","name":"English"}]},{"id":"law","name":"Law","depts":[{"id":"llb","short":"Law","name":"Law"}]},{"id":"social","name":"Social Sciences","depts":[{"id":"sr","short":"Social Relations","name":"Social Relations"},{"id":"soc","short":"Sociology","name":"Sociology"}]},{"id":"info","name":"Information Studies","depts":[{"id":"is","short":"Info Studies","name":"Information Studies"}]},{"id":"other","name":"Other","depts":[{"id":"other","short":"Other","name":"Other / not listed"}]}];
  const CAMPUS_FALLBACK = [{ id: "ewu", short: "EWU", name: "East West University" }];
  let fields = [];               // [{ id, name, depts: [{ id, short, name }] }] from /departments.json
  const deptShort = (id) => { for (const f of fields) for (const d of f.depts) if (d.id === id) return d.short; return ""; };
  const deptFull = (id) => { for (const f of fields) for (const d of f.depts) if (d.id === id) return d.name; return ""; };
  const fieldNameOf = (id) => { const f = fields.find((x) => x.depts.some((d) => d.id === id)); return f ? f.name : ""; };
  // Tags shown next to a person: campus and department, only what they chose (never "Other").
  const tagsOf = (info) => {
    const t = [];
    if (info && info.campus && info.campus !== "other" && campusShort(info.campus)) t.push({ text: campusShort(info.campus), kind: "campus" });
    if (info && info.dept && info.dept !== "other" && deptShort(info.dept)) t.push({ text: deptShort(info.dept), kind: "dept" });
    return t;
  };
  function fillTags(el, info) {
    for (const t of tagsOf(info)) {
      const sp = document.createElement("span");
      sp.className = "tg " + t.kind;
      sp.textContent = t.text;
      el.appendChild(sp);
    }
  }

  // Current room
  let chatMode = "pair";         // "pair" | "group" (what the current chat is)
  let myIdx = 0;                 // my number in a group ("Stranger 2")
  let known = new Map();         // idx -> { campus, dept } (also for people who already left)
  let active = new Set();        // group: idx of people still inside
  const typers = new Map();      // idx -> expiry timer (0 is the stranger in a 1-on-1)
  let waitTimer = null;

  // Per-chat message bookkeeping
  let byId = new Map();          // server message id -> entry
  let lastMine = null;           // newest message I sent (shows Sent / Seen)
  let seenUpTo = 0;              // highest of my message ids the stranger has seen
  let lastIncoming = 0, lastSeenSent = 0;
  let urls = [], playing = null; // voice blob urls and the audio currently playing
  let rec = null;                // active recording

  // A random id kept in this browser. Bans apply to it, not to the shared mobile IP.
  function deviceId() {
    try {
      let id = localStorage.getItem("op_device");
      if (!id) {
        id = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now().toString(36).padEnd(16, "0"));
        localStorage.setItem("op_device", id);
      }
      return id;
    } catch {
      return crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2) + "0000000000";
    }
  }

  const setStatus = (t) => { statusEl.textContent = t; };
  const scrollDown = () => { log.scrollTop = log.scrollHeight; };
  const fmt = (sec) => { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0"); };

  function addLine(text, cls) {
    const el = document.createElement("div");
    el.className = cls;
    el.textContent = text; // never HTML
    log.appendChild(el);
    scrollDown();
    return el;
  }

  function clearLog() {
    closePicker();
    if (playing) { playing.pause(); playing = null; }
    urls.forEach((u) => URL.revokeObjectURL(u));
    urls = [];
    byId = new Map(); lastMine = null; seenUpTo = 0; lastIncoming = 0; lastSeenSent = 0;
    log.textContent = "";
    for (const t of typers.values()) clearTimeout(t);
    typers.clear();
    renderTyping();
  }

  // ---- Group helpers ----
  const nameOf = (idx) => "Stranger " + idx;
  const plainLabel = (idx) => { const t = tagsOf(known.get(idx)).map((x) => x.text); return nameOf(idx) + (t.length ? " (" + t.join(", ") + ")" : ""); };
  function makeLabel(idx) {
    const el = document.createElement("div");
    el.className = "who c" + (idx % 6);
    const nm = document.createElement("span");
    nm.className = "nm"; nm.textContent = nameOf(idx);
    el.appendChild(nm);
    fillTags(el, known.get(idx));
    return el;
  }

  function renderRoster() {
    roster.textContent = "";
    const show = state === "chatting" && (chatMode === "group" || tagsOf(known.get(0)).length > 0);
    roster.hidden = !show;
    if (!show) return;
    const keys = chatMode === "group" ? [...known.keys()].sort((a, b) => a - b) : [0];
    for (const idx of keys) {
      const p = document.createElement("span");
      const me = chatMode === "group" && idx === myIdx;
      p.className = "pill c" + (chatMode === "group" ? idx % 6 : 0) + (active.has(idx) ? "" : " gone");
      const nm = document.createElement("span");
      nm.className = "nm";
      nm.textContent = chatMode !== "group" ? "Stranger" : me ? "You (" + nameOf(idx) + ")" : nameOf(idx);
      p.appendChild(nm);
      fillTags(p, known.get(idx));
      roster.appendChild(p);
    }
  }

  // Waiting card: shows what is being searched for and, for groups, how many people are here.
  function renderWait(d) {
    const group = prefs.mode === "group";
    const need = (d && d.need) || prefs.groupSize, have = Math.min((d && d.have) || 1, need);
    waitTitle.textContent = group ? "Waiting for your group" : "Looking for someone";
    waitDots.textContent = "";
    waitDots.className = "wait-dots" + (group ? " people" : "");
    for (let i = 0; i < (group ? need : 3); i++) {
      const sp = document.createElement("span");
      if (group && i < have) sp.className = "on";
      waitDots.appendChild(sp);
    }
    const parts = [];
    if (group) parts.push(`${have} of ${need} people are here. The chat starts when ${need} are ready.`);
    const camp = ""; // every user here is from EWU, so only the department filter is worth mentioning
    const fieldName = prefs.similarDept && prefs.dept ? fieldNameOf(prefs.dept) : "";
    if (camp && fieldName) parts.push(`Matching only students from ${camp} in ${fieldName}.`);
    else if (camp) parts.push(`Matching only students from ${camp}.`);
    else if (fieldName) parts.push(`Matching only people in ${fieldName}.`);
    else if (!group) parts.push("This can take a moment.");
    waitSub.textContent = parts.join(" ");
  }

  function renderTyping() {
    const ids = [...typers.keys()];
    typingEl.hidden = state !== "chatting" || !ids.length;
    if (typingEl.hidden) return;
    if (chatMode !== "group") typingEl.textContent = "Stranger is typing…";
    else if (ids.length === 1) typingEl.textContent = nameOf(ids[0]) + " is typing…";
    else if (ids.length === 2) typingEl.textContent = nameOf(ids[0]) + " and " + nameOf(ids[1]) + " are typing…";
    else typingEl.textContent = "Several people are typing…";
  }
  function setTyper(key, on) {
    clearTimeout(typers.get(key));
    if (on) typers.set(key, setTimeout(() => setTyper(key, false), 5000)); else typers.delete(key);
    renderTyping();
  }

  // ---- Message rows (text or voice) ----
  // entry = { id, who: "me"|"them", row, bubble, reactsEl, metaEl, react: { me, them } }
  function addRow(who, build, from) {
    const row = document.createElement("div");
    row.className = "row " + who;
    if (who === "them" && chatMode === "group" && from) {
      row.classList.add("g", "c" + (from % 6));
      row.appendChild(makeLabel(from));
    } else if (who === "me" && chatMode === "group") row.classList.add("g");
    const bubble = document.createElement("div");
    bubble.className = "msg";
    bubble.tabIndex = 0;
    bubble.setAttribute("role", "button");
    bubble.setAttribute("aria-label", "Message. Press Enter to react.");
    build(bubble);
    const reactsEl = document.createElement("div");
    reactsEl.className = "reacts";
    const metaEl = document.createElement("div");
    metaEl.className = "meta";
    row.append(bubble, reactsEl, metaEl);
    const entry = { id: 0, who, row, bubble, reactsEl, metaEl, react: new Map() }; // react: "me" | sender number -> emoji
    row._entry = entry;
    log.appendChild(row);
    scrollDown();
    return entry;
  }

  function addText(who, text, id, from) {
    const entry = addRow(who, (b) => { b.textContent = text; }, from); // never HTML
    if (id) register(entry, id);
    return entry;
  }

  function register(entry, id) {
    entry.id = id;
    byId.set(id, entry);
    entry.row.classList.remove("pending");
    if (entry.who === "me") updateStatus();
  }

  function trackMine(entry) {
    entry.row.classList.add("pending");
    lastMine = entry;
    updateStatus();
  }

  function updateStatus() {
    for (const el of log.querySelectorAll(".meta")) { el.textContent = ""; el.classList.remove("seen"); }
    const e = lastMine;
    if (!e || !e.row.isConnected) return;
    if (!e.id) e.metaEl.textContent = "Sending…";
    else if (chatMode === "group") e.metaEl.textContent = ""; // no read receipts in groups
    else if (e.id <= seenUpTo) { e.metaEl.textContent = "Seen"; e.metaEl.classList.add("seen"); }
    else e.metaEl.textContent = "Sent";
  }

  function dropEntry(entry) {
    entry.row.remove();
    if (lastMine === entry) {
      lastMine = null;
      const mine = [...log.querySelectorAll(".row.me")];
      lastMine = mine.length ? mine[mine.length - 1]._entry : null;
    }
    updateStatus();
  }

  // ---- Seen ----
  function markSeen() {
    if (state !== "chatting" || !socket || chatMode === "group") return;
    if (document.visibilityState !== "visible") return;
    if (lastIncoming > lastSeenSent) { lastSeenSent = lastIncoming; socket.emit("seen", lastIncoming); }
  }
  document.addEventListener("visibilitychange", markSeen);
  window.addEventListener("focus", markSeen);

  // ---- Reactions ----
  function renderReacts(entry) {
    entry.reactsEl.textContent = "";
    const order = [...entry.react.keys()].filter((k) => k !== "me");
    if (entry.react.has("me")) order.push("me");
    for (const who of order) {
      const emoji = entry.react.get(who);
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip" + (who === "me" ? " mine" : "");
      chip.textContent = emoji;
      const them = chatMode === "group" ? nameOf(who) : "Stranger";
      chip.setAttribute("aria-label", who === "me" ? `Your reaction ${emoji}. Press to remove.` : `${them} reacted ${emoji}`);
      if (who === "me") chip.addEventListener("click", (ev) => { ev.stopPropagation(); sendReaction(entry, null); });
      else chip.disabled = true;
      entry.reactsEl.appendChild(chip);
    }
  }

  function sendReaction(entry, emoji) {
    if (!entry.id || state !== "chatting") return;
    if (emoji) entry.react.set("me", emoji); else entry.react.delete("me");
    renderReacts(entry);
    socket.emit("react", entry.id, emoji);
  }

  let pickerFor = null;
  function openPicker(entry) {
    if (!entry.id || state !== "chatting") return;
    if (pickerFor === entry) return closePicker();
    pickerFor = entry;
    picker.textContent = "";
    for (const e of EMOJIS) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = e;
      b.setAttribute("role", "menuitem");
      b.setAttribute("aria-label", "React " + e);
      if (entry.react.get("me") === e) b.classList.add("on");
      b.addEventListener("click", (ev) => {
        ev.stopPropagation();
        sendReaction(entry, entry.react.get("me") === e ? null : e);
        closePicker();
        entry.bubble.focus({ preventScroll: true });
      });
      picker.appendChild(b);
    }
    picker.hidden = false;
    const r = entry.bubble.getBoundingClientRect(), pw = picker.offsetWidth, ph = picker.offsetHeight;
    let top = r.top - ph - 6;
    if (top < 4) top = r.bottom + 6;
    let left = entry.who === "me" ? r.right - pw : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
    picker.style.top = top + "px";
    picker.style.left = left + "px";
    picker.firstChild.focus({ preventScroll: true });
  }
  function closePicker() { pickerFor = null; picker.hidden = true; }

  log.addEventListener("click", (ev) => {
    if (ev.target.closest(".vplay")) return;
    const bubble = ev.target.closest(".msg");
    if (bubble) { ev.stopPropagation(); openPicker(bubble.parentElement._entry); }
  });
  log.addEventListener("keydown", (ev) => {
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.classList && ev.target.classList.contains("msg")) {
      ev.preventDefault();
      openPicker(ev.target.parentElement._entry);
    }
  });
  document.addEventListener("click", (ev) => { if (!picker.hidden && !picker.contains(ev.target)) closePicker(); });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !picker.hidden) closePicker(); });
  log.addEventListener("scroll", closePicker, { passive: true });
  window.addEventListener("resize", closePicker);

  // ---- Voice playback ----
  function buildVoice(bubble, blobUrl, dur) {
    bubble.classList.add("has-voice");
    bubble.setAttribute("aria-label", "Voice message, " + fmt(dur) + ". Press Enter to react.");
    const wrap = document.createElement("div");
    wrap.className = "voice";
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "vplay"; btn.innerHTML = ICON_PLAY;
    btn.setAttribute("aria-label", "Play voice message");
    const bar = document.createElement("div"); bar.className = "vbar";
    const fill = document.createElement("div"); fill.className = "vfill"; bar.appendChild(fill);
    const time = document.createElement("span"); time.className = "vtime"; time.textContent = fmt(dur);
    wrap.append(btn, bar, time);
    bubble.appendChild(wrap);

    const audio = new Audio(blobUrl);
    audio.preload = "auto";
    const reset = () => { btn.innerHTML = ICON_PLAY; btn.setAttribute("aria-label", "Play voice message"); fill.style.width = "0"; time.textContent = fmt(dur); };
    audio.addEventListener("timeupdate", () => {
      fill.style.width = Math.min(100, (audio.currentTime / dur) * 100) + "%";
      time.textContent = fmt(Math.max(0, dur - audio.currentTime));
    });
    audio.addEventListener("ended", () => { if (playing === audio) playing = null; audio.currentTime = 0; reset(); });
    audio.addEventListener("pause", () => { if (!audio.ended) { btn.innerHTML = ICON_PLAY; btn.setAttribute("aria-label", "Play voice message"); } });
    audio.addEventListener("error", () => { reset(); addLine("This voice message could not be played.", "sys warn"); });
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (!audio.paused) { audio.pause(); return; }
      if (playing && playing !== audio) playing.pause();
      playing = audio;
      audio.play().then(() => { btn.innerHTML = ICON_PAUSE; btn.setAttribute("aria-label", "Pause voice message"); }).catch(() => {});
    });
  }

  function addVoice(who, blob, dur, id, from) {
    const url = URL.createObjectURL(blob);
    urls.push(url);
    const entry = addRow(who, (b) => buildVoice(b, url, dur), from);
    if (id) register(entry, id);
    return entry;
  }

  // ---- Voice recording ----
  const canRecord = !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  if (!canRecord) micBtn.hidden = true;

  function pickMime() {
    for (const m of ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"]) {
      if (MediaRecorder.isTypeSupported(m)) return m;
    }
    return "";
  }

  async function startRec() {
    if (rec || state !== "chatting") return;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      addLine(e && e.name === "NotFoundError" ? "No microphone found." : "Microphone blocked. Allow microphone access in your browser to send voice messages.", "sys warn");
      return;
    }
    if (state !== "chatting") { stream.getTracks().forEach((t) => t.stop()); return; }
    let recorder;
    try {
      const mimeType = pickMime();
      recorder = new MediaRecorder(stream, mimeType ? { mimeType, audioBitsPerSecond: 24000 } : { audioBitsPerSecond: 24000 });
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      addLine("Voice messages are not supported in this browser.", "sys warn");
      return;
    }
    const r = rec = { recorder, stream, chunks: [], start: Date.now(), cancelled: false, timer: null };
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) r.chunks.push(e.data); };
    recorder.onstop = () => finishRec(r);
    recorder.start(250);
    composer.hidden = true; recBar.hidden = false;
    recTime.textContent = "0:00";
    r.timer = setInterval(() => {
      const sec = (Date.now() - r.start) / 1000;
      recTime.textContent = fmt(sec);
      if (sec >= MAX_VOICE_SEC) stopRec(false);
    }, 250);
  }

  function stopRec(cancel) {
    if (!rec) return;
    rec.cancelled = cancel;
    clearInterval(rec.timer);
    if (rec.recorder.state !== "inactive") rec.recorder.stop(); else finishRec(rec);
  }
  const cancelRec = () => stopRec(true);

  function finishRec(r) {
    if (rec !== r) return;
    rec = null;
    clearInterval(r.timer);
    r.stream.getTracks().forEach((t) => t.stop());
    recBar.hidden = true; composer.hidden = false;
    if (r.cancelled || state !== "chatting") return;
    const dur = Math.min((Date.now() - r.start) / 1000, MAX_VOICE_SEC);
    const blob = new Blob(r.chunks, { type: r.recorder.mimeType || "audio/webm" });
    if (dur < 0.6 || !blob.size) return addLine("Voice message too short.", "sys warn");
    if (blob.size > MAX_VOICE_BYTES) return addLine("Voice message is too large. Try a shorter one.", "sys warn");
    sendVoice(blob, dur);
  }

  async function sendVoice(blob, dur) {
    const entry = addVoice("me", blob, dur, 0);
    trackMine(entry);
    const audio = await blob.arrayBuffer();
    socket.timeout(15000).emit("voice", { audio, mime: blob.type, dur }, (err, res) => {
      if (err || !res || res.error) {
        dropEntry(entry);
        addLine(res && res.error === "slow" ? "Too many voice messages. Wait a moment." : "Voice message could not be sent.", "sys warn");
        return;
      }
      register(entry, res.id);
    });
  }

  micBtn.addEventListener("click", startRec);
  $("recCancel").addEventListener("click", cancelRec);
  $("recSend").addEventListener("click", () => stopRec(false));

  // ---- State ----
  function setState(s) {
    state = s;
    const chatting = s === "chatting";
    if (!chatting) { cancelRec(); closePicker(); }
    waitCard.hidden = s !== "waiting";
    dotEl.className = "dot " + s;
    if (s !== "waiting") { clearTimeout(waitTimer); waitTimer = null; fallbackBtn.hidden = true; }
    else if (!waitTimer) waitTimer = setTimeout(() => { if (state === "waiting" && prefs.similarDept) fallbackBtn.hidden = false; }, 25000);
    input.disabled = !chatting;
    sendBtn.disabled = !chatting;
    micBtn.disabled = !chatting;
    reportBtn.disabled = !chatting;
    if (!chatting) { for (const t of typers.values()) clearTimeout(t); typers.clear(); }
    renderTyping();
    renderRoster();
    nextBtn.textContent = s === "ended" ? "New chat" : chatMode === "group" ? "New group" : "Next";
    nextBtn.disabled = s === "waiting";
    if (chatting) input.focus();
  }

  function closeChat(statusText, line, cls) {
    setState("ended");
    setStatus(statusText);
    if (line) addLine(line, cls || "sys");
  }

  function connect() {
    socket = io({ auth: { deviceId: deviceId(), adult: true } });

    socket.on("waiting", (d) => {
      setState("waiting");
      setStatus("Searching…");
      renderWait(d);
    });
    socket.on("matched", (d) => {
      d = d || {};
      clearLog();
      chatMode = d.mode === "group" ? "group" : "pair";
      known = new Map(); active = new Set();
      if (chatMode === "group") {
        myIdx = Number(d.you) || 0;
        for (const m of d.members || []) { known.set(m.idx, { campus: m.campus || null, dept: m.dept || null }); active.add(m.idx); }
      } else { known.set(0, { campus: d.campus || null, dept: d.dept || null }); active.add(0); }
      setState("chatting");
      if (chatMode === "group") {
        setStatus(`Group chat, ${active.size} people`);
        addLine(`You are ${nameOf(myIdx)}. Say hello to the group! (সবাইকে হ্যালো বলুন!)`, "sys");
      } else {
        setStatus("Chatting with a stranger");
        addLine("You are connected. Say hello! (হ্যালো বলুন!)", "sys");
      }
      addLine("Tap a message to react to it.", "sys");
      renderRoster();
    });
    socket.on("member-joined", (m) => {
      if (chatMode !== "group" || !m) return;
      known.set(m.idx, { campus: m.campus || null, dept: m.dept || null }); active.add(m.idx);
      addLine(`${plainLabel(m.idx)} joined the group.`, "sys");
      setStatus(`Group chat, ${active.size} people`);
      renderRoster();
    });
    socket.on("member-left", (idx) => {
      if (chatMode !== "group") return;
      active.delete(idx); setTyper(idx, false);
      addLine(`${nameOf(idx)} left the group.`, "sys");
      setStatus(`Group chat, ${active.size} people`);
      renderRoster();
    });
    socket.on("group-ended", () => closeChat("Group ended", "Everyone else left, so the group has ended. Press New chat to find another."));
    socket.on("message", (m) => {
      setTyper(m.from || 0, false);
      addText("them", m.text, m.id, m.from);
      lastIncoming = m.id;
      markSeen();
    });
    socket.on("voice", (m) => {
      setTyper(m.from || 0, false);
      addVoice("them", new Blob([m.audio], { type: m.mime }), m.dur, m.id, m.from);
      lastIncoming = m.id;
      markSeen();
    });
    socket.on("seen", (id) => { if (id > seenUpTo) { seenUpTo = id; updateStatus(); } });
    socket.on("react", (id, emoji, from) => {
      const e = byId.get(id);
      if (!e || (emoji !== null && !EMOJIS.includes(emoji))) return;
      const key = chatMode === "group" ? from : "them";
      if (key === undefined || key === null) return;
      if (emoji === null) e.react.delete(key); else e.react.set(key, emoji);
      renderReacts(e);
    });
    socket.on("typing", (on, from) => setTyper(from || 0, !!on));
    socket.on("partner-left", () => closeChat("The stranger left", "The stranger left the chat."));
    socket.on("idle", () => closeChat("Chat closed", "Chat closed because nobody wrote for a while."));
    socket.on("reported", () => closeChat("Reported", "Thanks. You left the chat and your report was sent."));
    socket.on("slow-down", () => addLine("You are sending too fast. Wait a moment.", "sys warn"));
    socket.on("banned", (d) => closeChat("Blocked", `You were reported by several people and are blocked for ${d && d.minutes ? d.minutes : 30} minutes.`, "sys warn"));
    socket.on("server-restart", () => setStatus("Server is restarting. Reconnecting…"));
    socket.on("online", (n) => { onlineEl.textContent = n + " online"; });

    socket.on("disconnect", () => {
      if (state !== "ended") setState("ended");
      setStatus("Connection lost. Reconnecting…");
    });
    socket.on("connect", () => {
      if (state === "ended") setStatus("Connected. Press New chat.");
    });
    socket.on("connect_error", (e) => {
      const msg = {
        country: "This site is only available in Bangladesh.",
        banned: "You are blocked for a while because of reports.",
        "too-many": "Too many connections from your network. Wait a minute and retry.",
        full: "The site is full right now. Try again in a minute.",
        adult: "You must confirm that you are 18 or older.",
      }[e.message] || "Cannot connect. Check your internet.";
      closeChat(msg);
    });
  }

  function send() {
    const t = input.value.trim();
    if (!t || state !== "chatting") return;
    const entry = addText("me", t, 0, 0);
    trackMine(entry);
    socket.emit("message", t, (res) => {
      if (!res) { dropEntry(entry); return; } // blocked by the server (too fast, repeated, empty after filtering)
      entry.bubble.textContent = res.text;
      register(entry, res.id);
      if (res.masked && !maskHintShown) {
        maskHintShown = true;
        addLine("Links, phone numbers and some words are hidden for safety.", "sys");
      }
    });
    input.value = "";
    input.style.height = "auto";
    stopTyping();
  }

  function stopTyping() {
    clearTimeout(typingTimer);
    if (iAmTyping) { iAmTyping = false; socket.emit("typing", false); }
  }

  const syncStart = () => { startBtn.disabled = !agree.checked; };
  agree.addEventListener("change", syncStart);
  syncStart();

  // ---- Home options: mode, campus, department ----
  const modeInputs = document.querySelectorAll('input[name="mode"]');
  function renderBadge() {
    const cur = deptSel.value && deptSel.value !== "other" ? deptSel.value : "";
    $("deptBtnText").textContent = cur ? (deptShort(cur) === deptFull(cur) ? deptShort(cur) : deptShort(cur) + " – " + deptFull(cur)) : "Choose your department";
    $("deptBtnIcon").innerHTML = cur ? iconSvg(cur, 18) : "";
    $("deptBtnIcon").style.setProperty("--dc", DCOLOR[cur] || "#9fb0ae");
    $("deptBtnIcon").classList.toggle("empty", !cur);
    for (const it of document.querySelectorAll("#deptMenu .ditem")) it.setAttribute("aria-selected", String(it.dataset.id === cur));
    $("sizeSeg").hidden = prefs.mode !== "group";
    tagChips.textContent = "";
    fillTags(tagChips, { campus: campusSel.value, dept: deptSel.value });
    if (!tagChips.children.length) {
      const n = document.createElement("span");
      n.className = "none"; n.textContent = "no department shown";
      tagChips.appendChild(n);
    }
  }
  function syncOptions() {
    campusSel.value = "ewu"; sameCampusChk.checked = true; // this site is for EWU students only
    const campusOn = !!campusSel.value && campusSel.value !== "other";
    const deptOn = !!deptSel.value && deptSel.value !== "other";
    sameCampusChk.disabled = !campusOn;
    similarChk.disabled = !deptOn;
    if (!campusOn) sameCampusChk.checked = false;
    if (!deptOn) similarChk.checked = false;
    const fn = deptOn ? fieldNameOf(deptSel.value) : "";
    similarText.textContent = fn ? `Only similar departments (${fn})` : "Only a similar department";
    prefs.mode = [...modeInputs].find((r) => r.checked).value;
    prefs.campus = campusSel.value;
    prefs.sameCampus = sameCampusChk.checked;
    prefs.dept = deptSel.value;
    prefs.similarDept = similarChk.checked;
    prefs.groupSize = document.querySelector('input[name="gsize"]:checked').value === "4" ? 4 : 3;
    savePrefs();
    renderBadge();
  }
  function applyPrefsToForm() {
    for (const r of modeInputs) r.checked = r.value === prefs.mode;
    for (const r of document.querySelectorAll('input[name="gsize"]')) r.checked = Number(r.value) === prefs.groupSize;
    campusSel.value = [...campusSel.options].some((o) => o.value === prefs.campus) ? prefs.campus : "";
    deptSel.value = [...deptSel.options].some((o) => o.value === prefs.dept) ? prefs.dept : "";
    sameCampusChk.checked = prefs.sameCampus;
    similarChk.checked = prefs.similarDept;
    syncOptions();
  }
  modeInputs.forEach((r) => r.addEventListener("change", syncOptions));
  document.querySelectorAll('input[name="gsize"]').forEach((r) => r.addEventListener("change", syncOptions));
  // Department dropdown bar
  const menu = $("deptMenu"), deptBtn = $("deptBtn");
  const closeMenu = (focus) => { menu.hidden = true; deptBtn.setAttribute("aria-expanded", "false"); if (focus) deptBtn.focus(); };
  deptBtn.addEventListener("click", () => {
    const open = menu.hidden;
    menu.hidden = !open;
    deptBtn.setAttribute("aria-expanded", String(open));
    const first = menu.querySelector('.ditem[aria-selected="true"]') || menu.querySelector(".ditem");
    if (open && first) first.focus();
  });
  document.addEventListener("click", (e) => { if (!menu.hidden && !e.target.closest(".dsel")) closeMenu(false); });
  menu.addEventListener("keydown", (e) => {
    const items = [...menu.querySelectorAll(".ditem")], i = items.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); closeMenu(true); }
    else if (e.key === "ArrowDown") { e.preventDefault(); items[Math.min(i + 1, items.length - 1)].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[Math.max(i - 1, 0)].focus(); }
  });
  for (const el of [campusSel, deptSel, sameCampusChk, similarChk]) el.addEventListener("change", syncOptions);
  applyPrefsToForm();
  ((cl, fl) => { // the lists are built into this file, so the department bar never depends on a download
    campuses = cl; fields = fl;
    const addItem = (id, short, name) => {
      const it = document.createElement("button");
      it.type = "button"; it.className = "ditem"; it.dataset.id = id; it.setAttribute("role", "option");
      it.innerHTML = '<span class="di sm"></span><span class="dt"><strong></strong><small></small></span>';
      it.querySelector(".di").innerHTML = id ? iconSvg(id, 18) : "";
      it.querySelector(".di").style.setProperty("--dc", DCOLOR[id] || "#9fb0ae");
      if (!id) it.querySelector(".di").classList.add("empty");
      it.querySelector("strong").textContent = short;
      it.querySelector("small").textContent = name === short ? "" : name;
      it.addEventListener("click", () => { deptSel.value = id; syncOptions(); closeMenu(true); });
      menu.appendChild(it);
    };
    addItem("", "Don't show my department", "");
    for (const f of fl) for (const d of f.depts) if (d.id !== "other") addItem(d.id, d.short, d.name);
    for (const f of fl) {
      const g = document.createElement("optgroup");
      g.label = f.name;
      for (const d of f.depts) {
        const o = document.createElement("option");
        o.value = d.id; o.textContent = d.name;
        g.appendChild(o);
      }
      deptSel.appendChild(g);
    }
    applyPrefsToForm();
  })(CAMPUS_FALLBACK, DEPT_FALLBACK);

  const findOpts = () => {
    const o = { mode: prefs.mode };
    if (prefs.campus) { o.campus = prefs.campus; o.sameCampus = prefs.sameCampus; }
    if (prefs.dept) { o.dept = prefs.dept; o.similarDept = prefs.similarDept; }
    if (prefs.mode === "group") o.groupSize = prefs.groupSize;
    return o;
  };
  function startLooking() {
    clearLog();
    chatMode = prefs.mode;
    setState("waiting");
    setStatus("Searching…");
    renderWait(null);
    socket.emit("find", findOpts());
  }

  startBtn.addEventListener("click", () => {
    if (!agree.checked) return;
    syncOptions();
    home.hidden = true; chat.hidden = false;
    if (!socket) connect();
    startLooking();
  });

  nextBtn.addEventListener("click", () => {
    if (!socket || !socket.connected) return;
    if (state === "chatting") socket.emit("leave");
    startLooking();
  });

  // "Change": go back to the home page to pick another mode, campus or department.
  settingsBtn.addEventListener("click", () => {
    if (socket && socket.connected) socket.emit("leave");
    clearLog();
    setState("ended");
    chat.hidden = true; home.hidden = false;
  });

  // Nobody matching yet: keep waiting, but with anyone.
  fallbackBtn.addEventListener("click", () => {
    prefs.similarDept = false; similarChk.checked = false;
    syncOptions();
    if (socket && socket.connected) startLooking();
  });

  reportBtn.addEventListener("click", () => {
    if (state !== "chatting") return;
    const group = chatMode === "group";
    reportWho.hidden = !group;
    reportTitle.textContent = group ? "Report someone in this group" : "Report this stranger";
    if (group) {
      reportTarget.textContent = "";
      for (const idx of [...active].filter((i) => i !== myIdx).sort((a, b) => a - b)) {
        const o = document.createElement("option");
        o.value = String(idx); o.textContent = plainLabel(idx);
        reportTarget.appendChild(o);
      }
      if (!reportTarget.options.length) return;
    }
    dlg.showModal();
  });
  dlg.addEventListener("close", () => {
    if (dlg.returnValue === "ok" && state === "chatting") {
      const r = dlg.querySelector('input[name="reason"]:checked');
      socket.emit("report", r ? r.value : "other", chatMode === "group" ? Number(reportTarget.value) : undefined);
    }
    dlg.returnValue = "";
  });

  sendBtn.addEventListener("click", send);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
  });
  input.addEventListener("input", () => {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 120) + "px";
    if (state !== "chatting") return;
    if (!iAmTyping) { iAmTyping = true; socket.emit("typing", true); }
    clearTimeout(typingTimer);
    typingTimer = setTimeout(stopTyping, 1500);
  });
})();
