/* =========================================================================
   NEELARYAN — interactions
   Vanilla JS, no build step. Content comes from js/data.js, merged with the
   admin's edits and the live menu by js/live.js. Every scroll loop runs only
   while its section is on screen.
   ========================================================================= */
function siteMain() {
  "use strict";
  const D = window.DATA;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const ease = (t) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const rupee = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
  const pad = (n) => String(n).padStart(2, "0");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isMobile = () => window.innerWidth <= 820;
  const store = {
    get(k, d) { try { const v = localStorage.getItem("neelaryan:" + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("neelaryan:" + k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } }
  };

  /* ---------- real dish photos (cut-out, top-down) ------------------------ */
  function photoFor(name, cat) {
    const n = name.toLowerCase();
    switch (cat) {
      case "brews": return /cappuccino|mocha/.test(n) ? "cappuccino" : /latte|coffee|espresso|java/.test(n) ? "latte" : "tea";
      case "soda": return "strawsoda";
      case "iced": return "oreoshake";
      case "chaat": return /vegetable/.test(n) ? "salad" : /salad/.test(n) ? "chanasalad" : "chana";
      case "phata": return "chana";
      case "eggs": return /omelette/.test(n) ? "omelette" : "eggs";
      case "sandwich": case "wraps": return "sandwich";
      case "rice": return "ricebowl";
      case "oats": return /banana/.test(n) ? "oatsberry" : /apple|light/.test(n) ? "fruitbowl" : /pomegranate|dry fruit/.test(n) ? "oatsbowl" : "oatsacai";
      case "shakes": return /choc|oreo|kitkat|coffee|dates|peanut|butterscotch/.test(n) ? "oreoshake" : "pinkshake";
      case "desserts": return "icecream";
    }
    return "cappuccino";
  }
  // A built-in cut-out (assets/dish/<key>.webp) or a photo uploaded in the app (shown round).
  const dishImg = (key, cls = "") => /^[a-z0-9-]+$/.test(key)
    ? `<img class="dimg ${cls}" src="assets/dish/${key}.webp" alt="" draggable="false" decoding="async">`
    : `<img class="dimg dimg--photo ${cls}" src="${key}" alt="" draggable="false" decoding="async">`;

  /* ---------- menu index ------------------------------------------------- */
  const ITEMS = new Map();
  // Items are [name, price] in data.js; the live menu adds { veg, desc, photo }.
  D.menu.forEach(cat => cat.items.forEach(([name, price, x = {}]) => {
    ITEMS.set(name, { name, price, cat: cat.id, catTitle: cat.title, blurb: cat.blurb, photo: x.photo || photoFor(name, cat.id),
      nv: typeof x.veg === "boolean" ? !x.veg : /egg|chicken|omelette/i.test(name), desc: x.desc || "" });
  }));
  // Hero dishes and combos only show items that are on the menu.
  D.signature = D.signature.filter(s => ITEMS.has(s.item));
  if (!D.signature.length) D.signature = [...ITEMS.values()].slice(0, 6).map((it, i) => ({ item: it.name, photo: it.photo, name: it.name, line2: "", cat: it.catTitle, desc: it.desc || it.blurb, props: ["cinnamon", "choc", "almond", "cinnamon", "almond", "choc"], inside: [] }));
  D.combos = D.combos.map(c => ({ ...c, items: c.items.filter(n => ITEMS.has(n)) })).filter(c => c.items.length);
  const DESC = {
    "Classic Tea": "Strong, milky and just sweet enough.", "Ginger Tea": "Fresh ginger crushed into the brew.", "Elaichi Tea": "Green cardamom, simmered slow.",
    "Mint Tea": "Milk tea with torn garden mint.", "Black Tea": "No milk, a slice of lemon.", "Green Tea": "Light, grassy, caffeine-gentle.",
    "Ragi Java": "Malted finger millet, warm and nourishing.", "Classic Hot Coffee": "Frothy filter-style coffee.", "Espresso - Double Shot": "Two shots, thick crema.",
    "Cappuccino": "Espresso under velvet foam.", "Café Latte": "Long, silky, rosetta on top.", "Café Mocha": "Espresso, cocoa and steamed milk.",
    "Blue Lagoon Mocktail": "Blue curaçao, lime and soda.", "Sprite Mint Mojito": "Lime, mint and Sprite over ice.", "Masala Soda": "Chatpata masala fizz.",
    "Classic Cold Coffee": "Blended thick and frothy.", "Iced Latte": "Espresso poured over cold milk.", "Iced Mocha": "Chocolate, espresso, ice.",
    "Oreo Milkshake": "Cookies & cream, blended thick.", "KitKat Shake": "Wafer crunch in every sip.", "Kesar Badam Shake": "Saffron, almonds, chilled milk.",
    "Banana Whey Protein Shake": "Banana and a scoop of whey.", "Paneer Sandwich": "Spiced paneer, mint chutney.", "Chicken Sandwich": "Pulled chicken, crunchy veg.",
    "Chicken Shawarma-Style Wrap": "Garlic sauce, pickled onions.", "Whey Protein Oats": "High-protein, fruit-topped.", "Banana Peanut Butter Oats": "Banana coins, PB ribbon.",
    "Chocolate Overload": "Fudge, brownie bits, nuts.", "Royal Dry Fruit": "Kaju, badam, pista, kishmish.", "Masala Omelette": "Onion, chilli, coriander."
  };
  const descFor = (it) => it.desc || DESC[it.name] || it.blurb.split("·")[0].trim();

  /* =======================================================================
     ORDER STATE (shared by hero +, build table, combos, booking)
     ======================================================================= */
  // A saved table may name dishes that have since left the menu.
  const order = new Map(store.get("order", []).filter(([n, q]) => ITEMS.has(n) && q > 0));
  const orderListeners = [];
  function addToOrder(name, qty = 1, silent) {
    if (!ITEMS.has(name)) return;
    order.set(name, (order.get(name) || 0) + qty);
    commit(name, "add"); buzz(10);
    if (!silent) toast(`<b>${name}</b> is on your table`);
  }
  function removeFromOrder(name) {
    if (!order.has(name)) return;
    const q = order.get(name) - 1;
    if (q <= 0) order.delete(name); else order.set(name, q);
    commit(name, "remove"); buzz(6);
  }
  function clearOrder() { const names = [...order.keys()]; order.clear(); names.forEach(n => commit(n, "remove")); }
  function commit(name, kind) { store.set("order", [...order]); orderListeners.forEach(fn => fn(name, kind)); }
  const orderTotal = () => [...order].reduce((s, [n, q]) => s + ITEMS.get(n).price * q, 0);
  const orderCount = () => [...order.values()].reduce((s, q) => s + q, 0);

  // light haptics where the browser supports them (Android Chrome); silent elsewhere and with Reduce Motion
  const buzz = (p = 8) => { if (reduced || !navigator.vibrate) return; try { navigator.vibrate(p); } catch (e) { /* not allowed */ } };

  let toastTimer;
  function toast(html) {
    const t = $("#toast"); t.innerHTML = html; t.classList.add("on");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 2200);
  }

  /* =======================================================================
     HOURS
     ======================================================================= */
  const toMin = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
  const fmtTime = (m) => { const h = Math.floor(m / 60) % 24, mm = m % 60; const ap = h >= 12 ? "PM" : "AM"; return `${((h + 11) % 12) + 1}:${pad(mm)} ${ap}`; };
  function openState(now = new Date()) {
    const h = D.brand.hours[now.getDay()]; const m = now.getHours() * 60 + now.getMinutes();
    if (h && m >= toMin(h[0]) && m < toMin(h[1])) return { open: true, text: `Open now · until ${fmtTime(toMin(h[1]))}` };
    for (let i = 0; i < 8; i++) {
      const d = new Date(now); d.setDate(d.getDate() + i); const hh = D.brand.hours[d.getDay()];
      if (hh && (i > 0 || m < toMin(hh[0]))) return { open: false, text: `Opens ${i === 0 ? "today" : i === 1 ? "tomorrow" : d.toLocaleDateString("en-IN", { weekday: "short" })} · ${fmtTime(toMin(hh[0]))}` };
    }
    return { open: false, text: "Closed" };
  }

  /* =======================================================================
     HERO · ROTATING TABLE
     ======================================================================= */
  const hero = (() => {
    const sig = D.signature, N = sig.length, STEP = 360 / N;
    const stage = $("#tableStage"), table = $("#heroTable"), wrap = $("#tableDishes"), propsEl = $("#props");
    const title = $("#heroTitle"), desc = $("#heroDesc"), price = $("#heroPrice"), cat = $("#heroCat"), idxEl = $("#heroIdx"), inside = $("#heroInside");
    const dashes = $("#heroDashes"), viewBtn = $("#viewDish");
    $("#heroTotal").textContent = pad(N);
    let L = { D: 1400, cx: 0, cy: 0, A: 208, r: 400 };
    let theta = 0, current = 0, open = false, lastTouch = 0, inView = true, ready = false, shownPrice = 0;

    const els = sig.map((s, i) => {
      const el = document.createElement("button");
      el.className = "tdish"; el.type = "button"; el.setAttribute("aria-label", `${s.name} ${s.line2}`.trim());
      const it = ITEMS.get(s.item);
      el.innerHTML = `<div class="tdish__inner"><div class="tdish__glow"></div><div class="tdish__pop" style="transition-delay:${i * 0.09}s">${dishImg(s.photo)}</div></div>`;
      wrap.appendChild(el); return el;
    });
    sig.forEach((s, i) => { const b = document.createElement("button"); b.setAttribute("aria-label", `Show ${s.name}`); b.onclick = () => { touch(); goTo(i); }; dashes.appendChild(b); });

    function layout() {
      const W = stage.clientWidth, H = stage.clientHeight;
      if (W <= 820) { const Dm = Math.min(W * 1.75, H * .95); L = { D: Dm, cx: W * .64, cy: H * .94, A: 238 }; }
      else { let Dd = Math.max(Math.min(W * 1.02, H * 1.75), H * 1.25); L = { D: Dd, cx: W - Dd * .13, cy: H * .78, A: 208 }; }
      L.r = L.D * .315;
      table.style.setProperty("--D", L.D + "px");
      if (ready) table.style.transform = `translate(${L.cx}px, ${L.cy}px)`;
      place(); placeProps();
    }
    function place() {
      wrap.style.transform = `rotate(${theta}deg)`;
      els.forEach((el, i) => { const a = i * STEP; el.style.transform = `rotate(${a}deg) translateX(${L.r}px) rotate(${-a - theta}deg)`; });
    }
    function wordsHTML(t) { return t.split(" ").filter(Boolean).map(w => `<span class="w">${w}</span>`).join(" "); }
    function setText(i, instant) {
      const s = sig[i], it = ITEMS.get(s.item);
      const apply = () => {
        title.querySelector(".l1").innerHTML = wordsHTML(s.name);
        title.querySelector(".l2").innerHTML = wordsHTML(s.line2 || "");
        desc.textContent = s.desc; cat.textContent = s.cat; idxEl.textContent = pad(i + 1);
        inside.innerHTML = s.inside.map((x, k) => `<span style="transition-delay:${k * .06}s">${x}</span>`).join("");
      };
      if (instant) { apply(); price.textContent = rupee(it.price); shownPrice = it.price; }
      else {
        title.classList.add("out"); desc.classList.add("fade");
        setTimeout(() => {
          apply(); title.classList.remove("out"); title.classList.add("pre"); void title.offsetWidth; title.classList.remove("pre"); desc.classList.remove("fade");
        }, 380);
        countTo(it.price);
      }
      $$("button", dashes).forEach((b, k) => b.classList.toggle("is-on", k === i));
      els.forEach((el, k) => el.classList.toggle("is-active", k === i));
    }
    function countTo(v) {
      const from = shownPrice, t0 = performance.now();
      const step = (t) => { const k = clamp((t - t0) / 600, 0, 1); price.textContent = rupee(from + (v - from) * easeOut(k)); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step); shownPrice = v;
    }
    function goTo(i, instant) {
      if (open) toggleView(false);
      current = ((i % N) + N) % N;
      let t = L.A - current * STEP; t += 360 * Math.round((theta - t) / 360); theta = t;
      place(); setText(current, instant);
    }

    /* view the dish: ingredients burst out around the plate */
    function placeProps() {
      const a = (L.A) * Math.PI / 180;
      propsEl.style.transform = `translate(${L.cx + Math.cos(a) * L.r}px, ${L.cy + Math.sin(a) * L.r}px)`;
      const size = clamp(L.D * .055, 40, 84);
      $$(".prop", propsEl).forEach((p, k) => {
        p.style.width = p.style.height = size + "px"; p.style.margin = `${-size / 2}px 0 0 ${-size / 2}px`;
        if (open) { const d = p._d; p.style.transform = `translate(${Math.cos(d.a) * d.r * L.D}px, ${Math.sin(d.a) * d.r * L.D}px) rotate(${d.rot}deg) scale(1)`; }
      });
    }
    function toggleView(force) {
      open = typeof force === "boolean" ? force : !open;
      els[current].classList.toggle("is-open", open);
      viewBtn.firstChild.textContent = open ? "Close the dish " : "View the dish ";
      inside.classList.toggle("is-on", open);
      if (open) {
        const keys = sig[current].props; propsEl.innerHTML = "";
        const base = isMobile() ? -100 : -150;
        keys.forEach((k, j) => {
          const p = document.createElement("div"); p.className = "prop"; p.innerHTML = `<img src="assets/prop/${k}.webp" alt="" draggable="false">`;
          p._d = { a: (base + j * (isMobile() ? 42 : 58) + (Math.random() * 16 - 8)) * Math.PI / 180, r: .15 + (j % 2) * .035 + Math.random() * .015, rot: Math.random() * 120 - 60 };
          p.style.transitionDelay = (j * .05) + "s"; propsEl.appendChild(p);
        });
        placeProps();
        requestAnimationFrame(() => requestAnimationFrame(() => $$(".prop", propsEl).forEach(p => { p.style.opacity = 1; const d = p._d; p.style.transform = `translate(${Math.cos(d.a) * d.r * L.D}px, ${Math.sin(d.a) * d.r * L.D}px) rotate(${d.rot}deg) scale(1)`; })));
      } else {
        $$(".prop", propsEl).forEach((p, j) => { p.style.transitionDelay = (j * .03) + "s"; p.style.opacity = 0; p.style.transform = "translate(0,0) scale(.2)"; });
      }
    }

    /* drag to rotate */
    let drag = null;
    const angleAt = (x, y) => Math.atan2(y - L.cy, x - L.cx) * 180 / Math.PI;
    stage.addEventListener("pointerdown", (e) => {
      if (!ready) return;
      const r = stage.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top;
      if (Math.hypot(x - L.cx, y - L.cy) > L.D / 2) return;
      drag = { x0: e.clientX, y0: e.clientY, a0: angleAt(x, y), t0: theta, moved: false, target: e.target.closest(".tdish"), id: e.pointerId };
      touch();
    });
    window.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return;
      if (!drag.moved) { drag.moved = true; table.classList.add("is-dragging"); if (open) toggleView(false); try { stage.setPointerCapture(drag.id); } catch (err) { /* ignore */ } }
      const r = stage.getBoundingClientRect(); let d = angleAt(e.clientX - r.left, e.clientY - r.top) - drag.a0;
      if (d > 180) d -= 360; if (d < -180) d += 360;
      theta = drag.t0 + d; place();
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null; table.classList.remove("is-dragging");
      if (!d.moved) {
        if (d.target) { const i = els.indexOf(d.target); if (i === current) toggleView(); else goTo(i); }
        return;
      }
      const i = Math.round((L.A - theta) / STEP); goTo(i);
    };
    window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
    stage.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") { touch(); goTo(current + 1); } if (e.key === "ArrowLeft") { touch(); goTo(current - 1); } });

    $("#heroPrev").onclick = () => { touch(); goTo(current - 1); };
    $("#heroNext").onclick = () => { touch(); goTo(current + 1); };
    viewBtn.onclick = () => { touch(); toggleView(); };
    $("#heroAdd").onclick = () => addToOrder(sig[current].item);
    function touch() { lastTouch = performance.now(); }

    new IntersectionObserver(([e]) => { inView = e.isIntersecting; }, { threshold: .3 }).observe($("#top"));
    setInterval(() => { if (ready && inView && !open && !drag && !document.hidden && performance.now() - lastTouch > 7000) goTo(current + 1); }, 5200);

    const pill = $("#openPill"); const os = openState(); pill.querySelector("span").textContent = os.text; pill.classList.toggle("closed", !os.open);

    /* intro: the table arrives centred and whole, plates pop on, then it glides into place */
    function intro() {
      layout(); goTo(0, true);
      const W = stage.clientWidth, H = stage.clientHeight; const s0 = Math.min(W, H) * .78 / L.D;
      table.style.transition = "none";
      table.style.transform = `translate(${W / 2}px, ${H / 2}px) scale(${s0}) rotate(-150deg)`;
      void table.offsetWidth; table.style.transition = "";
      requestAnimationFrame(() => {
        table.style.transform = `translate(${W / 2}px, ${H / 2}px) scale(${s0}) rotate(0deg)`;
        table.classList.add("dishes-in");
        setTimeout(() => { ready = true; table.style.transform = `translate(${L.cx}px, ${L.cy}px)`; }, reduced ? 0 : 1500);
        setTimeout(() => document.body.classList.add("hero-in"), reduced ? 0 : 2300);
      });
    }
    window.addEventListener("resize", () => { if (ready) layout(); });
    return { intro, layout };
  })();

  /* =======================================================================
     SET YOUR OWN TABLE
     ======================================================================= */
  (function build() {
    const tabs = [
      { label: "Hot brews", cats: ["brews"] }, { label: "Coolers", cats: ["soda", "iced"] }, { label: "Shakes", cats: ["shakes"] },
      { label: "Bites", cats: ["chaat", "phata", "eggs", "sandwich", "wraps"] }, { label: "Bowls", cats: ["rice", "oats"] }, { label: "Desserts", cats: ["desserts"] }
    ];
    const tabsEl = $("#buildTabs"), list = $("#buildList"), tableEl = $("#buildTable");
    const SLOTS = [[50, 23], [74, 37], [74, 63], [50, 77], [26, 63], [26, 37], [50, 50]];
    const plates = new Map();

    tabs.forEach((t, i) => {
      const b = document.createElement("button"); b.textContent = t.label; b.setAttribute("role", "tab");
      b.onclick = () => show(i); tabsEl.appendChild(b);
    });
    function show(i) {
      $$("button", tabsEl).forEach((b, k) => { b.classList.toggle("is-on", k === i); b.setAttribute("aria-selected", k === i); });
      const items = [...ITEMS.values()].filter(it => tabs[i].cats.includes(it.cat));
      list.innerHTML = items.map((it, k) => `
        <li class="dish-row" style="animation-delay:${Math.min(k, 10) * .04}s" data-name="${it.name}">
          <div class="dish-row__img">${dishImg(it.photo)}<span class="dish-row__qty"></span></div>
          <div><h4>${it.name} <span class="veg-dot ${it.nv ? "nv" : ""}" aria-label="${it.nv ? "Non-vegetarian" : "Vegetarian"}"></span></h4><p>${descFor(it)}</p></div>
          <span class="dish-row__price">${rupee(it.price)}</span>
          <button class="add" aria-label="Add ${it.name}">+</button>
        </li>`).join("");
      $$(".dish-row", list).forEach(row => { $(".add", row).onclick = () => addToOrder(row.dataset.name, 1, true); syncRow(row); });
    }
    function syncRow(row) { const q = order.get(row.dataset.name) || 0; const b = $(".dish-row__qty", row); b.textContent = q; b.classList.toggle("on", q > 0); }

    function layoutPlates() {
      let k = 0;
      plates.forEach((el) => { const s = SLOTS[k++]; if (s) { el.style.left = s[0] + "%"; el.style.top = s[1] + "%"; el.style.display = ""; } else el.style.display = "none"; });
    }
    function syncTable(name, kind) {
      const q = order.get(name) || 0;
      let el = plates.get(name);
      if (q > 0 && !el) {
        if (plates.size >= SLOTS.length) { toast("Table's full — it's still on your ticket"); }
        el = document.createElement("div"); el.className = "bplate"; el.style.transition = "left .6s cubic-bezier(.16,1,.3,1), top .6s cubic-bezier(.16,1,.3,1)";
        const it = ITEMS.get(name); el.innerHTML = dishImg(it.photo) + `<span class="bplate__badge"></span>`;
        tableEl.appendChild(el); plates.set(name, el); layoutPlates();
      }
      if (el) {
        const b = $(".bplate__badge", el);
        if (q > 0) { b.textContent = "×" + q; b.classList.toggle("on", q > 1); if (kind === "add" && q > 1) { b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump"); } }
        else { plates.delete(name); el.classList.add("leaving"); setTimeout(() => { el.remove(); }, 400); layoutPlates(); }
      }
      tableEl.classList.toggle("has-items", order.size > 0);
      const row = list.querySelector(`[data-name="${CSS.escape(name)}"]`); if (row) syncRow(row);
      renderTicket();
    }

    const lines = $("#ticketLines"), totalEl = $("#ticketTotal"), countEl = $("#ticketCount"); let shown = 0;
    function renderTicket() {
      if (!order.size) lines.innerHTML = `<li class="ticket__none">Nothing yet — add a plate.</li>`;
      else lines.innerHTML = [...order].map(([n, q]) => `<li><span><span class="q">${q}×</span>${n}</span><b>${rupee(ITEMS.get(n).price * q)}</b><button aria-label="Remove one ${n}" data-n="${n}">−</button></li>`).join("");
      $$("button", lines).forEach(b => b.onclick = () => removeFromOrder(b.dataset.n));
      const c = orderCount(); countEl.textContent = `${c} item${c === 1 ? "" : "s"}`;
      const to = orderTotal(), from = shown, t0 = performance.now(); shown = to;
      const step = (t) => { const k = clamp((t - t0) / 500, 0, 1); totalEl.textContent = rupee(from + (to - from) * easeOut(k)); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }
    $("#ticketClear").onclick = clearOrder;
    $("#ticketOrder").onclick = () => {
      if (!order.size) { toast("Add a plate first"); return; }
      printReceipt();
    };
    orderListeners.push(syncTable);
    show(0);
    [...order.keys()].forEach(n => syncTable(n, "init"));
    renderTicket();
  })();

  /* =======================================================================
     BREW BAR · COMBOS
     ======================================================================= */
  (function combos() {
    $("#combos").innerHTML = D.combos.map((c, i) => {
      const full = c.items.reduce((s, n) => s + (ITEMS.get(n) ? ITEMS.get(n).price : 0), 0);
      return `<article class="combo reveal" style="transition-delay:${i * .08}s">
        <div class="combo__img"><img src="${c.img}" alt="${c.name}" loading="lazy"><span class="combo__tag">${c.tag}</span></div>
        <div class="combo__body"><span class="combo__rate">★ ${c.rating.toFixed(1)}</span><h3>${c.name}</h3>
          <div class="combo__price"><b>${rupee(c.price)}</b>${full > c.price ? `<s>${rupee(full)}</s><span>Save ${rupee(full - c.price)}</span>` : ""}</div>
          <button class="combo__add" data-i="${i}">Add to my table</button></div></article>`;
    }).join("");
    $$(".combo__add").forEach(b => b.onclick = () => { const c = D.combos[b.dataset.i]; c.items.forEach(n => addToOrder(n, 1, true)); toast(`<b>${c.tag}</b> added to your table`); });
  })();

  /* =======================================================================
     INSIDE · STRIPS
     ======================================================================= */
  (function strips() {
    const wrap = $("#strips");
    wrap.innerHTML = D.strips.map((s, i) => `<div class="strip ${i === 0 ? "is-open" : ""}" tabindex="0" role="button" aria-label="${s.name}">
      <img src="${s.img}" alt="${s.name}" loading="lazy"><span class="strip__v">${s.name}</span>
      <span class="strip__name"><small>${pad(i + 1)} / ${pad(D.strips.length)}</small><b>${s.name}</b></span></div>`).join("");
    const strips = $$(".strip", wrap);
    let tapY = null;
    const openStrip = (el) => strips.forEach(s => s.classList.toggle("is-open", s === el));
    strips.forEach(s => {
      s.addEventListener("mouseenter", () => { if (!isMobile()) openStrip(s); });
      s.addEventListener("click", () => { openStrip(s); tapY = window.scrollY; });
      s.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openStrip(s); } });
    });
    let ticking = false;
    window.addEventListener("scroll", () => {
      if (!isMobile() || ticking) return; ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        if (tapY !== null && Math.abs(window.scrollY - tapY) < window.innerHeight / 3) return;
        tapY = null;
        const line = window.innerHeight * .55; let best = null;
        strips.forEach(s => { const r = s.getBoundingClientRect(); if (r.top < line && r.bottom > line - 40) best = s; });
        if (best && !best.classList.contains("is-open")) openStrip(best);
      });
    }, { passive: true });
  })();

  /* =======================================================================
     SHAKE REEL · pinned, vertical scroll -> horizontal cards + jelly ribbon
     ======================================================================= */
  (function reel() {
    const sec = $("#shakes"), track = $("#reelTrack"), bar = $("#reelBar"), num = $("#reelNum");
    $("#reelTotal").textContent = pad(D.reel.length);
    track.innerHTML = D.reel.map((r, i) => `<article class="rcard"><img src="${r.img}" alt="${r.name}" loading="lazy"><span class="rcard__no">${pad(i + 1)}</span>
      <div class="rcard__body"><h3>${r.name}</h3><p>${r.note}<b>${rupee(r.price)}</b></p></div></article>`).join("");
    const cards = $$(".rcard", track);
    let top = 0, span = 1, maxX = 0, x = 0, near = false, lastP = -1;
    const HOLD = () => window.innerHeight * .25;
    function measure() {
      maxX = Math.max(0, track.scrollWidth - window.innerWidth);
      sec.style.height = (window.innerHeight + maxX + HOLD() * 2) + "px";
      top = sec.getBoundingClientRect().top + window.scrollY; span = sec.offsetHeight - window.innerHeight;
    }
    function frame() {
      if (near) requestAnimationFrame(frame);
      const p = clamp((window.scrollY - top - HOLD()) / (span - HOLD() * 2), 0, 1);
      const tx = -p * maxX; const v = tx - x; x += v * .1;
      if (Math.abs(v) < .05 && p === lastP) return;
      track.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
      const tilt = clamp(v * .03, -4, 4);
      cards.forEach((c, i) => { c.style.transform = `rotate(${(tilt * (i % 2 ? 1 : .7)).toFixed(2)}deg) skewX(${(-tilt * .25).toFixed(2)}deg)`; });
      if (p !== lastP) { bar.style.transform = `scaleX(${p})`; num.textContent = pad(Math.round(p * (cards.length - 1)) + 1); lastP = p; }
    }
    new IntersectionObserver(([e]) => { const was = near; near = e.isIntersecting; if (near && !was) { measure(); frame(); } }, { rootMargin: "200px" }).observe(sec);
    window.addEventListener("resize", measure); window.addEventListener("load", measure); measure();

    /* typing headline */
    const words = ["Thick", "Creamy", "Chilled", "Fizzy", "Whipped"]; const typeEl = $("#typeWord");
    let wi = 0, ci = words[0].length, del = true, typing = false;
    function typeTick() {
      if (!near) { typing = false; return; } typing = true;
      const w = words[wi];
      if (del) { ci--; if (ci <= 0) { del = false; wi = (wi + 1) % words.length; } }
      else { ci++; if (ci >= words[wi].length) { del = true; typeEl.textContent = words[wi].slice(0, ci); return setTimeout(typeTick, 1600); } }
      typeEl.textContent = (del ? w : words[wi]).slice(0, Math.max(ci, 0)) || "​";
      setTimeout(typeTick, del ? 60 : 110);
    }
    new IntersectionObserver(([e]) => { if (e.isIntersecting && !typing) setTimeout(typeTick, 900); }).observe(sec);

    /* jelly ribbon: SVG text on a wobbling path that ripples and reacts to the pointer */
    const svg = $("#jelly"), band = $("#jellyBand"), path = $("#jellyPath"), tp = $("#jellyText");
    const label = D.reel.map(r => r.name.toUpperCase()).join("  ✦  ") + "  ✦  ";
    tp.textContent = label.repeat(6);
    let W = 1600, H = 150, pts = [], mouse = { x: -9999, y: 0 }, t = 0, patLen = 1200;
    const NP = 22;
    function jSize() {
      W = svg.clientWidth || window.innerWidth; H = svg.clientHeight || 150; svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      pts = Array.from({ length: NP }, (_, i) => ({ x: -60 + (W + 120) * i / (NP - 1), y: 0, v: 0 }));
      try { const m = document.createElementNS("http://www.w3.org/2000/svg", "text"); m.setAttribute("class", "jelly__text"); m.textContent = label; svg.appendChild(m); patLen = m.getComputedTextLength() || 1200; m.remove(); } catch (e) { /* ignore */ }
    }
    function curve(arr) {
      let d = `M${arr[0].x.toFixed(1)} ${arr[0].y.toFixed(1)}`;
      for (let i = 0; i < arr.length - 1; i++) {
        const p0 = arr[i - 1] || arr[i], p1 = arr[i], p2 = arr[i + 1], p3 = arr[i + 2] || p2;
        d += ` C${(p1.x + (p2.x - p0.x) / 6).toFixed(1)} ${(p1.y + (p2.y - p0.y) / 6).toFixed(1)} ${(p2.x - (p3.x - p1.x) / 6).toFixed(1)} ${(p2.y - (p3.y - p1.y) / 6).toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
      }
      return d;
    }
    sec.addEventListener("pointermove", (e) => { const r = svg.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; });
    sec.addEventListener("pointerleave", () => { mouse.x = -9999; });
    function jelly() {
      if (near) requestAnimationFrame(jelly); else return;
      t += .016;
      const mid = H * .55, thick = Math.min(26, H * .2);
      pts.forEach((p, i) => {
        const base = mid + Math.sin(t * 1.3 + i * .45) * 9 + Math.sin(t * .7 + i * .2) * 6 - (i / NP) * 14;
        const dx = p.x - mouse.x; let push = 0;
        if (Math.abs(dx) < 180) push = (1 - Math.abs(dx) / 180) * (mouse.y < mid ? 1 : -1) * 34;
        const target = base + push; p.v += (target - p.y) * .12; p.v *= .78; p.y += p.v;
      });
      const d = curve(pts); path.setAttribute("d", d);
      const topPts = pts.map(p => ({ x: p.x, y: p.y - thick })), botPts = pts.map(p => ({ x: p.x, y: p.y + thick })).reverse();
      band.setAttribute("d", curve(topPts) + " L" + curve(botPts).slice(1) + " Z");
      tp.setAttribute("startOffset", (-(t * 60) % patLen).toFixed(1));
    }
    jSize(); window.addEventListener("resize", jSize);
    new IntersectionObserver(([e]) => { if (e.isIntersecting) requestAnimationFrame(jelly); }).observe(sec);
  })();

  /* =======================================================================
     OFFERS SLIDER
     ======================================================================= */
  (function offers() {
    const wrap = $("#offerSlides"), dots = $("#offerDots");
    wrap.innerHTML = D.offers.map((o, i) => `<div class="offer ${i === 0 ? "is-on" : ""}" aria-hidden="${i !== 0}">
      <div class="offer__copy"><span class="offer__k">${o.kicker}</span><h3>${o.title} <em>${o.accent}</em></h3><p>${o.text}</p><a href="#table" class="btn btn--gold">${o.cta} <span class="btn__arrow">→</span></a></div>
      <div class="offer__img"><img src="${o.img}" alt="" loading="lazy"></div></div>`).join("");
    D.offers.forEach((o, i) => { const b = document.createElement("button"); b.setAttribute("aria-label", `Offer ${i + 1}`); b.onclick = () => go(i, true); dots.appendChild(b); });
    let cur = 0, timer;
    function go(i, user) {
      cur = (i + D.offers.length) % D.offers.length;
      $$(".offer", wrap).forEach((o, k) => { o.classList.toggle("is-on", k === cur); o.setAttribute("aria-hidden", k !== cur); });
      $$("button", dots).forEach((b, k) => b.classList.toggle("is-on", k === cur));
      if (user) restart();
    }
    function restart() { clearInterval(timer); timer = setInterval(() => go(cur + 1), 6000); }
    $("#offerPrev").onclick = () => go(cur - 1, true); $("#offerNext").onclick = () => go(cur + 1, true);
    let sx = null; wrap.addEventListener("pointerdown", e => sx = e.clientX);
    wrap.addEventListener("pointerup", e => { if (sx !== null && Math.abs(e.clientX - sx) > 50) go(cur + (e.clientX < sx ? 1 : -1), true); sx = null; });
    go(0); restart();
  })();

  /* =======================================================================
     MENU BOOK · pages turn with scroll
     ======================================================================= */
  (function menuBook() {
    const sec = $("#menu"), book = $("#menuBook"), view = $("#bookView"), chipsEl = $("#bookChips");
    const cat = (id) => D.menu.find(c => c.id === id);
    const crest = `<div class="page__crest">Neelaryan<small>Crave the goodness</small></div>`;
    const swirl = `<svg class="page__swirl" viewBox="0 0 120 10"><path d="M2 6 C 30 0 50 10 60 5 C 70 0 90 10 118 4" fill="none" stroke="#c9a14a" stroke-width="1.2"/></svg>`;
    const list = (id, extra = "") => {
      const c = cat(id);
      return `<p class="page__chap">Chapter ${c.no}</p><h3>${c.title}</h3><p class="page__blurb">${c.blurb}</p>
        <ul>${c.items.map(([n, p]) => `<li><span class="veg-dot ${ITEMS.get(n).nv ? "nv" : ""}"></span><span>${n}</span><i></i><b>₹${p}</b></li>`).join("")}</ul>${c.note ? `<p class="page__note">${c.note}</p>` : ""}${extra}`;
    };
    const photo = (src, tall) => `<div class="page__photo ${tall ? "page__photo--tall" : ""}"><img src="${src}" alt="" loading="lazy"></div>`;
    const page = (inner, no, cls = "") => `<div class="page ${cls}">${inner}${no ? `<span class="page__no">${no}</span>` : ""}</div>`;
    const h = D.brand.hours, hrs = h[1] ? `${fmtTime(toMin(h[1][0]))} – ${fmtTime(toMin(h[1][1]))}` : "";
    const welcome = page(`${crest}${photo("assets/img/latte.jpg", true)}<h3>Welcome to <em style="color:#8f6b26">Neelaryan</em></h3>
      <p>Everything on these pages is made when you order it — tea simmered, shakes blended, bowls built fresh.</p>
      <ul class="toc"><li><em>I</em><span>Hot brews</span><i></i><b>01</b></li><li><em>II</em><span>Soda bar &amp; coolers</span><i></i><b>02</b></li><li><em>III</em><span>Bites &amp; chaat</span><i></i><b>03</b></li><li><em>IV</em><span>Bowls &amp; shakes</span><i></i><b>04</b></li><li><em>V</em><span>Desserts</span><i></i><b>05</b></li></ul>`, "i", "page--welcome");
    const closing = page(`${crest}${photo("assets/img/cheers.jpg", true)}<p class="page__chap">Before you go</p><h3>Come back hungry</h3>
      <p class="page__blurb">Open daily ${hrs}</p><p style="font-size:calc(13px * var(--k));color:#5d6478;margin:0 0 12px">Book the long table, pre-order your plates, and we'll have the chai on when you walk in.</p>
      <a href="#book" class="btn btn--navy" style="align-self:flex-start;height:40px;font-size:11px">Book a table <span class="btn__arrow">→</span></a>${swirl}`, "12");
    const cover = `<div class="cover"><div class="cover__word">Neelaryan</div><div class="cover__tag">Crave the goodness</div><svg class="cover__orn" viewBox="0 0 160 16"><path d="M4 8 H62 M98 8 H156" stroke="#c9a14a"/><path d="M80 2 L86 8 L80 14 L74 8 Z" fill="#e8c878"/></svg><div class="cover__menu">Menu</div></div>`;
    const back = `<div class="cover cover--back"><div class="cover__word">Neelaryan</div><div class="cover__tag">Thank you</div><p>${D.brand.address}</p></div>`;
    const leaves = [
      [cover, welcome],
      [page(crest + list("brews"), "1"), page(crest + list("soda"), "2")],
      [page(crest + list("iced") + list("chaat"), "3"), page(crest + photo("assets/img/eggtoast.jpg") + list("phata") + list("eggs"), "4")],
      [page(crest + photo("assets/img/sandwich.jpg") + list("sandwich") + list("wraps"), "5"), page(crest + list("rice") + list("oats"), "6")],
      [page(crest + list("shakes"), "7"), page(crest + photo("assets/img/dessertcups.jpg") + list("desserts"), "8")],
      [closing, back]
    ];
    const N = leaves.length;
    book.innerHTML = leaves.map(([f, b], i) => `<div class="leaf" data-i="${i}"><div class="face face--front">${f}<div class="face__shade"></div></div><div class="face face--back">${b}<div class="face__shade"></div></div></div>`).join("") + `<div class="book-shadow"></div>`;
    const leafEls = $$(".leaf", book);
    const chips = [["Cover", 0], ["Brews", 1], ["Soda bar", 2], ["Bites", 3], ["Bowls & shakes", 4], ["Desserts", 5], ["Back", 6]];
    chipsEl.innerHTML = chips.map(([l, s]) => `<button data-s="${s}">${l}</button>`).join("");
    $$("button", chipsEl).forEach(b => b.onclick = () => goStep(+b.dataset.s));
    $("#bookPrev").onclick = () => goStep(Math.round(p) - 1);
    $("#bookNext").onclick = () => goStep(Math.round(p) + 1);

    let top = 0, span = 1, p = 0, pw = 400, mobile = false, near = false, lastKey = "", lastStep = -1;
    function measure() {
      mobile = isMobile();
      const vh = window.innerHeight, vw = window.innerWidth;
      const avail = vh - (mobile ? 260 : 290);
      if (mobile) { pw = Math.min(vw - 28, avail * .72); }
      else { pw = Math.min(avail * .72, (vw - 160) / 2, 460); }
      pw = Math.floor(pw); const ph = Math.floor(pw / .72);
      book.style.setProperty("--pw", pw + "px"); book.style.setProperty("--ph", ph + "px"); book.style.setProperty("--k", (pw / 400).toFixed(3));
      view.style.width = (mobile ? pw : pw * 2) + "px"; view.style.height = ph + "px";
      book.style.marginLeft = mobile ? (-pw / 2) + "px" : "0";
      sec.style.height = (vh * (1 + N * (mobile ? 1 : .75))) + "px";
      top = sec.getBoundingClientRect().top + window.scrollY; span = sec.offsetHeight - vh; lastKey = "";
    }
    function stepScroll(s) { return top + clamp(s / N, 0, 1) * span; }
    function goStep(s) { s = clamp(s, 0, N); window.scrollTo({ top: stepScroll(s) + (s === N ? 0 : 2), behavior: reduced ? "auto" : "smooth" }); }
    const turnT = (i) => mobile ? ease(clamp((p - i - .05) / .45, 0, 1)) : ease(clamp((p - i - .1) / .8, 0, 1));
    function frame() {
      if (near) requestAnimationFrame(frame);
      const target = clamp((window.scrollY - top) / span, 0, 1) * N;
      p += (target - p) * .09; if (Math.abs(target - p) < .0005) p = target;
      const key = p.toFixed(4); if (key === lastKey) return; lastKey = key;
      const ts = leafEls.map((_, i) => turnT(i));
      let rightTop = ts.findIndex(t => t === 0); let leftTop = -1; ts.forEach((t, i) => { if (t === 1) leftTop = i; });
      leafEls.forEach((el, i) => {
        const t = ts[i]; const moving = t > 0 && t < 1;
        const visible = moving || i === rightTop || i === leftTop || (rightTop === -1 && i === N - 1);
        el.classList.toggle("is-hidden", !visible);
        if (!visible) return;
        if (moving) {
          const lift = Math.sin(Math.PI * t);
          el.style.transform = `rotateY(${(-180 * t).toFixed(2)}deg) translateZ(${(lift * 30).toFixed(1)}px)`;
          el.style.zIndex = 100;
          el.querySelectorAll(".face__shade").forEach((s, k) => s.style.opacity = (lift * (k ? .12 : .25)).toFixed(3));
        } else {
          el.style.transform = t === 1 ? "rotateY(-180deg)" : "none";
          el.style.zIndex = t === 1 ? i + 1 : N - i + 10;
          el.querySelectorAll(".face__shade").forEach(s => s.style.opacity = 0);
        }
      });
      let c;
      if (mobile) {
        const i = clamp(Math.floor(p), 0, N - 1), s = p - i, t = turnT(i);
        if (p >= N) c = 1; else if (s < .6 || i === N - 1) c = -1 + 2 * t; else c = 1 - 2 * ease(clamp((s - .6) / .35, 0, 1));
      } else c = -(1 - ts[0]) + ts[N - 1];
      book.style.transform = `translate3d(${Math.round(c * pw / 2)}px,0,0)`;
      const step = Math.round(p);
      if (step !== lastStep) {
        lastStep = step;
        $$("button", chipsEl).forEach(b => { const on = +b.dataset.s === step; b.classList.toggle("is-on", on); if (on && chipsEl.scrollWidth > chipsEl.clientWidth) chipsEl.scrollTo({ left: b.offsetLeft - chipsEl.clientWidth / 2 + b.offsetWidth / 2, behavior: "smooth" }); });
      }
    }
    new IntersectionObserver(([e]) => { const was = near; near = e.isIntersecting; if (near && !was) { measure(); frame(); } }, { rootMargin: "200px" }).observe(sec);
    window.addEventListener("resize", measure); window.addEventListener("load", measure);
    measure(); frame();
  })();

  /* =======================================================================
     HOT & COLD WIPE
     ======================================================================= */
  (function wipe() {
    const el = $("#wipe"), b = $("#wipeB"), h = $("#wipeHandle"); let pos = .5, touched = false, dragging = false, vis = false, t0 = performance.now();
    const set = (v) => { pos = clamp(v, .04, .96); b.style.clipPath = `inset(0 0 0 ${pos * 100}%)`; h.style.left = pos * 100 + "%"; };
    const fromEvent = (e) => { const r = el.getBoundingClientRect(); set((e.clientX - r.left) / r.width); };
    el.addEventListener("pointerdown", (e) => { touched = dragging = true; fromEvent(e); try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } });
    el.addEventListener("pointermove", (e) => { if (dragging) fromEvent(e); });
    el.addEventListener("pointerup", () => dragging = false);
    h.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") { touched = true; set(pos - .05); } if (e.key === "ArrowRight") { touched = true; set(pos + .05); } });
    function auto(t) { if (!vis || touched) return; set(.5 + Math.sin((t - t0) / 1400) * .22); requestAnimationFrame(auto); }
    new IntersectionObserver(([e]) => { vis = e.isIntersecting; if (vis && !reduced) requestAnimationFrame(auto); }).observe(el);
    const m = $(".marquee-outline div"); m.textContent = m.textContent.repeat(2);
  })();

  /* =======================================================================
     EVERY DAY HAS A MOOD
     ======================================================================= */
  (function moods() {
    const track = $("#moodTrack");
    const card = (m) => `<div class="mood"><div class="mood__card" tabindex="0" role="button" aria-label="${m.title}">
      <div class="mood__img"><img src="${m.img}" alt="${m.title}" loading="lazy"><span class="mood__day">${m.day}</span></div>
      <div class="mood__bar"><h3>${m.title}</h3><span class="mood__arrow">→</span></div>
      <div class="mood__details"><div><dl><dt>When</dt><dd>Every ${({ Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" })[m.day]}</dd><dt>Category</dt><dd>${m.cat}</dd></dl><p>${m.text}</p></div></div></div></div>`;
    track.innerHTML = D.moods.map(card).join("") + D.moods.map(card).join("");
    $$(".mood", track).forEach(m => {
      const c = $(".mood__card", m);
      const toggle = () => { const on = !m.classList.contains("is-open"); $$(".mood", track).forEach(x => x.classList.remove("is-open")); m.classList.toggle("is-open", on); track.classList.toggle("paused", on); };
      c.addEventListener("click", toggle); c.addEventListener("keydown", e => { if (e.key === "Enter") toggle(); });
    });
  })();

  /* =======================================================================
     BOOKING
     ======================================================================= */
  (function booking() {
    const dayEl = $("#dayChips"), timeEl = $("#timeChips"), zonesEl = $("#zones");
    const st = { day: null, time: null, zone: null, guests: 2 };
    const days = Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); return d; });
    dayEl.innerHTML = days.map((d, i) => { const h = D.brand.hours[d.getDay()]; return `<button type="button" data-i="${i}" ${h ? "" : "disabled"}><small>${i === 0 ? "Today" : i === 1 ? "Tmrw" : d.toLocaleDateString("en-IN", { weekday: "short" })}</small>${d.getDate()} ${d.toLocaleDateString("en-IN", { month: "short" })}</button>`; }).join("");
    $$("button", dayEl).forEach(b => b.onclick = () => pickDay(+b.dataset.i));
    zonesEl.innerHTML = D.zones.map(z => `<button type="button" class="zone" data-id="${z.id}"><img src="${z.img}" alt="" loading="lazy"><span>${z.name}</span></button>`).join("");
    $$(".zone", zonesEl).forEach(b => b.onclick = () => { st.zone = D.zones.find(z => z.id === b.dataset.id); $$(".zone", zonesEl).forEach(x => x.classList.toggle("is-on", x === b)); upd("btSeat", st.zone.name); });
    function pickDay(i) {
      st.day = days[i]; $$("button", dayEl).forEach(b => b.classList.toggle("is-on", +b.dataset.i === i));
      const h = D.brand.hours[st.day.getDay()]; let slots = [];
      if (h) { const now = new Date(); const min = i === 0 ? now.getHours() * 60 + now.getMinutes() + 30 : 0; for (let m = Math.ceil((toMin(h[0]) + 30) / 60) * 60; m <= toMin(h[1]) - 60; m += 60) if (m >= min) slots.push(m); }
      timeEl.innerHTML = slots.length ? slots.map(m => `<button type="button" data-m="${m}">${fmtTime(m)}</button>`).join("") : `<span style="color:var(--muted);font-size:13px">No more slots today — pick another day.</span>`;
      $$("button", timeEl).forEach(b => b.onclick = () => { st.time = +b.dataset.m; $$("button", timeEl).forEach(x => x.classList.toggle("is-on", x === b)); upd("btTime", fmtTime(st.time)); });
      st.time = null; upd("btTime", "—");
      upd("btDate", st.day.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }));
    }
    function upd(id, v) { const el = $("#" + id); if (el.textContent === String(v)) return; el.textContent = v; el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); }
    const gOut = $("#gOut");
    $("#gMinus").onclick = () => { st.guests = clamp(st.guests - 1, 1, 20); gOut.textContent = st.guests; upd("btGuests", st.guests); };
    $("#gPlus").onclick = () => { st.guests = clamp(st.guests + 1, 1, 20); gOut.textContent = st.guests; upd("btGuests", st.guests); };
    pickDay(D.brand.hours[days[0].getDay()] && $$("button", timeEl).length ? 0 : 1);
    if (!$$("button", timeEl).length) pickDay(1);

    function showPre() {
      const pre = $("#preLine"), bt = $("#btPre");
      if (!order.size) { pre.hidden = bt.hidden = true; return; }
      const txt = [...order].map(([n, q]) => `${q}× ${n}`).join(", ");
      pre.hidden = bt.hidden = false;
      pre.innerHTML = `Pre-order · <b>${rupee(orderTotal())}</b> · ${txt}`;
      bt.textContent = `Pre-order · ${rupee(orderTotal())} · ${orderCount()} item${orderCount() === 1 ? "" : "s"}`;
    }
    document.addEventListener("preorder", showPre); orderListeners.push(showPre); showPre();

    const imgs = $$("#bookPhoto img"); let pi = 0;
    setInterval(() => { if (document.hidden) return; imgs[pi].classList.remove("is-on"); pi = (pi + 1) % imgs.length; imgs[pi].classList.add("is-on"); }, 4500);

    $("#bookForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = $("#bName"), phone = $("#bPhone"), msg = $("#formMsg");
      const digits = phone.value.replace(/\D/g, "").slice(-10);
      name.classList.toggle("err", name.value.trim().length < 2); phone.classList.toggle("err", digits.length !== 10);
      msg.classList.remove("ok");
      if (!st.day || st.time === null) { msg.textContent = "Pick a day and a time."; return; }
      if (name.value.trim().length < 2) { msg.textContent = "Tell us your name."; name.focus(); return; }
      if (digits.length !== 10) { msg.textContent = "Enter a 10-digit mobile number."; phone.focus(); return; }
      msg.textContent = "";
      openTear({ name: name.value.trim(), phone: digits, date: $("#btDate").textContent, time: fmtTime(st.time), guests: st.guests, seat: st.zone ? st.zone.name : "Any" }, send);
    });
    function send(d) {
      const msg = $("#formMsg");
      msg.textContent = "Request sent — we'll call to confirm your table."; msg.classList.add("ok");
      const stamp = $("#btStamp"); stamp.classList.remove("on"); void stamp.offsetWidth; stamp.classList.add("on");
      const name = { value: d.name }, digits = d.phone;
      if (D.brand.whatsapp) {
        const lines = [`Table request — Neelaryan`, `Name: ${name.value.trim()}`, `Phone: ${digits}`, `Date: ${$("#btDate").textContent}`, `Time: ${fmtTime(st.time)}`, `Guests: ${st.guests}`, `Seat: ${st.zone ? st.zone.name : "Any"}`];
        if (order.size) lines.push(`Pre-order (${rupee(orderTotal())}): ` + [...order].map(([n, q]) => `${q}× ${n}`).join(", "));
        window.open(`https://wa.me/${D.brand.whatsapp}?text=${encodeURIComponent(lines.join("\n"))}`, "_blank", "noopener");
      }
    }
  })();

  /* =======================================================================
     MODAL HELPERS · RECEIPT PRINT · TEAR-TO-SEND · CART PILL
     ======================================================================= */
  function modal(root, onClose) {
    let lastFocus = document.activeElement;
    root.hidden = false; void root.offsetWidth; root.classList.add("on");
    document.body.style.overflow = "hidden";
    const close = () => {
      root.classList.remove("on");
      document.removeEventListener("keydown", key);
      setTimeout(() => { root.hidden = true; root.className = root.className.replace(/\b(printing|printed|done)\b/g, "").trim(); document.body.style.overflow = ""; if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true }); onClose && onClose(); }, reduced ? 0 : 380);
    };
    const key = (e) => {
      if (e.key === "Escape") close();
      if (e.key === "Tab") {   // keep focus inside
        const f = $$("button, a[href]", root).filter(x => x.offsetParent);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener("keydown", key);
    $$("[data-close]", root).forEach(b => b.onclick = close);
    return close;
  }

  function printReceipt() {
    const R = $("#receipt");
    $("#rcNo").textContent = "No. " + pad(Math.floor(Math.random() * 90) + 10) + pad(new Date().getMinutes());
    $("#rcWhen").textContent = new Date().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    $("#rcLines").innerHTML = [...order].map(([n, q]) => `<li><i>${q}×</i><span>${n}</span><b>${rupee(ITEMS.get(n).price * q)}</b></li>`).join("");
    $("#rcTotal").textContent = rupee(orderTotal());
    const close = modal(R);
    R.classList.add("printing");
    // the printer "chunks" the paper out — a soft tick per step
    if (!reduced) [0, 420, 840, 1280, 1760].forEach(t => setTimeout(() => R.classList.contains("printing") && buzz(6), t + 150));
    setTimeout(() => { R.classList.remove("printing"); R.classList.add("printed"); $("#rcGo").focus({ preventScroll: true }); }, reduced ? 0 : 2050);
    $("#rcGo").onclick = () => { close(); document.dispatchEvent(new CustomEvent("preorder")); setTimeout(() => scrollToEl($("#book")), reduced ? 0 : 300); };
  }

  function openTear(d, onSend) {
    const T = $("#tear"), knob = $("#tearKnob"), track = $("#tearTrack"), fill = $("#tearFill"), stub = $("#tearStub");
    $("#tearRows").innerHTML = [["Name", d.name], ["Date", d.date], ["Time", d.time], ["Guests", d.guests], ["Seat", d.seat]]
      .concat(order.size ? [["Pre-order", rupee(orderTotal())]] : []).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
    $("#tearAdmit").textContent = d.guests; $("#tearWhen").textContent = `${d.date} · ${d.time}`;
    const stamp = $("#tearStamp"); stamp.classList.remove("on");
    stub.classList.remove("gone"); stub.style.transform = ""; knob.style.transform = ""; fill.style.width = "0";
    $("#tearHint").textContent = "Swipe along the dotted line to send";
    let done = false, x0 = 0, k = 0, dragging = false, lastTick = 0;
    const close = modal(T);
    setTimeout(() => knob.focus({ preventScroll: true }), 50);
    const max = () => track.clientWidth - knob.offsetWidth;
    function set(v) {
      k = clamp(v, 0, 1);
      knob.style.transform = `translateX(${(k * max()).toFixed(1)}px)`;
      fill.style.width = `${(k * max() + knob.offsetWidth / 2).toFixed(1)}px`;
      stub.style.transform = `rotate(${(k * 5).toFixed(2)}deg) translateY(${(k * 6).toFixed(1)}px)`;
      const step = Math.floor(k * 10); if (step !== lastTick) { lastTick = step; buzz(4); }
    }
    function finish() {
      if (done) return; done = true;
      set(1); stub.classList.add("gone"); T.classList.add("done"); buzz([12, 40, 18]);
      setTimeout(() => { stamp.classList.add("on"); }, reduced ? 0 : 250);
      $("#tearHint").textContent = "Sent";
      onSend(d);
      setTimeout(close, reduced ? 900 : 1900);
    }
    knob.onpointerdown = (e) => { if (done) return; dragging = true; knob.setPointerCapture(e.pointerId); x0 = e.clientX - k * max(); knob.classList.add("dragging"); stub.classList.add("dragging"); };
    knob.onpointermove = (e) => { if (dragging) set((e.clientX - x0) / max()); };   // finish on release: pop-ups (WhatsApp) need a real tap/click
    knob.onpointerup = knob.onpointercancel = () => {
      if (!dragging) return; dragging = false; knob.classList.remove("dragging"); stub.classList.remove("dragging");
      if (k > .82) finish(); else { k = 0; knob.style.transform = ""; fill.style.width = "0"; stub.style.transform = ""; }
    };
    knob.onkeydown = (e) => { if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") { e.preventDefault(); finish(); } };
    knob.onclick = (e) => { if (e.detail === 0) finish(); };   // keyboard "click"
    $("#tearAlt").onclick = finish;
  }

  (function cartPill() {
    const pill = $("#cartPill"), watch = ["top", "table", "menu", "book"].map(id => $("#" + id)), vis = new Map();
    const io = new IntersectionObserver(es => { es.forEach(e => vis.set(e.target, e.isIntersecting)); upd(); }, { threshold: .12 });
    watch.forEach(el => io.observe(el));
    function upd(name, kind) {
      const c = orderCount();
      $("#cpCount").textContent = c; $("#cpTotal").textContent = rupee(orderTotal());
      pill.classList.toggle("on", c > 0 && ![...vis.values()].some(Boolean));
      if (kind === "add") { pill.classList.remove("bump"); void pill.offsetWidth; pill.classList.add("bump"); }
    }
    orderListeners.push(upd);
    pill.onclick = () => scrollToEl($("#table"));
    upd();
  })();

  /* =======================================================================
     NAV · REVEALS · PARALLAX · TICKER · FOOTER
     ======================================================================= */
  function scrollToEl(el) { window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - (el.id === "book" ? 90 : 0), behavior: reduced ? "auto" : "smooth" }); }
  $$('a[href^="#"]').forEach(a => a.addEventListener("click", (e) => {
    const id = a.getAttribute("href"); const el = id.length > 1 && $(id); if (!el) return;
    e.preventDefault(); closeDrawer(); scrollToEl(el);
  }));
  const burger = $("#burger"), drawer = $("#drawer");
  function closeDrawer() { drawer.classList.remove("is-open"); burger.setAttribute("aria-expanded", "false"); document.body.style.overflow = ""; }
  burger.onclick = () => { const on = !drawer.classList.contains("is-open"); drawer.classList.toggle("is-open", on); burger.setAttribute("aria-expanded", on); document.body.style.overflow = on ? "hidden" : ""; };

  const navLinks = $$(".nav__links a");
  const secMap = { top: "#top", table: "#top", shakes: "#shakes", offers: "#shakes", menu: "#menu", brewbar: "#brewbar", inside: "#brewbar" };
  const navIO = new IntersectionObserver((ents) => ents.forEach(e => { if (e.isIntersecting) { const h = secMap[e.target.id]; navLinks.forEach(a => a.classList.toggle("is-active", a.getAttribute("href") === h)); } }), { rootMargin: "-45% 0px -50% 0px" });
  ["top", "table", "brewbar", "inside", "shakes", "offers", "menu"].forEach(id => navIO.observe($("#" + id)));

  $$(".section-head, .build__list > .h-display, .hotcold__side, .moods__head, .booking__form > .h-display").forEach(el => el.classList.add("reveal"));
  $$(".reveal-words").forEach(el => { let k = 0; el.innerHTML = el.innerHTML.replace(/(<em>)|(<\/em>)|([^\s<>]+)/g, (m, a, b, w) => a || b || `<span class="rw" style="transition-delay:${(k++) * .06}s">${w}</span>`); });
  const rIO = new IntersectionObserver((ents) => ents.forEach(e => { if (e.isIntersecting) { e.target.classList.add("is-in"); rIO.unobserve(e.target); } }), { threshold: .15 });
  $$(".combo__img, .wipe").forEach(el => el.classList.add("ireveal"));
  $$(".reveal, .reveal-words, .ireveal").forEach(el => rIO.observe(el));

  const prog = $("#progress");
  const par = $$(".parallax"); let parTick = false;
  window.addEventListener("scroll", () => {
    if (parTick) return; parTick = true;
    requestAnimationFrame(() => { parTick = false; if (prog) prog.style.transform = `scaleX(${(window.scrollY / Math.max(1, document.documentElement.scrollHeight - window.innerHeight)).toFixed(4)})`; par.forEach(img => { const r = img.parentElement.getBoundingClientRect(); if (r.bottom < 0 || r.top > window.innerHeight) return; img.style.transform = `translate3d(0, ${(r.top * -(+img.dataset.speed)).toFixed(1)}px, 0) scale(1.02)`; }); });
  }, { passive: true });

  $("#ticker").innerHTML = [...D.ticker, ...D.ticker, ...D.ticker, ...D.ticker].map(t => `<span>${t}</span>`).join("");
  const h = D.brand.hours, uniq = new Set(Object.values(h).map(x => x ? x.join("-") : "closed"));
  $("#footAddr").textContent = D.brand.address;
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], base = h[1] || h[0];
  const odd = [0, 1, 2, 3, 4, 5, 6].filter(d => !h[d] || h[d][1] !== base[1]);
  $("#footHours").innerHTML = `Daily ${fmtTime(toMin(base[0]))} – ${fmtTime(toMin(base[1]))}` + (odd.length ? "<br>" + odd.map(d => h[d] ? `${names[d]} till ${fmtTime(toMin(h[d][1]))}` : `${names[d]} closed`).join(" · ") : "");
  $("#footContact").innerHTML = [D.brand.phone && `<a href="tel:${D.brand.phone.replace(/\s/g, "")}">${D.brand.phone}</a>`, D.brand.instagram && `<a href="${D.brand.instagram}" target="_blank" rel="noopener">Instagram</a>`].filter(Boolean).join("") || `<a href="#book">Book a table</a><a href="#table">Pre-order</a>`;
  // Links into the ordering app (app/), once its address is set in data.js.
  const appUrl = (D.brand.appUrl || "").replace(/\/+$/, "");
  if (appUrl) {
    const col = document.createElement("div");
    col.innerHTML = `<h4>At the café</h4><a href="${appUrl}/">Order from your table</a><a href="${appUrl}/orders">My orders</a><a href="${appUrl}/staff/login">Staff &amp; admin login</a>`;
    $(".foot__cols").appendChild(col);
  }
  $("#year").textContent = new Date().getFullYear();

  /* =======================================================================
     LOADER -> HERO INTRO
     ======================================================================= */
  (function loader() {
    const L = $("#loader"), mark = $("#loaderMark"), line = $("#loaderLine"), roll = $$("#lmRoll span"), tag = $("#lmTag");
    // live.js started the clock (and the loader) before the menu loaded.
    const total = reduced ? 300 : 3900, t0 = window.SITE_T0 || performance.now(), since = performance.now() - t0;
    let ready = false, imgsReady = false;
    Promise.all([document.fonts ? document.fonts.ready : 0, ...$$("img", L).map(i => i.decode ? i.decode().catch(() => 0) : 0)]).then(() => { imgsReady = true; });
    setTimeout(() => { imgsReady = true; }, 5000);
    requestAnimationFrame(() => L.classList.add("go"));
    // go.ai-style line roll under the logo, landing on the real tagline
    if (!reduced) {
      const at = [1700, 2250, 2800];
      roll.forEach((sp, i) => {
        setTimeout(() => { if (i) roll[i - 1].className = "out"; sp.className = "in"; }, at[i] - since);
      });
      setTimeout(() => { roll[roll.length - 1].className = "out"; tag.classList.add("in"); }, 3350 - since);
    } else tag.classList.add("in");
    setTimeout(() => document.body.classList.add("is-ready"), reduced ? 0 : 3000 - since);
    function fly() {
      window.scrollTo(0, 0);
      const navWord = $(".nav__word"), to = navWord.getBoundingClientRect(), img = $(".lm__mark", L), from = img.getBoundingClientRect(), mr = mark.getBoundingClientRect();
      const s = to.width / from.width;
      mark.style.transformOrigin = `${from.left + from.width / 2 - mr.left}px ${from.top + from.height / 2 - mr.top}px`;
      L.classList.add("fly");
      mark.style.transform = `translate(${(to.left + to.width / 2) - (from.left + from.width / 2)}px, ${(to.top + to.height / 2) - (from.top + from.height / 2)}px) scale(${s})`;
      document.body.classList.remove("is-loading");
      hero.intro();
      setTimeout(() => { document.body.classList.remove("nav-pre"); L.classList.add("is-done"); }, reduced ? 0 : 1180);
    }
    function tick(t) {
      const k = clamp((t - t0) / total, 0, 1); line.style.transform = `scaleX(${(easeOut(k) * (imgsReady ? 1 : .94)).toFixed(3)})`;
      if (k < 1 || !imgsReady) return requestAnimationFrame(tick);
      setTimeout(fly, reduced ? 0 : 450);
    }
    requestAnimationFrame(tick);
  })();
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
}
// Wait for js/live.js (at most ~2.5 s, during the intro) before building the page.
(window.SITE_READY || Promise.resolve()).then(function () {
  siteMain();
  // If the page finished loading while we waited, re-measure the scroll scenes.
  if (document.readyState === "complete") requestAnimationFrame(function () { window.dispatchEvent(new Event("resize")); });
});
