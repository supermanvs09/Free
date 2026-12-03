/* =========================================================================
   NEELARYAN — live content
   Before the page script runs, this loads from Supabase:
     • the website edits the admin made in the app (Staff → Website), and
     • the live menu (names, prices, veg, descriptions, photos) from the app.
   It merges them over js/data.js. With no Supabase settings in js/config.js,
   or if Supabase is slow (2.5 s) or unreachable, the site uses js/data.js
   (or the last copy this browser loaded), so the page always works.
   The intro animation starts here and keeps its timing while this loads.
   ========================================================================= */
(function () {
  "use strict";
  window.SITE_T0 = performance.now();
  var loader = document.getElementById("loader");
  if (loader) requestAnimationFrame(function () { loader.classList.add("go"); });

  var D = window.DATA, cfg = window.SITE_CONFIG || {};
  var url = String(cfg.supabaseUrl || "").replace(/\/+$/, ""), key = String(cfg.supabaseAnonKey || "");
  var CACHE = "neelaryan:live";

  /* ---- Text from the database never becomes markup. Swapping < > " ' for
     look-alike characters keeps it plain text in both innerHTML and attributes
     (and keeps names stable when read back from data-* attributes). -------- */
  function txt(v, max) {
    if (v === null || v === undefined) return "";
    return String(v).slice(0, max || 400).replace(/</g, "‹").replace(/>/g, "›").replace(/"/g, "”").replace(/'/g, "’");
  }
  function num(v, d) { var n = Number(v); return isFinite(n) && n >= 0 ? n : d; }
  // Images: our own files, or an https URL (e.g. a photo uploaded in the app;
  // http only for a Supabase running on this computer while testing).
  function img(v, d) { v = String(v || ""); return /^((https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/)[^\s"'<>]+|assets\/[\w\/.-]+)$/.test(v) ? v : d; }
  // Hero plates: a built-in cut-out (assets/dish/<key>.webp) or an image URL.
  function photo(v, d) { v = String(v || ""); return /^[a-z0-9-]{1,40}$/.test(v) ? v : img(v, d); }
  function link(v) { v = String(v || ""); return /^https?:\/\/[^\s"'<>]+$/.test(v) ? v : ""; }
  function list(v, max) { return Array.isArray(v) ? v.slice(0, max) : null; }
  function strs(v, max, len) { return (list(v, max) || []).map(function (s) { return txt(s, len); }).filter(Boolean); }
  var TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

  /* ---- The admin's website edits ---------------------------------------- */
  function mergeSite(c) {
    if (!c || typeof c !== "object") return;
    var b = c.brand;
    if (b && typeof b === "object") {
      if (b.address !== undefined) D.brand.address = txt(b.address, 160);
      if (b.phone !== undefined) D.brand.phone = txt(b.phone, 20).replace(/[^\d+ ]/g, "");
      if (b.whatsapp !== undefined) D.brand.whatsapp = String(b.whatsapp || "").replace(/\D/g, "").slice(0, 15);
      if (b.instagram !== undefined) D.brand.instagram = link(b.instagram);
      if (b.appUrl !== undefined) D.brand.appUrl = link(b.appUrl);
      if (b.hours && typeof b.hours === "object") {
        var h = {};
        for (var d = 0; d < 7; d++) {
          var x = b.hours[d];
          h[d] = Array.isArray(x) && TIME.test(x[0]) && TIME.test(x[1]) ? [x[0], x[1]] : null;
        }
        if (Object.keys(h).some(function (k) { return h[k]; })) D.brand.hours = h;
      }
    }
    var t = strs(c.ticker, 12, 60);
    if (t.length) D.ticker = t;
    var sections = {
      offers: [6, function (o) { return { kicker: txt(o.kicker, 60), title: txt(o.title, 30), accent: txt(o.accent, 30), text: txt(o.text, 200), img: img(o.img, "assets/img/latte.jpg"), cta: txt(o.cta, 30) || "Add to my table" }; }],
      combos: [8, function (o) { return { tag: txt(o.tag, 30), name: txt(o.name, 80), items: strs(o.items, 6, 80), img: img(o.img, "assets/img/bowls.jpg"), rating: Math.min(5, num(o.rating, 4.8)), price: num(o.price, 0) }; }],
      moods: [7, function (o) { return { day: txt(o.day, 3), title: txt(o.title, 40), cat: txt(o.cat, 30), text: txt(o.text, 160), img: img(o.img, "assets/img/interior.jpg") }; }],
      reel: [12, function (o) { return { name: txt(o.name, 40), note: txt(o.note, 60), price: num(o.price, 0), img: img(o.img, "assets/img/oreoshake.jpg") }; }],
      strips: [12, function (o) { return { name: txt(o.name, 40), img: img(o.img, "assets/img/interior.jpg") }; }],
      zones: [6, function (o, i) { return { id: "z" + i, name: txt(o.name, 30), img: img(o.img, "assets/img/hall.jpg") }; }],
      signature: [10, function (o) {
        var props = strs(o.props, 6, 20).filter(function (p) { return /^[a-z]+$/.test(p); });
        return { item: txt(o.item, 80), photo: photo(o.photo, "cappuccino"), name: txt(o.name, 24), line2: txt(o.line2, 24), cat: txt(o.cat, 40), desc: txt(o.desc, 200),
          props: props.length === 6 ? props : ["cinnamon", "choc", "almond", "cinnamon", "almond", "choc"], inside: strs(o.inside, 4, 24) };
      }]
    };
    Object.keys(sections).forEach(function (k) {
      var v = list(c[k], sections[k][0]);
      if (!v) return;
      var clean = v.filter(function (o) { return o && typeof o === "object"; }).map(sections[k][1]).filter(function (o) { return o.name || o.title || o.item; });
      if (clean.length) D[k] = clean;
    });
  }

  /* ---- The live menu from the app ---------------------------------------
     Each website chapter is matched to the app category with the same name
     (its short name, e.g. "Hot Brews", or its full title). -------------- */
  function mergeMenu(cats, items) {
    if (!Array.isArray(cats) || !Array.isArray(items) || !items.length) return;
    var byName = {};
    cats.forEach(function (c) { if (c && c.name) byName[String(c.name).trim().toLowerCase()] = c.id; });
    var store = url + "/storage/v1/object/public/menu-images/";
    D.menu.forEach(function (sec) {
      var id = byName[sec.short.toLowerCase()] || byName[sec.title.toLowerCase()];
      if (!id) return;
      sec.items = items.filter(function (i) { return i && i.category_id === id && i.name; }).map(function (i) {
        var p = String(i.image_path || "");
        // App's bundled photos (/menu/…) stay with the website's own cut-outs.
        var up = p && p.charAt(0) !== "/" && /^[\w\/.-]+$/.test(p) ? store + p : "";
        return [txt(i.name, 80), num(i.price, 0), { veg: i.is_veg !== false, desc: txt(i.description, 160), photo: up }];
      });
    });
  }

  function apply(r) {
    try { mergeSite(r.site); } catch (e) { /* keep data.js */ }
    try { mergeMenu(r.cats, r.items); } catch (e) { /* keep data.js */ }
  }

  function fetchLive() {
    if (!url || !key || typeof fetch !== "function") return Promise.reject(new Error("not configured"));
    var get = function (path) {
      return fetch(url + "/rest/v1/" + path, { headers: { apikey: key }, cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    };
    return Promise.all([
      get("site_content?select=content&id=eq.true").then(function (rows) { return rows[0] ? rows[0].content : null; }).catch(function () { return null; }),
      get("categories?select=id,name&order=sort_order"),
      get("menu_items?select=name,description,price,is_veg,image_path,category_id&order=sort_order")
    ]).then(function (r) { return { site: r[0], cats: r[1], items: r[2] }; });
  }

  var settled = false;
  window.SITE_READY = new Promise(function (resolve) {
    function finish(r) {
      if (settled) return;
      settled = true;
      if (r) apply(r);
      resolve();
    }
    function cached() { try { return JSON.parse(localStorage.getItem(CACHE) || "null"); } catch (e) { return null; } }
    if (!url || !key) return finish(null);
    setTimeout(function () { finish(cached()); }, 2500);
    fetchLive().then(function (r) {
      try { localStorage.setItem(CACHE, JSON.stringify(r)); } catch (e) { /* storage blocked */ }
      finish(r);
    }, function () { finish(cached()); });
  });
})();
