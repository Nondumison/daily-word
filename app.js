window.APP_VERSION = "1.4.0";
(function () {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const view = $("#view");
  const LIB = window.LIB;
  const TOPICS = LIB.topics;
  const topicName = id => (TOPICS.find(t => t.id === id) || {}).name || id;
  const topicIcon = id => (TOPICS.find(t => t.id === id) || {}).icon || "•";

  // ---------- storage ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem("dw." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem("dw." + k, JSON.stringify(v)); return true; } catch (e) { toast("Your phone's storage is full — couldn't save."); return false; } }
  };
  const settings = Object.assign({ fs: 1, time: "06:00", name: "Nondu", bible: "nkjv", theme: "plum", mode: "auto", useMine: true, prefer: "TPT" }, store.get("settings", {}));
  const saveSettings = () => store.set("settings", settings);
  // Bible version: built-in verses can show NKJV or KJV; imported verses keep their own wording.
  // Your own pasted wording (e.g. TPT, AMP) for a verse, keyed by reference: { "Isaiah 26:3": { TPT: "...", AMP: "..." } }
  const MY_VERSIONS = ["TPT", "AMP", "AMPC", "NIV", "NLT", "ESV", "MSG", "Other"];
  const myVerses = () => store.get("myverses", {});
  function mine(ref) {
    if (!settings.useMine) return null;
    const m = myVerses()[ref]; if (!m) return null;
    const ver = m[settings.prefer] ? settings.prefer : Object.keys(m)[0];
    return ver ? { ver, text: m[ver] } : null;
  }
  const vText = v => { const m = mine(v.ref); if (m) return m.text; return (!v.src && settings.bible === "nkjv" && window.NKJV && window.NKJV[v.ref]) ? window.NKJV[v.ref] : v.text; };
  const vLabel = v => { const m = mine(v.ref); if (m) return " · " + m.ver; return v.src ? "" : (settings.bible === "nkjv" ? " · NKJV" : " · KJV"); };
  document.documentElement.style.setProperty("--fs", settings.fs);

  // ---------- dates ----------
  const pad = n => String(n).padStart(2, "0");
  const keyOf = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const todayKey = () => keyOf(new Date());
  const dayNum = () => { const d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };

  // ---------- library ----------
  let ALL = [];
  function buildLibrary() {
    const items = [];
    LIB.verses.forEach(([ref, text, topics], i) => items.push({ id: "v" + i, kind: "verse", ref, text, topics }));
    LIB.declarations.forEach(([text, ref, topics], i) => items.push({ id: "d" + i, kind: "decl", ref, text, topics }));
    LIB.prayers.forEach((p, i) => items.push({ id: "p" + i, kind: "prayer", title: p.title, text: p.text, topics: p.topics, src: p.src }));
    LIB.words.forEach((w, i) => {
      items.push({ id: "w" + i, kind: "word", title: w.title, ref: w.ref, verse: w.verse, body: w.body, steps: w.steps, prayer: w.prayer, topics: w.topics, src: w.src });
      items.push({ id: "wp" + i, kind: "prayer", title: w.title, text: w.prayer, topics: w.topics, src: w.src });
    });
    for (const doc of store.get("imports", [])) {
      const src = "Added: " + doc.name;
      doc.verses.forEach(([ref, text, topics], i) => items.push({ id: doc.id + "v" + i, kind: "verse", ref, text, topics, src, imp: doc.id }));
      doc.declarations.forEach(([text, ref, topics], i) => items.push({ id: doc.id + "d" + i, kind: "decl", ref, text, topics, src, imp: doc.id }));
      doc.prayers.forEach((p, i) => items.push({ id: doc.id + "p" + i, kind: "prayer", title: p.title, text: p.text, topics: p.topics, src, imp: doc.id }));
      if (doc.word) items.push(Object.assign({ id: doc.id + "w", kind: "word", src, imp: doc.id }, doc.word));
    }
    ALL = items;
  }
  const byId = id => ALL.find(x => x.id === id);
  const ofKind = (k, topic) => ALL.filter(x => x.kind === k && (!topic || (x.topics || []).includes(topic)));

  // ---------- daily selection ----------
  function rng(seedStr) {
    let h = 1779033703 ^ seedStr.length;
    for (let i = 0; i < seedStr.length; i++) { h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    return function () { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  }
  function defaultFocus() { return TOPICS[dayNum() % TOPICS.length].id; }
  function focusToday() { const f = store.get("focus", null); return f && f.date === todayKey() ? f.topic : defaultFocus(); }

  function pick(pool, n, r, seen, today, recent) {
    const fresh = pool.filter(x => x.imp && (!seen[x.id] || seen[x.id] === today));
    const others = pool.filter(x => !fresh.includes(x));
    const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    // avoid repeating what was shown in the last few days when possible
    const notRecent = shuffle(others.filter(x => !recent.has(x.id)));
    const wasRecent = shuffle(others.filter(x => recent.has(x.id)));
    return [...fresh, ...notRecent, ...wasRecent].slice(0, n);
  }

  function todaysPicks(force) {
    const date = todayKey(), focus = focusToday();
    const cached = store.get("today", null);
    if (!force && cached && cached.date === date && cached.focus === focus && cached.v && byId(cached.v)) return cached;
    const r = rng(date + "|" + focus);
    const seen = store.get("seen", {});
    const history = store.get("history", []); // [{date, ids}]
    const recent = new Set(history.filter(h => h.date !== date).slice(-7).flatMap(h => h.ids));
    const pool = (k) => { const p = ofKind(k, focus); return p.length ? p : ofKind(k); };
    const v = pick(pool("verse"), 1, r, seen, date, recent)[0];
    let d = pick(pool("decl"), 5, r, seen, date, recent);
    if (d.length < 5) d = d.concat(pick(ofKind("decl").filter(x => !d.includes(x)), 5 - d.length, r, seen, date, recent));
    const p = pick(pool("prayer"), 1, r, seen, date, recent)[0];
    const w = pick(pool("word"), 1, r, seen, date, recent)[0];
    const picks = { date, focus, v: v && v.id, d: d.map(x => x.id), p: p && p.id, w: w && w.id };
    const ids = [picks.v, ...picks.d, picks.p, picks.w].filter(Boolean);
    ids.forEach(id => { if (!seen[id]) seen[id] = date; });
    store.set("seen", seen);
    const h = history.filter(x => x.date !== date); h.push({ date, ids }); store.set("history", h.slice(-14));
    store.set("today", picks);
    return picks;
  }

  // ---------- helpers ----------
  const plural = (n, w) => n + " " + w + (n === 1 ? "" : "s");
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let toastT;
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 2600); }
  function openSheet(html) { $("#sheet-body").innerHTML = html; $("#sheet").hidden = false; }
  function closeSheet() { $("#sheet").hidden = true; $("#sheet-body").innerHTML = ""; }
  $("#sheet").addEventListener("click", e => { if (e.target.hasAttribute("data-close")) closeSheet(); });

  // ---------- icons (inline SVG, 1.75 stroke) ----------
  const svg = (d, fill) => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="${fill ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const IC = {
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    share: '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
    speaker: '<path d="M4 10v4h4l5 4V6L8 10H4z"/><path d="M16.5 9a4 4 0 0 1 0 6"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="1.5"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/>',
    chev: '<path d="M9 6l6 6-6 6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>'
  };
  const icon = (n, fill) => svg(IC[n], fill);

  const saved = () => store.get("saved", []);
  const isSaved = id => saved().includes(id);
  function toggleSave(id, btn) {
    let s = saved();
    if (s.includes(id)) s = s.filter(x => x !== id); else s.unshift(id);
    store.set("saved", s);
    if (btn) { btn.classList.toggle("on", s.includes(id)); btn.innerHTML = icon("heart", s.includes(id)); }
    toast(s.includes(id) ? "Saved" : "Removed from saved");
  }
  const heart = id => `<button class="icon-btn ${isSaved(id) ? "on" : ""}" data-save="${esc(id)}" aria-label="Save">${icon("heart", isSaved(id))}</button>`;
  const shareBtn = id => `<button class="icon-btn" data-share="${esc(id)}" aria-label="Share">${icon("share")}</button>`;

  function plainText(it) {
    if (it.kind === "verse") return `"${vText(it)}" — ${it.ref}${vLabel(it).replace(" · ", " ")}`;
    if (it.kind === "decl") return it.text + (it.ref ? ` (${it.ref})` : "");
    if (it.kind === "prayer") return it.title + "\n\n" + it.text;
    if (it.kind === "word") return `${it.title}\n\n"${it.verse}" — ${it.ref}\n\n${(it.body || []).join("\n\n")}`;
    return it.text || "";
  }
  async function share(id) {
    const it = byId(id); if (!it) return;
    const text = plainText(it);
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast("Copied"); }
    } catch (e) { /* cancelled */ }
  }

  let speaking = null;
  function speak(text, btn) {
    const ss = window.speechSynthesis;
    if (!ss) { toast("Read-aloud isn't available on this device."); return; }
    if (speaking) { ss.cancel(); speaking.innerHTML = icon("speaker") + "<span>Listen</span>"; const same = speaking === btn; speaking = null; if (same) return; }
    const u = new SpeechSynthesisUtterance(text);
    const voices = ss.getVoices();
    u.voice = voices.find(v => /en-ZA/i.test(v.lang)) || voices.find(v => /en-GB/i.test(v.lang)) || voices.find(v => /^en/i.test(v.lang)) || null;
    u.rate = 0.92;
    u.onend = () => { if (speaking) speaking.innerHTML = icon("speaker") + "<span>Listen</span>"; speaking = null; };
    speaking = btn; btn.innerHTML = icon("stop") + "<span>Stop</span>";
    ss.speak(u);
  }

  // ---------- prayed / streak ----------
  const prayed = () => store.get("prayed", {});
  function streak() {
    const p = prayed(); let n = 0; const d = new Date();
    if (!p[keyOf(d)]) d.setDate(d.getDate() - 1);
    while (p[keyOf(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  // ---------- views ----------
  function greeting() { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; }

  function setPrayed(on) {
    const pr = prayed(), k = todayKey();
    if (on) pr[k] = true; else delete pr[k];
    store.set("prayed", pr);
  }

  function streakInfo() {
    const n = streak(), done = !!prayed()[todayKey()];
    openSheet(`<h3>Your prayer streak</h3>
      <p>Each day you finish your time with God, tap <b>Amen</b> at the bottom of the Today page. That marks the day as prayed.</p>
      <p>Every day in a row adds one to your streak. If a day is missed, the streak starts again from the next Amen.</p>
      <p class="note">${done ? "Today is marked as prayed." : "Today isn't marked yet."} Current streak: ${plural(n, "day")}.</p>
      <button class="btn ghost block" data-close>Close</button>`);
  }

  function renderToday() {
    const t = todaysPicks();
    const focus = t.focus;
    const v = byId(t.v), p = byId(t.p), w = byId(t.w);
    const decls = t.d.map(byId).filter(Boolean);
    const done = !!prayed()[todayKey()];
    const n = streak();
    const dateStr = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    view.innerHTML = `
      <header class="page-head">
        <p class="eyebrow">${esc(dateStr)}</p>
        <h1>${greeting()}${settings.name ? ", " + esc(settings.name) : ""}</h1>
        <div class="head-meta">
          <button class="pill ${done ? "done" : ""}" id="streakBtn">${done ? icon("check") : ""}${n ? plural(n, "day") + " streak" : "Start your streak"}</button>
          <span class="dot">·</span>
          <span>Focus: <button class="link" id="focusBtn">${esc(topicName(focus))}</button></span>
        </div>
      </header>

      ${testimonyHighlight()}

      ${v ? `<section class="block hero">
        <div class="block-head"><h2>Verse for today</h2>${wordingBtn(v)}${shareBtn(v.id)}${heart(v.id)}</div>
        <p class="verse">${esc(vText(v))}</p>
        <p class="ref">${esc(v.ref)}${vLabel(v)}</p>
      </section>` : ""}

      <section class="block">
        <div class="block-head"><h2>Declarations</h2><button class="text-btn" id="speakDecl">${icon("speaker")}<span>Listen</span></button></div>
        <p class="hint">Speak these out loud over your day.</p>
        <ul class="decl">${decls.map(d => `<li><p>${esc(d.text)}</p>${d.ref ? `<span class="ref-sm">${esc(d.ref)}</span>` : ""}</li>`).join("")}</ul>
      </section>

      ${p ? `<section class="block">
        <div class="block-head"><h2>Prayer</h2>${shareBtn(p.id)}${heart(p.id)}</div>
        <h3>${esc(p.title)}</h3>
        <div class="prayer dropcap clamp" id="prayerText">${esc(p.text)}</div>
        <button class="more-link" data-expand="prayerText">Read the full prayer</button>
        ${p.src ? `<p class="src">${esc(p.src)}</p>` : ""}
      </section>` : ""}

      ${w ? wordCard(w, true) : ""}

      <section class="amen ${done ? "done" : ""}">
        ${done
          ? `<p class="amen-title">${icon("check")} You've prayed today</p><p class="hint">${plural(n, "day")} in a row. See you tomorrow.</p><button class="text-btn quiet" id="undoAmen">Undo</button>`
          : `<p class="hint">Finished your time with God?</p><button class="btn block" id="amenBtn">Amen, I've prayed today</button><p class="hint small">This marks today and grows your streak.</p>`}
      </section>
    `;
    $("#streakBtn").onclick = streakInfo;
    const amen = $("#amenBtn");
    if (amen) amen.onclick = () => { setPrayed(true); toast(streak() > 1 ? "Amen. " + plural(streak(), "day") + " in a row." : "Amen. Your streak has started."); renderToday(); };
    const undo = $("#undoAmen");
    if (undo) undo.onclick = () => { setPrayed(false); renderToday(); };
    $("#focusBtn").onclick = () => {
      openSheet(`<h3>Today's focus</h3><p class="note">Your verse, declarations and prayer will come from this topic.</p>
        <div class="choice-list">${TOPICS.map(x => `<button class="${x.id === focus ? "on" : ""}" data-focus="${x.id}"><span>${esc(x.name)}</span>${x.id === focus ? icon("check") : ""}</button>`).join("")}</div>`);
    };
    const sd = $("#speakDecl");
    sd.onclick = () => speak(decls.map(d => d.text).join(". "), sd);
    fixClamps();
  }

  function wordCard(w, collapsed) {
    const id = "word_" + w.id;
    return `<section class="block">
      <div class="block-head"><h2>${collapsed ? "Word for today" : "Devotional"}</h2>${shareBtn(w.id)}${heart(w.id)}</div>
      <h3>${esc(w.title)}</h3>
      ${w.verse ? `<blockquote class="quote"><p>${esc(w.verse)}</p><cite>${esc(w.ref)}</cite></blockquote>` : ""}
      <div class="${collapsed ? "clamp" : ""}" id="${id}">
        ${(w.body || []).map(b => `<p>${esc(b)}</p>`).join("")}
        ${w.steps && w.steps.length ? `<h4>Live it out</h4><ul class="steps">${w.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}
        ${w.prayer && !collapsed ? `<h4>Prayer</h4><p class="prayer">${esc(w.prayer)}</p>` : ""}
      </div>
      ${collapsed ? `<button class="more-link" data-expand="${id}">Read more</button>` : ""}
      ${w.src ? `<p class="src">${esc(w.src)}</p>` : ""}
    </section>`;
  }

  function fixClamps() {
    view.querySelectorAll(".clamp").forEach(el => {
      if (el.scrollHeight <= el.clientHeight + 4) {
        el.classList.remove("clamp");
        const b = view.querySelector(`[data-expand="${el.id}"]`); if (b) b.remove();
      }
    });
  }

  // ---------- testimonies ----------
  const TTYPES = { testimony: "Testimony", miracle: "Miracle", answered: "Answered prayer", thanks: "Thanksgiving" };
  const testimonies = () => store.get("testimonies", []).sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.created - a.created);
  const fmtDate = k => { if (!k) return ""; const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric" }); };
  const thankBtn = t => `<button class="text-btn" data-thank="${esc(t.id)}">Thank You, Lord${t.thanks ? `<span class="count">${t.thanks}</span>` : ""}</button>`;

  function testimonyHighlight() {
    const ts = testimonies();
    if (!ts.length) return `<a class="band nudge" href="#testimonies"><span>What has God done for you lately?</span><b>Write a testimony ${icon("chev")}</b></a>`;
    const today = todayKey(), md = today.slice(5), yr = today.slice(0, 4);
    let t = ts.find(x => x.date && x.date.slice(5) === md && x.date.slice(0, 4) !== yr);
    let label = t ? "On this day in " + t.date.slice(0, 4) : "Remember what God did";
    if (!t) { const r = rng(today + "|testimony"); t = ts[Math.floor(r() * ts.length)]; }
    return `<section class="band remember">
      <div class="block-head"><h2>${esc(label)}</h2><a class="text-btn quiet" href="#testimonies">All</a></div>
      <h3>${esc(t.title || TTYPES[t.type] || "Testimony")}</h3>
      <p class="excerpt">${esc(t.text)}</p>
      <div class="foot"><span class="src">${esc(fmtDate(t.date))}</span>${thankBtn(t)}</div>
    </section>`;
  }

  function renderTestimonies() {
    const ts = testimonies();
    const thanks = ts.reduce((a, t) => a + (t.thanks || 0), 0);
    view.innerHTML = `<header class="page-head"><h1>Testimonies</h1><p class="lead">Write down what God has done, and thank Him for it.</p></header>
      <button class="btn block" data-new-t>Write a testimony</button>
      ${ts.length ? `<p class="hint center" style="margin-top:14px">${ts.length === 1 ? "1 testimony" : ts.length + " testimonies"}${thanks ? " · thanked God " + plural(thanks, "time") : ""}</p>` : ""}
      ${ts.length ? ts.map(t => `<section class="block entry">
          <div class="block-head"><h2>${esc(TTYPES[t.type] || TTYPES.testimony)}</h2><button class="icon-btn" data-edit-t="${esc(t.id)}" aria-label="Edit">${icon("edit")}</button></div>
          ${t.title ? `<h3>${esc(t.title)}</h3>` : ""}
          <div class="prayer clamp" id="t_${esc(t.id)}">${esc(t.text)}</div>
          <button class="more-link" data-expand="t_${esc(t.id)}">Read more</button>
          <div class="foot"><span class="src">${esc(fmtDate(t.date))}</span>${thankBtn(t)}</div>
        </section>`).join("")
        : `<div class="empty"><p>No testimonies yet.</p><p class="hint">Start with something small. Every answered prayer counts.</p></div>`}`;
    fixClamps();
  }

  function editTestimony(id) {
    const t = id ? store.get("testimonies", []).find(x => x.id === id) : null;
    const cur = t || { type: "testimony", date: todayKey(), title: "", text: "" };
    openSheet(`<h3>${t ? "Edit testimony" : "New testimony"}</h3>
      <div class="form">
        <label>Type<select id="tType">${Object.entries(TTYPES).map(([k, l]) => `<option value="${k}" ${k === cur.type ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label>Date<input type="date" id="tDate" value="${esc(cur.date)}"></label>
        <label>Title<input type="text" id="tTitle" maxlength="120" placeholder="e.g. Passed my CTFL exam" value="${esc(cur.title)}"></label>
        <label>What happened?<textarea id="tText" placeholder="Write it down so you never forget what God did…">${esc(cur.text)}</textarea></label>
      </div>
      <button class="btn block" id="tSave">Save</button>
      ${t ? `<button class="btn ghost block" id="tDel" style="margin-top:8px">Delete</button>` : ""}
      <button class="btn ghost block" data-close style="margin-top:8px">Cancel</button>`);
    $("#tSave").onclick = () => {
      const text = $("#tText").value.trim(), title = $("#tTitle").value.trim();
      if (!text && !title) return toast("Write a few words first.");
      const all = store.get("testimonies", []);
      const rec = { id: t ? t.id : "t" + Date.now().toString(36), type: $("#tType").value, date: $("#tDate").value || todayKey(), title, text, thanks: t ? t.thanks || 0 : 0, created: t ? t.created : Date.now() };
      const i = all.findIndex(x => x.id === rec.id);
      if (i >= 0) all[i] = rec; else all.push(rec);
      if (!store.set("testimonies", all)) return;
      closeSheet(); toast(t ? "Saved" : "Testimony saved. Glory to God."); route();
    };
    const del = $("#tDel");
    if (del) del.onclick = () => {
      if (!confirm("Delete this testimony?")) return;
      store.set("testimonies", store.get("testimonies", []).filter(x => x.id !== t.id));
      closeSheet(); route();
    };
  }

  function thank(id) {
    const all = store.get("testimonies", []);
    const t = all.find(x => x.id === id); if (!t) return;
    t.thanks = (t.thanks || 0) + 1;
    store.set("testimonies", all);
    toast("Thank You, Lord.");
    const y = window.scrollY; route(); window.scrollTo(0, y);
  }

  // ---------- your own wording for a verse ----------
  const wordingBtn = v => `<button class="icon-btn ${myVerses()[v.ref] ? "on" : ""}" data-wording="${esc(v.ref)}" aria-label="Add your own wording">${icon("edit")}</button>`;

  function editWording(ref) {
    const all = myVerses(), cur = all[ref] || {};
    const used = Object.keys(cur);
    const first = MY_VERSIONS.find(x => !used.includes(x)) || "TPT";
    openSheet(`<h3>${esc(ref)}</h3>
      <p class="hint">Copy this verse from your Bible app (YouVersion has TPT and the Amplified) and paste it here. The app will show your wording for this verse from now on.</p>
      ${used.length ? `<div class="saved-wording">${used.map(ver => `<div class="sw-item"><div class="sw-head"><b>${esc(ver)}</b><button class="text-btn quiet" data-delwording="${esc(ver)}">Remove</button></div><p>${esc(cur[ver])}</p></div>`).join("")}</div>` : ""}
      <div class="form">
        <label>Version<select id="wVer">${MY_VERSIONS.map(x => `<option ${x === first ? "selected" : ""}>${x}</option>`).join("")}</select></label>
        <label>Verse text<textarea id="wText" placeholder="Paste the verse here"></textarea></label>
      </div>
      <button class="btn block" id="wSave">Save wording</button>
      <button class="btn ghost block" data-close>Cancel</button>`);
    const fill = () => { $("#wText").value = cur[$("#wVer").value] || ""; };
    $("#wVer").onchange = fill; fill();
    $("#wSave").onclick = () => {
      const text = $("#wText").value.trim().replace(/^["“]|["”]$/g, "").trim();
      if (text.length < 5) return toast("Paste the verse first.");
      const ver = $("#wVer").value;
      const a = myVerses(); a[ref] = Object.assign(a[ref] || {}, { [ver]: text });
      if (!store.set("myverses", a)) return;
      settings.useMine = true; saveSettings();
      closeSheet(); toast("Saved your " + ver + " wording"); const y = window.scrollY; route(); window.scrollTo(0, y);
    };
    document.querySelectorAll("[data-delwording]").forEach(b => b.onclick = () => {
      const a = myVerses(); if (a[ref]) { delete a[ref][b.dataset.delwording]; if (!Object.keys(a[ref]).length) delete a[ref]; }
      store.set("myverses", a); closeSheet(); toast("Removed"); const y = window.scrollY; route(); window.scrollTo(0, y);
    });
  }

  function renderTopics() {
    view.innerHTML = `<header class="page-head"><h1>Topics</h1><p class="lead">Choose what you're believing God for.</p></header>
      <nav class="list">${TOPICS.map(t => {
        const n = ALL.filter(x => (x.topics || []).includes(t.id) && x.kind !== "word").length;
        return `<a href="#topic/${t.id}"><span class="name">${esc(t.name)}</span><span class="meta">${n}</span>${icon("chev")}</a>`;
      }).join("")}</nav>`;
  }

  let topicTab = "decl";
  function renderTopic(id) {
    const t = TOPICS.find(x => x.id === id); if (!t) return go("topics");
    const tabs = [["decl", "Declarations"], ["verse", "Verses"], ["prayer", "Prayers"], ["word", "Devotionals"]];
    const list = ofKind(topicTab, id);
    const isFocus = focusToday() === id;
    view.innerHTML = `<a class="back" href="#topics">Topics</a>
      <header class="page-head"><h1>${esc(t.name)}</h1>
        <div class="head-meta">${isFocus ? `<span>Today's focus</span>` : `<button class="link" data-focus="${id}">Make this today's focus</button>`}</div>
      </header>
      <div class="seg">${tabs.map(([k, l]) => `<button class="${k === topicTab ? "on" : ""}" data-ttab="${k}">${l}</button>`).join("")}</div>
      ${topicTab === "word"
        ? (list.length ? list.map(w => wordCard(w, false)).join("") : `<div class="empty"><p>No devotionals for this topic yet.</p></div>`)
        : (list.length ? `<section class="plain-list">${list.map(itemRow).join("")}</section>` : `<div class="empty"><p>Nothing here yet.</p><p class="hint">Add a document from More to fill this topic.</p></div>`)}`;
    view.querySelectorAll("[data-ttab]").forEach(b => b.onclick = () => { topicTab = b.dataset.ttab; renderTopic(id); });
    fixClamps();
  }

  function itemRow(it) {
    let inner = "";
    if (it.kind === "verse") inner = `<p class="t">${esc(vText(it))}</p><span class="ref-sm">${esc(it.ref)}${vLabel(it)}</span>`;
    else if (it.kind === "decl") inner = `<p class="t">${esc(it.text)}</p>${it.ref ? `<span class="ref-sm">${esc(it.ref)}</span>` : ""}`;
    else if (it.kind === "prayer") inner = `<h3>${esc(it.title)}</h3><div class="prayer clamp" id="pr_${esc(it.id)}">${esc(it.text)}</div><button class="more-link" data-expand="pr_${esc(it.id)}">Read the full prayer</button>`;
    else if (it.kind === "word") inner = `<a href="#word/${esc(it.id)}" class="plain"><h3>${esc(it.title)}</h3></a><span class="ref-sm">${esc(it.ref)}</span>`;
    return `<div class="item"><div class="body">${inner}${it.src ? `<p class="src">${esc(it.src)}</p>` : ""}</div><div class="item-actions">${it.kind === "verse" ? wordingBtn(it) : ""}${heart(it.id)}</div></div>`;
  }

  function renderSaved() {
    const items = saved().map(byId).filter(Boolean);
    view.innerHTML = `<header class="page-head"><h1>Saved</h1><p class="lead">Verses, declarations and prayers you want to keep close.</p></header>
      ${items.length ? `<section class="plain-list">${items.map(itemRow).join("")}</section>`
        : `<div class="empty"><p>Nothing saved yet.</p><p class="hint">Tap the heart on anything to keep it here.</p></div>`}`;
    fixClamps();
  }

  function renderWord(id) {
    const w = byId(id); if (!w) return go("saved");
    view.innerHTML = `<a class="back" href="#saved">Saved</a>` + wordCard(w, false);
  }

  function renderMore() {
    const docs = store.get("imports", []);
    view.innerHTML = `<header class="page-head"><h1>More</h1><p class="lead">Personalise the app, set a reminder and add your own documents.</p></header>

      <section class="block">
        <h2>Personalise</h2>
        <div class="form">
          <label>Your name<input type="text" id="nameIn" maxlength="30" value="${esc(settings.name)}" placeholder="Your name"></label>
          <label>Bible version<select id="bibleIn"><option value="nkjv" ${settings.bible === "nkjv" ? "selected" : ""}>New King James (NKJV)</option><option value="kjv" ${settings.bible === "kjv" ? "selected" : ""}>King James (KJV)</option></select></label>
          ${(() => { const n = Object.keys(myVerses()).length; return `<label>Your own wording<select id="mineIn">
            <option value="off" ${!settings.useMine ? "selected" : ""}>Don't use</option>
            ${["TPT", "AMP"].map(x => `<option value="${x}" ${settings.useMine && settings.prefer === x ? "selected" : ""}>Use it, ${x} first</option>`).join("")}
          </select><span class="field-note">${n ? `You've added your own wording for ${plural(n, "verse")}.` : "Tap the pencil on any verse to paste TPT, Amplified or another version."}</span></label>`; })()}
        </div>
        <div class="lbl">Appearance</div>
        <div class="seg">${[["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]].map(([k, l]) => `<button class="${settings.mode === k ? "on" : ""}" data-mode="${k}">${l}</button>`).join("")}</div>
        <div class="lbl">Theme</div>
        <div class="swatches">${Object.entries(window.THEMES).map(([k, t]) => `<button class="swatch ${settings.theme === k ? "on" : ""}" data-theme="${k}" style="--sw:${t.light.accent};--sw2:${t.dark.accent}"><span></span>${t.name}</button>`).join("")}</div>
      </section>

      <section class="block">
        <h2>Daily reminder</h2>
        <p class="hint">Your iPhone Calendar will remind you at this time every day, even without data.</p>
        <div class="setting-row"><label for="rtime">Remind me at</label><input type="time" id="rtime" value="${esc(settings.time)}"></div>
        <button class="btn block" id="icsBtn">Add daily reminder to Calendar</button>
        <details><summary>Other ways to be reminded</summary>
          <ol>
            <li><b>Shortcuts:</b> open the Shortcuts app → Automation → New → Time of Day → choose your time, Daily → action “Open URLs” → paste this app's link → set it to Run Immediately.</li>
            <li><b>Alarm:</b> in the Clock app, add a daily alarm labelled “Pray – open Daily Word”.</li>
          </ol>
        </details>
      </section>

      <section class="block">
        <h2>Add a document</h2>
        <p class="hint">Add a devotional, prayer or confession as a PDF or Word file. Its verses, declarations and prayers join your daily readings and topics.</p>
        <label class="btn block file">Choose PDF or Word file<input type="file" id="fileIn" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" multiple></label>
        <details><summary>Or paste text instead</summary>
          <textarea id="pasteIn" placeholder="Paste a prayer, confessions or a devotional here…"></textarea>
          <button class="btn ghost small" id="pasteBtn">Add this text</button>
        </details>
        <p class="hint small">Files stay on your phone. Nothing is uploaded.</p>
      </section>

      ${docs.length ? `<section class="block"><h2>My added documents</h2>
        ${docs.map(d => `<div class="doc"><div class="n"><b>${esc(d.title || d.name)}</b><small>${plural(d.verses.length, "verse")} · ${plural(d.declarations.length, "declaration")} · ${plural(d.prayers.length, "prayer")}${d.word ? " · 1 word" : ""}</small></div><button class="btn ghost small" data-deldoc="${esc(d.id)}">Remove</button></div>`).join("")}
      </section>` : ""}

      <section class="block">
        <h2>Text size</h2>
        <div class="setting-row"><button class="btn ghost small" id="fsDown" aria-label="Smaller text">A−</button><span>${Math.round(settings.fs * 100)}%</span><button class="btn ghost small" id="fsUp" aria-label="Larger text">A+</button></div>
      </section>

      <section class="block">
        <h2>Backup</h2>
        <p class="hint">Keeps your documents, testimonies, saved items and streak safe if you change phones.</p>
        <div class="btn-row"><button class="btn ghost small" id="expBtn">Save a backup</button><label class="btn ghost small file">Restore<input type="file" id="impBackup" accept=".json,application/json"></label></div>
      </section>

      <p class="fine">Scripture taken from the New King James Version®. Copyright © 1982 by Thomas Nelson. Used by permission. All rights reserved. KJV text is public domain. Wording you paste in stays on your phone. Devotionals: In One Accord, Ps L Sifuba.<br>v<span id="ver"></span></p>
    `;
    $("#ver").textContent = window.APP_VERSION || "1";
    $("#nameIn").onchange = e => { settings.name = e.target.value.trim(); saveSettings(); toast(settings.name ? "Hello, " + settings.name : "Saved"); };
    $("#mineIn").onchange = e => { const v = e.target.value; settings.useMine = v !== "off"; if (v !== "off") settings.prefer = v; saveSettings(); toast("Saved"); };
    $("#bibleIn").onchange = e => { settings.bible = e.target.value; saveSettings(); toast("Verses now in " + e.target.value.toUpperCase()); };
    view.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => { settings.mode = b.dataset.mode; saveSettings(); window.applyTheme(); renderMore(); });
    view.querySelectorAll("[data-theme]").forEach(b => b.onclick = () => { settings.theme = b.dataset.theme; saveSettings(); window.applyTheme(); renderMore(); });
    $("#rtime").onchange = e => { settings.time = e.target.value || "06:00"; saveSettings(); };
    $("#icsBtn").onclick = downloadIcs;
    $("#fileIn").onchange = e => handleFiles([...e.target.files]);
    $("#pasteBtn").onclick = () => { const t = $("#pasteIn").value.trim(); if (t.length < 20) return toast("Paste a bit more text first."); previewImport([{ name: "Pasted text " + new Date().toLocaleDateString("en-ZA"), text: t }]); };
    view.querySelectorAll("[data-deldoc]").forEach(b => b.onclick = () => {
      if (!confirm("Remove this document and everything taken from it?")) return;
      store.set("imports", store.get("imports", []).filter(d => d.id !== b.dataset.deldoc));
      buildLibrary(); todaysPicks(true); renderMore(); toast("Removed");
    });
    $("#fsDown").onclick = () => setFs(-0.1);
    $("#fsUp").onclick = () => setFs(0.1);
    $("#expBtn").onclick = exportBackup;
    $("#impBackup").onchange = e => importBackup(e.target.files[0]);
  }

  function setFs(d) { settings.fs = Math.min(1.5, Math.max(0.8, Math.round((settings.fs + d) * 10) / 10)); saveSettings(); document.documentElement.style.setProperty("--fs", settings.fs); renderMore(); }

  // ---------- import ----------
  async function handleFiles(files) {
    if (!files.length) return;
    toast("Reading " + (files.length > 1 ? files.length + " files" : files[0].name) + "…");
    const out = [];
    for (const f of files) {
      try { out.push({ name: f.name, text: await Importer.readFile(f) }); }
      catch (e) { console.error(e); toast((e && e.message) || "Couldn't read " + f.name); }
    }
    if (out.length) previewImport(out);
  }

  let pending = [];
  function previewImport(texts) {
    pending = texts.map(({ name, text }) => {
      const r = Importer.parse(text, name);
      return Object.assign(r, { id: "i" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, added: todayKey() });
    });
    const total = pending.reduce((a, r) => a + r.verses.length + r.declarations.length + r.prayers.length + (r.word ? 1 : 0), 0);
    openSheet(`<h3>Found in your ${pending.length > 1 ? "documents" : "document"}</h3>
      ${pending.map(r => `<div style="margin:10px 0 14px"><b>${esc(r.title)}</b>
        <div class="stat"><span>${plural(r.verses.length, "verse")}</span><span>${plural(r.declarations.length, "declaration")}</span><span>${plural(r.prayers.length, "prayer")}</span>${r.word ? "<span>1 word</span>" : ""}</div>
        <div class="note">Topics: ${(r.docTopics.length ? r.docTopics : ["faith"]).map(t => esc(topicName(t))).join(", ")}</div>
        ${r.declarations[0] ? `<p class="note" style="margin-top:6px">e.g. “${esc(r.declarations[0][0].slice(0, 140))}”</p>` : r.verses[0] ? `<p class="note" style="margin-top:6px">e.g. “${esc(r.verses[0][1].slice(0, 140))}”</p>` : ""}
      </div>`).join("")}
      ${total ? `<button class="btn block" id="confirmImp">Add to my app</button>` : `<p>Nothing usable was found. Try a different file, or paste the text instead.</p>`}
      <button class="btn ghost block" data-close style="margin-top:8px">Cancel</button>`);
    const c = $("#confirmImp");
    if (c) c.onclick = () => {
      const docs = store.get("imports", []);
      pending.forEach(r => docs.push({ id: r.id, name: r.name, title: r.title, added: r.added, verses: r.verses, declarations: r.declarations, prayers: r.prayers, word: r.word }));
      if (!store.set("imports", docs)) return;
      buildLibrary(); todaysPicks(true); closeSheet();
      toast("Added! Today has been refreshed with your new content.");
      go("today");
    };
  }

  // ---------- reminder (.ics) ----------
  function downloadIcs() {
    const [hh, mm] = (settings.time || "06:00").split(":");
    const d = new Date(); d.setDate(d.getDate() + (new Date().getHours() * 60 + new Date().getMinutes() >= (+hh) * 60 + (+mm) ? 1 : 0));
    const ds = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
    const now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const url = location.href.split("#")[0];
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Daily Word//Prayer Reminder//EN", "CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",
      "UID:daily-word-prayer-" + ds + "@dailyword",
      "DTSTAMP:" + now,
      "DTSTART:" + ds + "T" + hh + mm + "00",
      "DURATION:PT15M",
      "RRULE:FREQ=DAILY",
      "SUMMARY:Time to pray – Daily Word",
      "DESCRIPTION:Open Daily Word for today's verse\\, declarations and prayer.\\n" + url,
      "URL:" + url,
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Time to pray", "TRIGGER:PT0M", "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "daily-prayer-reminder.ics";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast("Tap “Add All” in the Calendar screen that opens.");
  }

  // ---------- backup ----------
  function exportBackup() {
    const data = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith("dw.")) data[k] = localStorage.getItem(k); }
    const blob = new Blob([JSON.stringify({ app: "daily-word", date: todayKey(), data })], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "daily-word-backup-" + todayKey() + ".json";
    document.body.appendChild(a); a.click(); a.remove();
  }
  async function importBackup(f) {
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (j.app !== "daily-word") throw new Error();
      Object.entries(j.data).forEach(([k, v]) => k.startsWith("dw.") && localStorage.setItem(k, v));
      toast("Backup restored"); setTimeout(() => location.reload(), 600);
    } catch { toast("That isn't a Daily Word backup file."); }
  }

  // ---------- routing & events ----------
  function go(h) { location.hash = h; }
  function route() {
    if (window.speechSynthesis) window.speechSynthesis.cancel(); speaking = null;
    if (!$("#sheet").hidden) closeSheet();
    const h = location.hash.slice(1) || "today";
    const [page, arg] = h.split("/");
    document.querySelectorAll(".tabs a").forEach(a => a.classList.toggle("on", a.dataset.tab === (page === "topic" ? "topics" : page === "word" ? "saved" : page)));
    if (page === "topics") renderTopics();
    else if (page === "topic") renderTopic(arg);
    else if (page === "saved") renderSaved();
    else if (page === "testimonies") renderTestimonies();
    else if (page === "word") renderWord(arg);
    else if (page === "more") renderMore();
    else renderToday();
    window.scrollTo(0, 0);
  }

  document.addEventListener("click", e => {
    const th = e.target.closest("[data-thank]"); if (th) { thank(th.dataset.thank); return; }
    if (e.target.closest("[data-new-t]")) { editTestimony(null); return; }
    const wd = e.target.closest("[data-wording]"); if (wd) { editWording(wd.dataset.wording); return; }
    const et = e.target.closest("[data-edit-t]"); if (et) { editTestimony(et.dataset.editT); return; }
    const s = e.target.closest("[data-save]"); if (s) { toggleSave(s.dataset.save, s); return; }
    const sh = e.target.closest("[data-share]"); if (sh) { share(sh.dataset.share); return; }
    const ex = e.target.closest("[data-expand]");
    if (ex) { const el = document.getElementById(ex.dataset.expand); if (el) el.classList.remove("clamp"); ex.remove(); return; }
    const f = e.target.closest("[data-focus]");
    if (f) { store.set("focus", { date: todayKey(), topic: f.dataset.focus }); todaysPicks(true); closeSheet(); toast("Today's focus: " + topicName(f.dataset.focus)); go("today"); route(); return; }
  });
  window.addEventListener("hashchange", route);

  // refresh when the app is reopened on a new day
  let lastDay = todayKey();
  document.addEventListener("visibilitychange", () => { if (!document.hidden && todayKey() !== lastDay) { lastDay = todayKey(); route(); } });

  buildLibrary();
  route();

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
