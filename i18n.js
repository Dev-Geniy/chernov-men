/* Мови сайту: українська (основна) і англійська.
   Вибір мови: ?lang=en|uk в адресі > вибір людини (localStorage) > мова браузера
   (англійська, якщо вона стоїть у браузері раніше за українську чи російську) > українська.
   Пошукові роботи завжди бачать українську на головній адресі, англійську — за ?lang=en.
   Переклад лежить у lang/en-*.js: словник цілих блоків (innerHTML), окремих рядків, шаблонів і фраз.
   Підключення на сторінці: <script src="i18n.js" data-dict="index"></script> у <head>
   і <script>window.I18N&&I18N.run()</script> перед першим скриптом у <body>. */
(function () {
  'use strict';
  var W = window, D = document, H = D.documentElement;
  var KEY = 'chernov_lang';
  var CYR = /[А-Яа-яЇїІіЄєҐґ]/;
  var me = D.currentScript;
  var dicts = ((me && me.getAttribute('data-dict')) || '').split(/[\s,]+/).filter(Boolean);
  var VER = (me && me.getAttribute('data-v')) || '1';
  var BASE = me && me.src ? me.src.replace(/i18n\.js[^/]*$/, '') : '';

  function read() { try { var s = localStorage.getItem(KEY); return s === 'en' || s === 'uk' ? s : ''; } catch (e) { return ''; } }
  function save(l) { try { localStorage.setItem(KEY, l); } catch (e) {} }
  function detect() {
    var m = location.search.match(/[?&]lang=(en|uk|ua)\b/i);
    if (m) { var l = m[1].toLowerCase() === 'en' ? 'en' : 'uk'; save(l); return l; }
    var s = read(); if (s) return s;
    if (/bot|crawl|spider|slurp|facebookexternalhit|lighthouse/i.test(navigator.userAgent || '')) return 'uk';
    var ls = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || navigator.userLanguage || ''];
    for (var i = 0; i < ls.length; i++) {
      var p = String(ls[i] || '').toLowerCase().slice(0, 2);
      if (p === 'en') return 'en';
      if (p === 'uk' || p === 'ru' || p === 'be') return 'uk';
    }
    return 'uk';
  }

  var lang = dicts.length ? detect() : 'uk';
  var MAP = {}, PATS = [], PHR = [], misses = [], ran = false;
  var I = W.I18N = {
    lang: lang,
    misses: misses,
    add: function (d) {
      if (d.map) for (var k in d.map) if (Object.prototype.hasOwnProperty.call(d.map, k)) MAP[norm(k)] = d.map[k];
      if (d.map2) for (var k2 in d.map2) if (Object.prototype.hasOwnProperty.call(d.map2, k2)) MAP[norm(k2)] = d.map2[k2];
      if (d.patterns) PATS = PATS.concat(d.patterns);
      if (d.css) { var st = D.createElement('style'); st.textContent = d.css; (D.head || H).appendChild(st); }
      if (d.phrases) { PHR = PHR.concat(d.phrases); PHR.sort(function (a, b) { return b[0].length - a[0].length; }); }
    },
    t: function (s) { var r = tr(s); return r == null ? phrases(String(s)) : r; },
    set: setLang,
    run: run,
    /* для перекладача: усі рядки сторінки, яких ще немає в словнику */
    collect: function (root) {
      var out = [], seen = {};
      function push(k, v) { v = norm(v); if (v && CYR.test(v) && !seen[v] && tr(v) == null) { seen[v] = 1; out.push([k, v]); } }
      (function c(el) {
        if (el.nodeType !== 1 || (skipEl(el) && el.nodeName !== 'TEXTAREA')) return;
        for (var i = 0; i < ATTRS.length; i++) { var v = el.getAttribute(ATTRS[i]); if (v) push('attr', v); }
        if (el.nodeName === 'TEXTAREA') return;
        if (hasElChild(el) && inlineOnly(el) && CYR.test(el.textContent)) { push('block', el.innerHTML); return; }
        for (var ch = el.firstChild; ch; ch = ch.nextSibling) {
          if (ch.nodeType === 3) push('text', ch.nodeValue); else if (ch.nodeType === 1) c(ch);
        }
      })(root || D.body);
      return out;
    }
  };

  /* перемикач UA / EN: стилі спільні для всіх сторінок */
  var css = '.lang-sw{display:inline-flex;align-items:center;gap:2px;padding:3px;border:1.5px solid var(--line,#D9DED9);border-radius:999px;background:var(--surface,#fff);flex:none}' +
    '.lang-sw a{margin:0;border:0;background:transparent;display:inline-flex;align-items:center;justify-content:center;min-width:34px;height:30px;padding:0 8px;border-radius:999px;font:600 13px/1 var(--f-body,system-ui,sans-serif);letter-spacing:.02em;text-decoration:none;color:var(--muted,#5C6660)}' +
    '.lang-sw a:hover{color:var(--ink,#141C18)}' +
    '.lang-sw a[aria-current="true"]{background:var(--ink,#141C18);color:var(--bg,#fff)}' +
    '.lang-sw.float{position:absolute;top:14px;right:max(16px,env(safe-area-inset-right,0px));z-index:60}' +
    'html.i18n-wait body{opacity:0}';
  D.write('<style id="i18n-css">' + css + '</style>');

  if (lang === 'en') {
    H.lang = 'en';
    H.classList.add('i18n-wait');
    D.write('<script src="' + BASE + 'lang/en-common.js?v=' + VER + '"><\/script>');
    for (var i = 0; i < dicts.length; i++) D.write('<script src="' + BASE + 'lang/en-' + dicts[i] + '.js?v=' + VER + '"><\/script>');
    setTimeout(reveal, 2500);
  }

  function reveal() { H.classList.remove('i18n-wait'); }
  function norm(s) { return String(s).replace(/\s+/g, ' ').trim(); }
  function has(k) { return Object.prototype.hasOwnProperty.call(MAP, k); }
  function tr(s) {
    var n = norm(s);
    if (!n || !CYR.test(n)) return null;
    if (has(n)) return MAP[n];
    for (var i = 0; i < PATS.length; i++) {
      var re = PATS[i][0];
      re.lastIndex = 0;
      if (re.test(n)) { re.lastIndex = 0; return n.replace(re, PATS[i][1]); }
    }
    return list(n);
  }
  /* складені рядки з анкети: «Сайт, Магазин» або «День: Сьогодні · Час: Ранок» */
  function one(s) { return !CYR.test(s) ? s : has(s) ? MAP[s] : null; }
  function list(n) {
    if (n.indexOf('<') > -1 || !/, | · |: /.test(n)) return null;
    var parts = n.split(' · '), out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], m = p.match(/^([^:]+): (.+)$/), head = '';
      if (m && has(m[1])) { head = MAP[m[1]] + ': '; p = m[2]; }
      var vals = p.split(', ');
      for (var j = 0; j < vals.length; j++) { vals[j] = one(vals[j]); if (vals[j] == null) return null; }
      out.push(head + vals.join(', '));
    }
    return out.join(' · ');
  }
  function phrases(s) {
    if (!CYR.test(s)) return s;
    for (var i = 0; i < PHR.length; i++) if (s.indexOf(PHR[i][0]) > -1) s = s.split(PHR[i][0]).join(PHR[i][1]);
    return s;
  }
  function miss(kind, s) { if (misses.length < 500) misses.push([kind, norm(s)]); }

  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1, TEMPLATE: 1 };
  var INLINE = { B: 1, STRONG: 1, I: 1, EM: 1, SMALL: 1, BR: 1, SUP: 1, SUB: 1, U: 1, MARK: 1, SPAN: 1, A: 1, CODE: 1, S: 1, ABBR: 1, TIME: 1, Q: 1, WBR: 1, KBD: 1 };
  var ATTRS = ['placeholder', 'aria-label', 'title', 'alt', 'data-tip', 'label', 'aria-description', 'data-title', 'data-q', 'data-chat-ask', 'data-ask', 'data-msg'];

  function skipEl(el) { return SKIP[el.nodeName] || (el.hasAttribute && (el.hasAttribute('data-i18n-skip') || el.isContentEditable)); }
  function inSkip(n) { var e = n.nodeType === 1 ? n : n.parentElement; return !!(e && e.closest && e.closest('[data-i18n-skip]')); }
  function inlineOnly(el) {
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 1) { if (!INLINE[c.nodeName] || c.hasAttribute('data-i18n-skip') || !inlineOnly(c)) return false; }
      else if (c.nodeType !== 3 && c.nodeType !== 8) return false;
    }
    return true;
  }
  function hasElChild(el) { for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 1) return true; return false; }

  function doAttrs(el) {
    for (var i = 0; i < ATTRS.length; i++) {
      var v = el.getAttribute(ATTRS[i]);
      if (v && CYR.test(v)) { var t = tr(v); if (t != null) el.setAttribute(ATTRS[i], t); else miss('attr', v); }
    }
    if (el.nodeName === 'INPUT' && /^(button|submit|reset)$/i.test(el.type) && CYR.test(el.value)) {
      var tv = tr(el.value); if (tv != null) el.value = tv; else miss('attr', el.value);
    }
    if (el.nodeName === 'A') doHref(el);
  }
  function doHref(a) {
    var h = a.getAttribute('href');
    if (!h || h.indexOf('t.me/') < 0 || h.indexOf('text=') < 0) return;
    var m = h.match(/([?&]text=)([^&#]*)/); if (!m) return;
    var txt; try { txt = decodeURIComponent(m[2].replace(/\+/g, ' ')); } catch (e) { return; }
    if (!CYR.test(txt)) return;
    var out = phrases(txt);
    if (out !== txt) a.setAttribute('href', h.replace(m[0], m[1] + encodeURIComponent(out)));
  }
  var done = typeof WeakMap === 'function' ? new WeakMap() : null;
  function doText(node, live) {
    var v = node.nodeValue;
    if (!v || !CYR.test(v) || (done && done.get(node) === v)) return;
    var p = node.parentNode;
    if (!p || skipEl(p)) return;
    var t = tr(v);
    if (t == null) { miss(live ? 'live' : 'text', v); return; }
    if (p.nodeName === 'OPTION' && !p.hasAttribute('value')) p.setAttribute('value', p.text);
    node.nodeValue = v.match(/^\s*/)[0] + t + v.match(/\s*$/)[0];
    if (done) done.set(node, node.nodeValue);
  }
  /* блок: елемент лише з текстом і рядковими тегами перекладаємо цілим, щоб речення лишалось реченням */
  function walk(el, live) {
    if (el.nodeType !== 1) return;
    if (el.nodeName === 'TEXTAREA') { doAttrs(el); return; }
    if (skipEl(el)) return;
    doAttrs(el);
    if (hasElChild(el) && inlineOnly(el) && CYR.test(el.textContent)) {
      var key = norm(el.innerHTML);
      if (has(key) && (!live || !el.querySelector('[id]'))) {
        el.innerHTML = MAP[key];
        var all = el.getElementsByTagName('*');
        for (var j = 0; j < all.length; j++) doAttrs(all[j]);
        return;
      }
    }
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) doText(c, live);
      else if (c.nodeType === 1) walk(c, live);
    }
  }

  function metaTags() {
    var ms = D.querySelectorAll('meta[name="description"],meta[property^="og:"],meta[name^="twitter:"]');
    for (var i = 0; i < ms.length; i++) {
      var v = ms[i].getAttribute('content');
      if (v && CYR.test(v)) { var t = tr(v); if (t != null) ms[i].setAttribute('content', t); }
    }
    var tt = tr(D.title); if (tt != null) D.title = tt;
    var url = location.origin + location.pathname + '?lang=en';
    var can = D.querySelector('link[rel="canonical"]'); if (can) can.setAttribute('href', url);
    var og = D.querySelector('meta[property="og:url"]'); if (og) og.setAttribute('content', url);
    var ol = D.querySelector('meta[property="og:locale"]'); if (ol) ol.setAttribute('content', 'en_US');
    /* рукописний шрифт Caveat підвантажено лише з українськими літерами: довантажуємо латиницю */
    var cv = D.querySelector('link[href*="family=Caveat"]');
    if (cv) { var l = D.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Caveat:wght@700&display=swap'; D.head.appendChild(l); }
  }

  function wireSwitch() {
    var sw = D.querySelectorAll('.lang-sw a[data-lang]');
    for (var i = 0; i < sw.length; i++) {
      var a = sw[i], l = a.getAttribute('data-lang');
      a.setAttribute('aria-current', l === lang ? 'true' : 'false');
      a.addEventListener('click', function (e) { e.preventDefault(); setLang(this.getAttribute('data-lang')); });
    }
  }
  function setLang(l) {
    l = l === 'en' ? 'en' : 'uk';
    save(l);
    if (l === lang) return;
    var u = new URL(location.href);
    u.searchParams.set('lang', l);
    try { sessionStorage.setItem('i18n_scroll', String(W.scrollY || 0)); } catch (e) {}
    location.assign(u.toString());
  }
  function restoreScroll() {
    try {
      var y = sessionStorage.getItem('i18n_scroll');
      if (y != null) { sessionStorage.removeItem('i18n_scroll'); if (!location.hash) W.scrollTo(0, +y || 0); }
    } catch (e) {}
  }

  function observe() {
    var mo = new MutationObserver(function (recs) {
      for (var i = 0; i < recs.length; i++) {
        var r = recs[i];
        if (r.type === 'childList') {
          for (var j = 0; j < r.addedNodes.length; j++) {
            var n = r.addedNodes[j];
            if (inSkip(n)) continue;
            if (n.nodeType === 3) doText(n, true); else if (n.nodeType === 1) walk(n, true);
          }
        } else if (r.type === 'characterData') { if (!inSkip(r.target)) doText(r.target, true); }
        else if (r.type === 'attributes') {
          if (r.target.nodeName === 'TITLE' || inSkip(r.target)) continue;
          doAttrs(r.target);
        }
      }
    });
    mo.observe(H, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS.concat(['href', 'value']) });
    var oa = W.alert, oc = W.confirm;
    W.alert = function (m) { return oa.call(W, I.t(m)); };
    W.confirm = function (m) { return oc.call(W, I.t(m)); };
  }

  /* Посилання на клієнтського бота з англійської версії: ?start=en, щоб бот одразу говорив англійською.
     Посилання, що вже мають start (номер заявки, код партнера), не чіпаємо. */
  function botLinks() {
    D.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[href*="t.me/chernov_agency_bot"]') : null;
      if (!a) return;
      var h = a.getAttribute('href') || '';
      if (/[?&]start=/.test(h)) return;
      a.setAttribute('href', h.replace(/\/?(#.*)?$/, '') + (h.indexOf('?') > -1 ? '&' : '?') + 'start=en');
    }, true);
  }
  function run() {
    if (ran) return; ran = true;
    if (W.__i18nCollect) I.pre = I.collect();
    if (lang === 'en' && D.body) {
      metaTags();
      walk(D.body, false);
      observe();
      reveal();
      botLinks();
    }
    wireSwitch();
    restoreScroll();
  }
  D.addEventListener('DOMContentLoaded', run);
})();
