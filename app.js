window.APP_VERSION = "1.1.0";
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
  const settings = Object.assign({ fs: 1, time: "06:00", name: "Nondu", bible: "nkjv", theme: "plum", mode: "auto" }, store.get("settings", {}));
  const saveSettings = () => store.set("settings", settings);
  // Bible version: built-in verses can show NKJV or KJV; imported verses keep their own wording.
  const vText = v => (!v.src && settings.bible === "nkjv" && window.NKJV && window.NKJV[v.ref]) ? window.NKJV[v.ref] : v.text;
  const vLabel = v => v.src ? "" : (settings.bible === "nkjv" ? " · NKJV" : " · KJV");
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

  const saved = () => store.get("saved", []);
  const isSaved = id => saved().includes(id);
  function toggleSave(id, btn) {
    let s = saved();
    if (s.includes(id)) s = s.filter(x => x !== id); else s.unshift(id);
    store.set("saved", s);
    if (btn) { btn.classList.toggle("on", s.includes(id)); btn.textContent = s.includes(id) ? "♥" : "♡"; }
    toast(s.includes(id) ? "Saved" : "Removed from saved");
  }
  const heart = id => `<button class="icon-btn ${isSaved(id) ? "on" : ""}" data-save="${esc(id)}" aria-label="Save">${isSaved(id) ? "♥" : "♡"}</button>`;
  const shareBtn = id => `<button class="icon-btn" data-share="${esc(id)}" aria-label="Share">⤴</button>`;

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
    if (speaking) { ss.cancel(); speaking.textContent = "🔊"; const same = speaking === btn; speaking = null; if (same) return; }
    const u = new SpeechSynthesisUtterance(text);
    const voices = ss.getVoices();
    u.voice = voices.find(v => /en-ZA/i.test(v.lang)) || voices.find(v => /en-GB/i.test(v.lang)) || voices.find(v => /^en/i.test(v.lang)) || null;
    u.rate = 0.92;
    u.onend = () => { if (speaking) speaking.textContent = "🔊"; speaking = null; };
    speaking = btn; btn.textContent = "■";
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

  function renderToday() {
    const t = todaysPicks();
    const focus = t.focus;
    const v = byId(t.v), p = byId(t.p), w = byId(t.w);
    const decls = t.d.map(byId).filter(Boolean);
    const done = !!prayed()[todayKey()];
    const dateStr = new Date().toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" });
    view.innerHTML = `
      <p class="sub" style="margin:0">${esc(dateStr)}</p>
      <h1>${greeting()}${settings.name ? ", " + esc(settings.name) : ""}</h1>
      <p class="sub">Take a moment with your Father today.</p>

      <div class="hero">
        <button class="pray-btn ${done ? "done" : ""}" id="prayBtn">${done ? "✓ I prayed today" : "🙏🏾 Mark today as prayed"}</button>
        <div class="streak"><b>${streak()}</b><span>day streak</span></div>
      </div>

      ${testimonyHighlight()}

      <div class="focus row">
        <span class="note">Today's focus</span>
        <button class="chip on" id="focusBtn">${topicIcon(focus)} ${esc(topicName(focus))} ▾</button>
      </div>

      ${v ? `<section class="card verse-card">
        <div class="card-head"><h2>Verse for today</h2>${shareBtn(v.id)}${heart(v.id)}</div>
        <p class="verse">“${esc(vText(v))}”</p>
        <div class="ref">${esc(v.ref)}${vLabel(v)}</div>
      </section>` : ""}

      <section class="card">
        <div class="card-head"><h2>Declare it today</h2><button class="icon-btn" id="speakDecl" aria-label="Read aloud">🔊</button></div>
        <p class="note" style="margin:-4px 0 6px">Say these out loud.</p>
        <ol class="decl">${decls.map(d => `<li>${esc(d.text)}${d.ref ? `<span class="ref">${esc(d.ref)}</span>` : ""}</li>`).join("")}</ol>
      </section>

      ${p ? `<section class="card">
        <div class="card-head"><h2>Prayer for today</h2>${shareBtn(p.id)}${heart(p.id)}</div>
        <h3>${esc(p.title)}</h3>
        <div class="prayer clamp" id="prayerText">${esc(p.text)}</div>
        <button class="more-link" data-expand="prayerText">Read the full prayer</button>
        ${p.src ? `<div class="src">${esc(p.src)}</div>` : ""}
      </section>` : ""}

      ${w ? wordCard(w, true) : ""}

      <p class="note" style="text-align:center;margin-top:18px">New verse, declarations and prayer every day · works offline</p>
    `;
    $("#prayBtn").onclick = () => {
      const pr = prayed(); const k = todayKey();
      if (pr[k]) delete pr[k]; else pr[k] = true;
      store.set("prayed", pr);
      if (pr[k]) toast("Amen! See you tomorrow 🙏🏾");
      renderToday();
    };
    $("#focusBtn").onclick = () => {
      openSheet(`<h3>Choose today's focus</h3><p class="note">Your verse, declarations and prayer will come from this topic.</p>
        <div class="chips">${TOPICS.map(x => `<button class="chip ${x.id === focus ? "on" : ""}" data-focus="${x.id}">${x.icon} ${esc(x.name)}</button>`).join("")}</div>`);
    };
    const sd = $("#speakDecl");
    sd.onclick = () => speak(decls.map(d => d.text).join(". "), sd);
    fixClamps();
  }

  function wordCard(w, collapsed) {
    const id = "word_" + w.id;
    return `<section class="card">
      <div class="card-head"><h2>Word for today</h2>${shareBtn(w.id)}${heart(w.id)}</div>
      <h3>${esc(w.title)}</h3>
      ${w.verse ? `<div class="quote">“${esc(w.verse)}”<div class="ref" style="font-style:normal;margin-top:4px">${esc(w.ref)}</div></div>` : ""}
      <div class="${collapsed ? "clamp" : ""}" id="${id}">
        ${(w.body || []).map(b => `<p>${esc(b)}</p>`).join("")}
        ${w.steps && w.steps.length ? `<h2 style="margin-top:12px">Live it out</h2><ul class="steps">${w.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}
        ${w.prayer && !collapsed ? `<h2 style="margin-top:12px">Prayer</h2><p class="prayer">${esc(w.prayer)}</p>` : ""}
      </div>
      ${collapsed ? `<button class="more-link" data-expand="${id}">Read more</button>` : ""}
      ${w.src ? `<div class="src">${esc(w.src)}</div>` : ""}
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
  const TTYPES = { testimony: "✨ Testimony", miracle: "🌟 Miracle", answered: "🙏🏾 Answered prayer", thanks: "💛 Thanksgiving" };
  const testimonies = () => store.get("testimonies", []).sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.created - a.created);
  const fmtDate = k => { if (!k) return ""; const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric" }); };
  const thankBtn = t => `<button class="btn ghost small" data-thank="${esc(t.id)}">🙌🏾 Thank You, Lord${t.thanks ? " · " + t.thanks : ""}</button>`;

  function testimonyHighlight() {
    const ts = testimonies();
    if (!ts.length) return `<a class="testi-empty" href="#testimonies">✍🏾 What has God done for you? <b>Write a testimony</b></a>`;
    const today = todayKey(), md = today.slice(5), yr = today.slice(0, 4);
    let t = ts.find(x => x.date && x.date.slice(5) === md && x.date.slice(0, 4) !== yr);
    let label = t ? "On this day in " + t.date.slice(0, 4) : "Remember what God did";
    if (!t) { const r = rng(today + "|testimony"); t = ts[Math.floor(r() * ts.length)]; }
    return `<section class="card testi-card">
      <div class="card-head"><h2>${esc(label)}</h2><a class="note" href="#testimonies" style="text-decoration:none">All ›</a></div>
      <h3>${esc(t.title || TTYPES[t.type] || "Testimony")}</h3>
      <div class="prayer clamp" id="tod_t">${esc(t.text)}</div>
      <button class="more-link" data-expand="tod_t">Read more</button>
      <div class="row" style="margin-top:10px"><span class="src" style="margin:0">${esc(fmtDate(t.date))}</span><span class="spacer"></span>${thankBtn(t)}</div>
    </section>`;
  }

  function renderTestimonies() {
    const ts = testimonies();
    const thanks = ts.reduce((a, t) => a + (t.thanks || 0), 0);
    view.innerHTML = `<h1>Testimonies</h1><p class="sub">Write down what God has done, and thank Him for it.</p>
      <button class="btn block" data-new-t style="margin-bottom:14px">＋ Write a testimony</button>
      ${ts.length ? `<p class="note" style="margin:0 0 10px">${plural(ts.length, "testimony").replace("testimonys", "testimonies")}${thanks ? " · thanked God " + plural(thanks, "time") : ""}</p>` : ""}
      ${ts.length ? ts.map(t => `<section class="card testi-card">
          <div class="card-head"><h2>${esc(TTYPES[t.type] || TTYPES.testimony)}</h2><button class="icon-btn" data-edit-t="${esc(t.id)}" aria-label="Edit">✎</button></div>
          ${t.title ? `<h3>${esc(t.title)}</h3>` : ""}
          <div class="prayer clamp" id="t_${esc(t.id)}">${esc(t.text)}</div>
          <button class="more-link" data-expand="t_${esc(t.id)}">Read more</button>
          <div class="row" style="margin-top:10px"><span class="src" style="margin:0">${esc(fmtDate(t.date))}</span><span class="spacer"></span>${thankBtn(t)}</div>
        </section>`).join("")
        : `<div class="empty">No testimonies yet.<br>Start with something small. Every answered prayer counts.</div>`}`;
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
      closeSheet(); toast(t ? "Saved" : "Testimony saved. Glory to God! 🙌🏾"); route();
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
    toast("Thank You, Lord! 🙌🏾");
    const y = window.scrollY; route(); window.scrollTo(0, y);
  }

  function renderTopics() {
    view.innerHTML = `<h1>Topics</h1><p class="sub">Choose what you're believing God for.</p>
      <div class="grid">${TOPICS.map(t => {
        const n = ALL.filter(x => (x.topics || []).includes(t.id) && x.kind !== "word").length;
        return `<a class="tile" href="#topic/${t.id}"><span class="em">${t.icon}</span><b>${esc(t.name)}</b><small>${n} items</small></a>`;
      }).join("")}</div>`;
  }

  let topicTab = "decl";
  function renderTopic(id) {
    const t = TOPICS.find(x => x.id === id); if (!t) return go("topics");
    const tabs = [["decl", "Declarations"], ["verse", "Verses"], ["prayer", "Prayers"], ["word", "Word"]];
    const list = ofKind(topicTab, id);
    view.innerHTML = `<a class="back" href="#topics">‹ Topics</a>
      <h1>${t.icon} ${esc(t.name)}</h1>
      <div class="row" style="margin:6px 0 14px"><button class="chip" data-focus="${id}">Make this today's focus</button></div>
      <div class="seg">${tabs.map(([k, l]) => `<button class="${k === topicTab ? "on" : ""}" data-ttab="${k}">${l}</button>`).join("")}</div>
      ${topicTab === "word"
        ? (list.length ? list.map(w => wordCard(w, false)).join("") : `<div class="empty">No devotionals for this topic yet.</div>`)
        : `<section class="card">${list.length ? list.map(itemRow).join("") : `<div class="empty">Nothing here yet — add a document from “Add & Remind”.</div>`}</section>`}`;
    view.querySelectorAll("[data-ttab]").forEach(b => b.onclick = () => { topicTab = b.dataset.ttab; renderTopic(id); });
  }

  function itemRow(it) {
    let inner = "";
    if (it.kind === "verse") inner = `<div class="t">“${esc(vText(it))}”</div><div class="ref">${esc(it.ref)}${vLabel(it)}</div>`;
    else if (it.kind === "decl") inner = `<div class="t">${esc(it.text)}</div>${it.ref ? `<div class="ref">${esc(it.ref)}</div>` : ""}`;
    else if (it.kind === "prayer") inner = `<h3 style="font-size:calc(18px * var(--fs))">${esc(it.title)}</h3><div class="prayer clamp" id="pr_${esc(it.id)}">${esc(it.text)}</div><button class="more-link" data-expand="pr_${esc(it.id)}">Read the full prayer</button>`;
    else if (it.kind === "word") inner = `<h3 style="font-size:calc(18px * var(--fs))">${esc(it.title)}</h3><div class="ref">${esc(it.ref)}</div>`;
    return `<div class="item"><div class="body">${inner}${it.src ? `<div class="src">${esc(it.src)}</div>` : ""}</div><div>${heart(it.id)}</div></div>`;
  }

  function renderSaved() {
    const items = saved().map(byId).filter(Boolean);
    view.innerHTML = `<h1>Saved</h1><p class="sub">Tap ♡ on anything to keep it here.</p>
      ${items.length ? `<section class="card">${items.map(it => it.kind === "word" ? `<div class="item"><div class="body"><a href="#word/${esc(it.id)}"><h3 style="font-size:calc(18px * var(--fs))">${esc(it.title)}</h3></a><div class="ref">${esc(it.ref)}</div></div><div>${heart(it.id)}</div></div>` : itemRow(it)).join("")}</section>`
        : `<div class="empty">Nothing saved yet.</div>`}`;
    fixClamps();
  }

  function renderWord(id) {
    const w = byId(id); if (!w) return go("saved");
    view.innerHTML = `<a class="back" href="#saved">‹ Saved</a>` + wordCard(w, false);
  }

  function isStandalone() { return window.navigator.standalone || matchMedia("(display-mode: standalone)").matches; }

  function renderMore() {
    const docs = store.get("imports", []);
    view.innerHTML = `<h1>More</h1><p class="sub">Make it yours, set reminders and add documents.</p>

      <section class="card">
        <h2>🎨 Make it yours</h2>
        <div class="form">
          <label>Your name<input type="text" id="nameIn" maxlength="30" value="${esc(settings.name)}" placeholder="Your name"></label>
          <label>Bible version<select id="bibleIn"><option value="nkjv" ${settings.bible === "nkjv" ? "selected" : ""}>New King James (NKJV)</option><option value="kjv" ${settings.bible === "kjv" ? "selected" : ""}>King James (KJV)</option></select></label>
        </div>
        <div class="lbl">Appearance</div>
        <div class="seg">${[["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]].map(([k, l]) => `<button class="${settings.mode === k ? "on" : ""}" data-mode="${k}">${l}</button>`).join("")}</div>
        <div class="lbl">Theme</div>
        <div class="swatches">${Object.entries(window.THEMES).map(([k, t]) => `<button class="swatch ${settings.theme === k ? "on" : ""}" data-theme="${k}" style="--sw:${t.light.accent};--sw2:${t.dark.accent}"><span></span>${t.name}</button>`).join("")}</div>
      </section>

      <section class="card">
        <h2>⏰ Daily prayer reminder</h2>
        <p>Pick a time. Your iPhone Calendar will remind you every day — even with no data.</p>
        <div class="row" style="margin:10px 0 12px"><label for="rtime">Remind me at</label><input type="time" id="rtime" value="${esc(settings.time)}"></div>
        <button class="btn block" id="icsBtn">Add daily reminder to Calendar</button>
        <details><summary>Other ways to be reminded</summary>
          <ol>
            <li><b>Shortcuts:</b> open the Shortcuts app → Automation → New → Time of Day → choose your time, Daily → action “Open URLs” → paste this app's link → set it to Run Immediately.</li>
            <li><b>Alarm:</b> in the Clock app, add a daily alarm labelled “Pray 🙏🏾 – open Daily Word”.</li>
          </ol>
        </details>
      </section>

      <section class="card">
        <h2>📄 Add a document</h2>
        <p>Add a PDF or Word (.docx) file — a devotional, prayer or confessions. The app picks out the verses, declarations and prayers and adds them to your daily rotation and topics.</p>
        <label class="btn block file">Choose PDF or Word file<input type="file" id="fileIn" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" multiple></label>
        <details><summary>Or paste text instead</summary>
          <textarea id="pasteIn" placeholder="Paste a prayer, confessions or a devotional here…"></textarea>
          <button class="btn ghost small" id="pasteBtn" style="margin-top:8px">Add this text</button>
        </details>
        <p class="note" style="margin-top:8px">Files stay on your phone. Nothing is uploaded.</p>
      </section>

      ${docs.length ? `<section class="card"><h2>My added documents</h2>
        ${docs.map(d => `<div class="doc"><div class="n"><b>${esc(d.title || d.name)}</b><small>${plural(d.verses.length, "verse")} · ${plural(d.declarations.length, "declaration")} · ${plural(d.prayers.length, "prayer")}${d.word ? " · 1 word" : ""}</small></div><button class="btn ghost small" data-deldoc="${esc(d.id)}">Remove</button></div>`).join("")}
      </section>` : ""}

      <section class="card">
        <h2>Text size</h2>
        <div class="row"><button class="btn ghost small" id="fsDown">A−</button><span class="spacer" style="text-align:center">${Math.round(settings.fs * 100)}%</span><button class="btn ghost small" id="fsUp">A+</button></div>
      </section>

      ${!isStandalone() ? `<section class="card">
        <h2>📲 Put it on your Home Screen</h2>
        <ol style="padding-left:20px;margin:6px 0 0">
          <li>Open this page in <b>Safari</b>.</li>
          <li>Tap the <b>Share</b> button (square with arrow).</li>
          <li>Choose <b>Add to Home Screen</b> → Add.</li>
          <li>Open it once while online. After that it works with no data.</li>
        </ol>
      </section>` : ""}

      <section class="card">
        <h2>Backup</h2>
        <p class="note">Keeps your added documents, saved items and streak safe if you change phones.</p>
        <div class="row"><button class="btn ghost small" id="expBtn">Save a backup</button><label class="btn ghost small file">Restore<input type="file" id="impBackup" accept=".json,application/json"></label></div>
      </section>

      <p class="note" style="text-align:center">Scripture taken from the New King James Version®. Copyright © 1982 by Thomas Nelson. Used by permission. All rights reserved. KJV text is public domain. Devotionals: In One Accord, Ps L Sifuba.<br>v<span id="ver"></span></p>
    `;
    $("#ver").textContent = window.APP_VERSION || "1";
    $("#nameIn").onchange = e => { settings.name = e.target.value.trim(); saveSettings(); toast(settings.name ? "Hello, " + settings.name + " 💛" : "Saved"); };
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
        <div class="note">Topics: ${(r.docTopics.length ? r.docTopics : ["faith"]).map(t => topicIcon(t) + " " + esc(topicName(t))).join(", ")}</div>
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
      "SUMMARY:🙏🏾 Time to pray – Daily Word",
      "DESCRIPTION:Open Daily Word for today's verse\\, declarations and prayer.\\n" + url,
      "URL:" + url,
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Time to pray 🙏🏾", "TRIGGER:PT0M", "END:VALARM",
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
