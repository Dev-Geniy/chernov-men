/* ШІ-консультант Chernov Agency: віджет чату для сайту.
 * Підключення: <script src="chat.js?v=..." defer></script> після config.js.
 * Відкрити з будь-якої кнопки: <a href="…" data-chat-open data-chat-ask="питання">…</a> або посилання на #chat.
 * ПК: міні-вікно в кутку зі «склом» (напівпрозорий фон, поля щільніші). Телефон: на весь екран.
 * Якщо згорнути вікно, поки консультант думає, воно розгорнеться саме, коли прийде відповідь.
 */
(function(){
  var API = ((window.SITE_CONFIG || {}).API_URL || '').trim();
  if (!API || window.__aiChat) return;
  window.__aiChat = true;
  var OWNER = 'me_evgen_chernov';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function mobile(){ return window.matchMedia('(max-width:560px)').matches; }

  /* ================= стилі ================= */
  var css = [
  /* токени: беруться з сайту, з запасними значеннями */
  '.aic-root,.aic{--c-acc:var(--accent,#2340C8);--c-acc-ink:var(--accent-ink,#fff);--c-acc-soft:var(--accent-soft,#E2E7FB);--c-ink:var(--ink,#141C18);--c-muted:var(--muted,#5C6660);--c-line:var(--line,#D9DED9);--c-surf:var(--surface,#fff);--c-bg:var(--bg,#F3F4F1);--c-sig:var(--signal,#F2C12E);--c-ok:#2BB673;',
    '--glass:rgba(255,255,255,.68);--glass-2:rgba(255,255,255,.92);--glass-line:rgba(255,255,255,.65);--shadow:0 30px 70px -28px rgba(15,25,20,.45),0 2px 10px rgba(15,25,20,.08);font-family:var(--f-body,"Golos Text",system-ui,sans-serif);color:var(--c-ink)}',
  '@supports (background:color-mix(in srgb,red 50%,transparent)){.aic-root,.aic{--glass:color-mix(in srgb,var(--c-surf) 66%,transparent);--glass-2:color-mix(in srgb,var(--c-surf) 93%,transparent)}}',
  '@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .aic-root,:root:not([data-theme="light"]) .aic{--glass-line:rgba(255,255,255,.09);--shadow:0 30px 70px -24px rgba(0,0,0,.75),0 2px 10px rgba(0,0,0,.3)}}',
  ':root[data-theme="dark"] .aic-root,:root[data-theme="dark"] .aic{--glass-line:rgba(255,255,255,.09);--shadow:0 30px 70px -24px rgba(0,0,0,.75),0 2px 10px rgba(0,0,0,.3)}',
  '.aic-root *,.aic *{box-sizing:border-box}',

  /* кнопка в кутку */
  '.aic-root{position:fixed;z-index:54;right:max(22px, env(safe-area-inset-right, 0px));bottom:calc(22px + env(safe-area-inset-bottom, 0px));display:flex;flex-direction:column;align-items:flex-end;gap:12px;pointer-events:none}',
  '.aic-root > *{pointer-events:auto}',
  '.aic-root[hidden]{display:none}',
  '.aic-fab{position:relative;isolation:isolate;width:62px;height:62px;border:0;padding:0;border-radius:50%;cursor:pointer;background:var(--c-surf);box-shadow:var(--shadow);transition:transform .25s cubic-bezier(.3,1.4,.5,1)}',
  '.aic-fab:hover{transform:translateY(-3px) scale(1.04)}',
  '.aic-fab:focus-visible{outline:3px solid var(--c-acc);outline-offset:3px}',
  '.aic-fab::before{content:"";position:absolute;inset:-3px;border-radius:50%;background:conic-gradient(from var(--a,0deg),var(--c-acc),var(--c-sig),var(--c-acc));animation:aicSpin 6s linear infinite;z-index:-1}',
  '.aic-fab::after{content:"";position:absolute;inset:-3px;border-radius:50%;border:2px solid var(--c-acc);opacity:0;animation:aicRing 3.2s ease-out infinite}',
  '.aic-fab .ava{position:absolute;inset:3px;border-radius:50%;background:var(--c-acc) url(img/face.png) center 20%/cover no-repeat;transition:opacity .2s,transform .3s}',
  '.aic-fab .dot{position:absolute;right:2px;bottom:2px;width:14px;height:14px;border-radius:50%;background:var(--c-ok);border:2.5px solid var(--c-surf)}',
  '.aic-fab .shut{position:absolute;inset:3px;border-radius:50%;background:var(--c-surf);display:grid;place-items:center;color:var(--c-ink);opacity:0;transform:rotate(-90deg);transition:opacity .2s,transform .3s}',
  '.aic-fab .shut svg{width:22px;height:22px}',
  '.aic-fab .think{position:absolute;top:-6px;right:-8px;display:flex;gap:3px;padding:6px 7px;border-radius:999px;background:var(--c-acc);box-shadow:0 6px 14px -6px rgba(0,0,0,.4);opacity:0;transform:scale(.6);transition:opacity .2s,transform .2s}',
  '.aic-fab .think i{width:5px;height:5px;border-radius:50%;background:var(--c-acc-ink);animation:aicDot 1s infinite}',
  '.aic-fab .think i:nth-child(2){animation-delay:.15s}.aic-fab .think i:nth-child(3){animation-delay:.3s}',
  '.aic-root.busy:not(.open) .aic-fab .think{opacity:1;transform:none}',
  '.aic-root.open .aic-fab::after{animation:none}',
  '.aic-root.open .aic-fab .ava,.aic-root.open .aic-fab .dot{opacity:0;transform:scale(.6) rotate(40deg)}',
  '.aic-root.open .aic-fab .shut{opacity:1;transform:none}',

  /* міні-вікно-запрошення над кнопкою */
  '.aic-peek{position:relative;width:286px;padding:14px;border-radius:20px 20px 6px 20px;background:var(--glass);-webkit-backdrop-filter:blur(18px) saturate(1.6);backdrop-filter:blur(18px) saturate(1.6);border:1px solid var(--glass-line);box-shadow:var(--shadow);display:grid;gap:10px;transform-origin:bottom right}',
  '.aic-peek[hidden]{display:none}',
  '.aic-peek .ph{display:flex;align-items:center;gap:10px;padding-right:22px}',
  '.aic-peek .ph i{width:30px;height:30px;flex:none;border-radius:50%;background:var(--c-acc) url(img/face.png) center 20%/cover no-repeat}',
  '.aic-peek .ph b{font-size:13.5px;line-height:1.2}.aic-peek .ph small{display:block;font-size:12px;color:var(--c-muted);font-weight:500}',
  '.aic-peek .pt{font-size:14.5px;line-height:1.45;min-height:42px;padding:10px 12px;border-radius:14px 14px 14px 4px;background:var(--glass-2)}',
  '.aic-peek .pt .cur{display:inline-block;width:2px;height:1em;margin-left:1px;vertical-align:-2px;background:var(--c-acc);animation:aicBlink 1s steps(1) infinite}',
  '.aic-peek .pc{display:flex;flex-wrap:wrap;gap:6px}',
  '.aic-peek .pc button{font-family:inherit;font-weight:600;font-size:12.5px;line-height:1.2;padding:7px 11px;border-radius:999px;border:1px solid var(--glass-line);background:var(--glass-2);color:var(--c-ink);cursor:pointer;transition:border-color .2s,color .2s}',
  '.aic-peek .pc button:hover{border-color:var(--c-acc);color:var(--c-acc)}',
  '.aic-peek .pi{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;padding:10px 6px 10px 14px;border-radius:14px;border:1px solid var(--c-line);background:var(--glass-2);color:var(--c-muted);font-family:inherit;font-size:15px;line-height:1.2;cursor:text;text-align:left}',
  '.aic-peek .pi span:last-child{width:30px;height:30px;border-radius:10px;display:grid;place-items:center;background:var(--c-acc);color:var(--c-acc-ink)}',
  '.aic-peek .pi svg{width:16px;height:16px}',
  '.aic-peek .px{position:absolute;top:8px;right:8px;width:26px;height:26px;border:0;border-radius:50%;background:transparent;color:var(--c-muted);cursor:pointer;display:grid;place-items:center}',
  '.aic-peek .px:hover{background:var(--glass-2);color:var(--c-ink)}',
  '.aic-peek .px svg{width:14px;height:14px}',

  /* вікно чату */
  '.aic{position:fixed;z-index:80;right:max(22px, env(safe-area-inset-right, 0px));bottom:calc(98px + env(safe-area-inset-bottom, 0px));width:380px;height:min(600px, calc(100vh - 128px));height:min(600px, calc(100dvh - 128px));margin:0;padding:0;display:flex;flex-direction:column;border-radius:26px;overflow:hidden;',
    'background:var(--glass);-webkit-backdrop-filter:blur(22px) saturate(1.7);backdrop-filter:blur(22px) saturate(1.7);border:1px solid var(--glass-line);box-shadow:var(--shadow);transform-origin:calc(100% - 31px) calc(100% + 45px)}',
  '.aic[hidden]{display:none}',
  '.aic-h{display:flex;align-items:center;gap:12px;padding:14px 12px 12px 16px}',
  '.aic-h .ava{position:relative;width:42px;height:42px;flex:none;border-radius:50%;background:var(--c-acc) url(img/face.png) center 20%/cover no-repeat}',
  '.aic-h .ava i{position:absolute;right:-1px;bottom:-1px;width:12px;height:12px;border-radius:50%;background:var(--c-ok);border:2px solid var(--c-surf)}',
  '.aic-h .tt{flex:1;min-width:0}',
  '.aic-h b{display:block;font:700 15px/1.2 var(--f-display,inherit);letter-spacing:-.01em}',
  '.aic-h small{display:flex;align-items:center;gap:6px;margin-top:3px;font-size:12.5px;color:var(--c-muted)}',
  '.aic-h small .st-dots{display:none;gap:2px}',
  '.aic-h small .st-dots i{width:4px;height:4px;border-radius:50%;background:currentColor;animation:aicDot 1s infinite}',
  '.aic-h small .st-dots i:nth-child(2){animation-delay:.15s}.aic-h small .st-dots i:nth-child(3){animation-delay:.3s}',
  '.aic.busy .aic-h small .st-dots{display:inline-flex}',
  '.aic-hb{width:36px;height:36px;flex:none;border-radius:12px;border:0;background:transparent;color:var(--c-ink);cursor:pointer;display:grid;place-items:center;transition:background .2s}',
  '.aic-hb:hover{background:var(--glass-2)}',
  '.aic-hb svg{width:20px;height:20px}',
  '.aic-log{flex:1;overflow-y:auto;padding:6px 14px 14px;display:flex;flex-direction:column;gap:8px;overscroll-behavior:contain;scrollbar-width:thin;-webkit-mask-image:linear-gradient(to bottom,transparent,#000 14px);mask-image:linear-gradient(to bottom,transparent,#000 14px)}',
  '.aic-m{max-width:85%;padding:10px 14px;border-radius:18px;font-size:14.5px;line-height:1.5;overflow-wrap:anywhere}',
  '.aic-m p{margin:0 0 6px}.aic-m p:last-child{margin:0}',
  '.aic-m ul{margin:4px 0 6px;padding-left:18px}.aic-m li{margin:2px 0}',
  '.aic-m a{color:inherit;text-decoration:underline;text-underline-offset:2px}',
  '.aic-m.ai{align-self:flex-start;background:var(--glass-2);border:1px solid var(--glass-line);border-bottom-left-radius:6px;box-shadow:0 1px 2px rgba(0,0,0,.04)}',
  '.aic-m.me{align-self:flex-end;background:var(--c-acc);color:var(--c-acc-ink);border-bottom-right-radius:6px}',
  '.aic-m.ok{border-color:transparent;background:color-mix(in srgb,var(--c-ok) 18%,var(--glass-2))}',
  '.aic-m.err{border-color:transparent;background:color-mix(in srgb,#E5484D 16%,var(--glass-2))}',
  '.aic-m.typing{padding:12px 14px}',
  '.aic-dots{display:inline-flex;gap:4px}',
  '.aic-dots i{width:7px;height:7px;border-radius:50%;background:var(--c-muted);animation:aicDot 1s infinite}',
  '.aic-dots i:nth-child(2){animation-delay:.15s}.aic-dots i:nth-child(3){animation-delay:.3s}',
  '.aic-chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px 10px}',
  '.aic-chips button{font-family:inherit;font-weight:600;font-size:13px;line-height:1.2;padding:8px 12px;border-radius:999px;border:1px solid var(--glass-line);background:var(--glass-2);color:var(--c-ink);cursor:pointer;text-align:left;transition:border-color .2s,color .2s,transform .2s}',
  '.aic-chips button:hover{border-color:var(--c-acc);color:var(--c-acc);transform:translateY(-1px)}',
  '.aic-f{position:relative;margin:0 12px 6px;display:flex;align-items:flex-end;gap:6px;padding:6px 6px 6px 14px;border-radius:18px;background:var(--glass-2);border:1px solid var(--c-line);transition:border-color .2s,box-shadow .2s}',
  '.aic-f:focus-within{border-color:var(--c-acc);box-shadow:0 0 0 4px var(--c-acc-soft)}',
  '.aic-f textarea{flex:1;min-height:38px;max-height:120px;resize:none;padding:9px 0;border:0;background:transparent;color:var(--c-ink);font-family:inherit;font-size:16px;line-height:1.35;outline:none}',
  '.aic-f textarea::placeholder{color:var(--c-muted)}',
  '.aic-send{width:38px;height:38px;flex:none;border:0;border-radius:13px;background:var(--c-acc);color:var(--c-acc-ink);cursor:pointer;display:grid;place-items:center;transition:transform .2s,opacity .2s}',
  '.aic-send:not(:disabled):hover{transform:scale(1.06)}',
  '.aic-send:disabled{opacity:.35;cursor:default}',
  '.aic-send svg{width:18px;height:18px}',
  '.aic-note{margin:0;padding:2px 16px 12px;font-size:11.5px;line-height:1.4;color:var(--c-muted);text-align:center}',
  '.aic-note a{color:inherit}',
  '.aic-hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}',

  /* телефон: на весь екран */
  '@media (max-width:560px){',
    '.aic-root{right:max(16px, env(safe-area-inset-right, 0px));bottom:calc(16px + env(safe-area-inset-bottom, 0px))}',
    '.aic-fab{width:58px;height:58px}',
    '.aic-peek{width:min(286px, calc(100vw - 32px))}',
    '.aic{inset:0;width:100%;height:100%;height:100dvh;border-radius:0;border:0;transform-origin:calc(100% - 45px) calc(100% - 45px);--glass:color-mix(in srgb,var(--c-bg) 86%,transparent)}',
    '.aic-h{padding-top:calc(12px + env(safe-area-inset-top, 0px));border-bottom:1px solid var(--glass-line)}',
    '.aic-note{padding-bottom:calc(10px + env(safe-area-inset-bottom, 0px))}',
    '.aic-root.open{display:none}',
  '}',
  'html.aic-lock,html.aic-lock body{overflow:hidden}',

  /* анімації */
  '@property --a{syntax:"<angle>";inherits:false;initial-value:0deg}',
  '@keyframes aicSpin{to{--a:360deg}}',
  '@keyframes aicRing{0%{opacity:.55;transform:scale(1)}70%,100%{opacity:0;transform:scale(1.45)}}',
  '@keyframes aicDot{0%,60%,100%{transform:translateY(0);opacity:.45}30%{transform:translateY(-3px);opacity:1}}',
  '@keyframes aicBlink{50%{opacity:0}}',
  '@keyframes aicIn{from{opacity:0;transform:translateY(14px) scale(.92)}to{opacity:1;transform:none}}',
  '@keyframes aicOut{to{opacity:0;transform:translateY(14px) scale(.92)}}',
  '@keyframes aicMsg{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
  '@keyframes aicNudge{0%,100%{transform:none}20%{transform:translateY(-6px) rotate(-6deg)}40%{transform:translateY(0) rotate(4deg)}60%{transform:translateY(-3px) rotate(-2deg)}}',
  '.aic.in,.aic-peek.in{animation:aicIn .32s cubic-bezier(.2,1.2,.4,1) both}',
  '.aic.out,.aic-peek.out{animation:aicOut .2s ease-in both}',
  '.aic-m.new{animation:aicMsg .28s ease-out both}',
  '.aic-fab.nudge{animation:aicNudge .9s ease-in-out}',
  '@media (prefers-reduced-motion:reduce){.aic-fab::before,.aic-fab::after,.aic.in,.aic.out,.aic-peek.in,.aic-peek.out,.aic-m.new,.aic-fab.nudge{animation:none!important}}'
  ].join('');
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  /* ================= розмітка ================= */
  var I = {
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>'
  };
  var root = document.createElement('div'); root.className = 'aic-root'; root.hidden = true;
  root.innerHTML =
    '<div class="aic-peek" hidden role="dialog" aria-label="Запрошення до чату">' +
      '<button type="button" class="px" aria-label="Сховати">' + I.x + '</button>' +
      '<div class="ph"><i aria-hidden="true"></i><div><b>ШІ-консультант</b><small>Chernov Agency · онлайн</small></div></div>' +
      '<div class="pt" aria-live="polite"></div>' +
      '<div class="pc"></div>' +
      '<button type="button" class="pi"><span>Напишіть питання…</span><span>' + I.send + '</span></button>' +
    '</div>' +
    '<button type="button" class="aic-fab" aria-label="Відкрити чат з ШІ-консультантом" aria-expanded="false">' +
      '<span class="ava"></span><span class="dot"></span><span class="shut">' + I.down + '</span>' +
      '<span class="think" aria-hidden="true"><i></i><i></i><i></i></span>' +
    '</button>';
  var box = document.createElement('div');
  box.className = 'aic'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Чат з ШІ-консультантом');
  box.innerHTML =
    '<header class="aic-h"><span class="ava"><i></i></span>' +
      '<div class="tt"><b>ШІ-консультант</b><small><span class="st">онлайн · відповідає за секунди</span><span class="st-dots"><i></i><i></i><i></i></span></small></div>' +
      '<button type="button" class="aic-hb" data-min aria-label="Згорнути чат">' + I.down + '</button></header>' +
    '<div class="aic-log" aria-live="polite" data-i18n-skip></div>' +
    '<div class="aic-chips"></div>' +
    '<form class="aic-f"><input class="aic-hp" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      '<textarea rows="1" maxlength="700" placeholder="Напишіть питання…" aria-label="Ваше питання"></textarea>' +
      '<button type="submit" class="aic-send" aria-label="Надіслати" disabled>' + I.send + '</button></form>' +
    '<p class="aic-note">Відповідає ШІ і може помилятися · <a href="https://t.me/' + OWNER + '" target="_blank" rel="noopener">написати Євгену</a></p>';
  document.body.appendChild(root); document.body.appendChild(box);
  var fab = root.querySelector('.aic-fab'), peek = root.querySelector('.aic-peek'),
      log = box.querySelector('.aic-log'), chips = box.querySelector('.aic-chips'), form = box.querySelector('form'),
      ta = box.querySelector('textarea'), send = box.querySelector('.aic-send'), hp = box.querySelector('.aic-hp'), stTxt = box.querySelector('.st');

  /* ================= стан ================= */
  function ss(k, v){ try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch(e){ return null; } }
  var sid = ss('sid');
  if (!sid){ sid = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); ss('sid', sid); }
  var src = {}; try { src = JSON.parse(ss('src') || 'null') || {}; } catch(e){}
  var msgs = []; try { msgs = JSON.parse(ss('aic_log') || '[]'); } catch(e){}
  var isOpen = false, busy = false, rendered = false;
  /* англійська версія сайту (i18n.js ставить lang="en" ще до завантаження чату) */
  var EN = document.documentElement.lang === 'en';
  var HELLO = EN ? 'Hi! I\'m Evgen Chernov\'s AI consultant. I\'ll tell you about prices and timelines and what fits your business best: a website, CRM, ads or an AI assistant.\n\nWhat would you like to know?'
    : 'Вітаю! Я ШІ-консультант Євгена Чернова. Підкажу ціни й терміни і що підійде саме вашому бізнесу: сайт, CRM, реклама чи ШІ-помічник.\n\nПро що хочете дізнатися?';
  var PEEK = EN ? 'Hi! I\'ll tell you prices and timelines in a minute. What are you interested in?' : 'Привіт! Підкажу ціни й терміни за хвилину. Що вас цікавить?';
  var CHIPS = EN ? ['How much does a website cost?', 'What can the AI assistant do?', 'I need a CRM for leads', 'How does the free audit work?']
    : ['Скільки коштує сайт?', 'Що вміє ШІ-помічник?', 'Потрібна CRM для заявок', 'Як проходить безкоштовний аудит?'];

  /* ================= безпечний Markdown ================= */
  function esc(s){ return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function inline(s){
    return esc(s)
      .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/(^|[\s(])@([A-Za-z0-9_]{5,32})\b/g, '$1<a href="https://t.me/$2" target="_blank" rel="noopener">@$2</a>')
      .replace(/(^|[\s(])((?:chernov\.men|samostroy\.shop|t\.me)\/?[^\s)<]*)/g, function(m, p, u){ var c = u.replace(/[.,]$/, ''); return p + '<a href="https://' + c + '" target="_blank" rel="noopener">' + c + '</a>' + u.slice(c.length); });
  }
  function md(text){
    var out = [], list = [];
    function flush(){ if (list.length){ out.push('<ul>' + list.join('') + '</ul>'); list = []; } }
    String(text).split('\n').forEach(function(l){
      var t = l.trim();
      if (/^[-*•]\s+/.test(t)){ list.push('<li>' + inline(t.replace(/^[-*•]\s+/, '')) + '</li>'); return; }
      flush();
      if (t) out.push('<p>' + inline(t) + '</p>');
    });
    flush();
    return out.join('');
  }

  /* ================= повідомлення ================= */
  function bubble(role, text, kind, anim){
    var d = document.createElement('div');
    d.className = 'aic-m ' + (role === 'me' ? 'me' : 'ai') + (kind ? ' ' + kind : '') + (anim ? ' new' : '');
    if (role === 'me') d.textContent = text; else d.innerHTML = md(text);
    log.appendChild(d); log.scrollTop = log.scrollHeight;
    return d;
  }
  function chipsFill(){
    chips.textContent = '';
    if (msgs.length) return;
    CHIPS.forEach(function(c){
      var b = document.createElement('button'); b.type = 'button'; b.textContent = c;
      b.addEventListener('click', function(){ ask(c); });
      chips.appendChild(b);
    });
  }
  function render(){
    log.textContent = '';
    bubble('ai', HELLO);
    msgs.forEach(function(m){ bubble(m.r, m.t, m.k); });
    if (busy) showTyping();
    chipsFill(); rendered = true;
  }
  function save(){ ss('aic_log', JSON.stringify(msgs.slice(-30))); }
  var typingEl = null;
  function showTyping(){
    if (typingEl) typingEl.remove();
    typingEl = document.createElement('div'); typingEl.className = 'aic-m ai typing new';
    typingEl.innerHTML = '<span class="aic-dots" aria-label="' + (EN ? 'The consultant is typing' : 'Консультант друкує') + '"><i></i><i></i><i></i></span>';
    log.appendChild(typingEl); log.scrollTop = log.scrollHeight;
  }
  function setBusy(v){
    busy = v;
    root.classList.toggle('busy', v); box.classList.toggle('busy', v);
    stTxt.textContent = v ? (EN ? 'typing' : 'друкує') : (EN ? 'online · replies in seconds' : 'онлайн · відповідає за секунди');
    if (!v && typingEl){ typingEl.remove(); typingEl = null; }
  }

  /* ================= відкриття і згортання ================= */
  function anim(el, cls, done){
    if (reduce){ done && done(); return; }
    el.classList.remove('in', 'out'); void el.offsetWidth; el.classList.add(cls);
    var fin = function(){ el.removeEventListener('animationend', fin); el.classList.remove(cls); done && done(); };
    el.addEventListener('animationend', fin);
  }
  function open(focus){
    hidePeek(true);
    ss('aic_tip', '1');
    if (isOpen){ if (focus !== false) ta.focus(); return; }
    isOpen = true; ss('aic_open', '1');
    if (!rendered) render();
    box.hidden = false; anim(box, 'in');
    root.classList.add('open'); fab.setAttribute('aria-expanded', 'true'); fab.setAttribute('aria-label', 'Згорнути чат');
    if (mobile()) document.documentElement.classList.add('aic-lock');
    log.scrollTop = log.scrollHeight;
    if (focus !== false && !mobile()) setTimeout(function(){ ta.focus(); }, 80);
    if (window.__track) window.__track('chat_open', {}, 'chat_open');
  }
  function minimize(){
    if (!isOpen) return;
    isOpen = false; ss('aic_open', null);
    root.classList.remove('open'); fab.setAttribute('aria-expanded', 'false'); fab.setAttribute('aria-label', 'Відкрити чат з ШІ-консультантом');
    document.documentElement.classList.remove('aic-lock');
    anim(box, 'out', function(){ if (!isOpen) box.hidden = true; });
    if (reduce) box.hidden = true;
    fab.focus({ preventScroll: true });
  }
  fab.addEventListener('click', function(){ isOpen ? minimize() : open(); });
  box.querySelector('[data-min]').addEventListener('click', minimize);
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && isOpen) minimize(); });
  document.addEventListener('click', function(e){
    var a = e.target.closest('[data-chat-open], a[href="#chat"]');
    if (!a) return;
    e.preventDefault();
    var q = a.getAttribute('data-chat-ask');
    open();
    if (q && !msgs.length && !busy) ask(q);
  });

  /* ================= надсилання ================= */
  function ask(text){
    text = String(text || '').trim().slice(0, 700);
    if (!text || busy) return;
    if (!isOpen) open(false);
    chips.textContent = '';
    msgs.push({ r: 'me', t: text }); save(); bubble('me', text, '', true);
    ta.value = ''; grow(); send.disabled = true;
    setBusy(true); showTyping();
    var body = JSON.stringify({ type: 'chat', sid: sid, text: text, page: location.pathname, ref: src.ref || '', us: src.us || '', hp: hp.value, pref: window.__pref ? window.__pref() : '', lang: EN ? 'en' : 'uk' });
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function(){ if (ctrl) ctrl.abort(); }, 45000);
    fetch(API, { method: 'POST', body: body, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: ctrl ? ctrl.signal : undefined })
      .then(function(r){ return r.json(); })
      .then(function(j){
        var reply = j && j.reply;
        if (!reply) throw new Error(j && j.error || 'empty');
        setBusy(false);
        var kind = j.lead ? 'ok' : '';
        msgs.push({ r: 'ai', t: reply, k: kind }); save();
        if (!isOpen){ open(false); fab.classList.remove('nudge'); void fab.offsetWidth; fab.classList.add('nudge'); }
        bubble('ai', reply, kind, true);
        if (j.lead && window.__track) window.__track('lead', {}, 'lead');
      })
      .catch(function(){
        setBusy(false);
        if (!isOpen) open(false);
        bubble('ai', (EN ? 'Couldn\'t get a reply. Try again or message Evgen on Telegram: @' : 'Не вдалося отримати відповідь. Спробуйте ще раз або напишіть Євгену в Telegram: @') + OWNER, 'err', true);
      })
      .then(function(){ clearTimeout(timer); send.disabled = !ta.value.trim(); if (isOpen && !mobile()) ta.focus(); });
  }
  function grow(){ ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 120) + 'px'; }
  ta.addEventListener('input', function(){ grow(); send.disabled = busy || !ta.value.trim(); });
  ta.addEventListener('keydown', function(e){
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing){ e.preventDefault(); ask(ta.value); }
  });
  form.addEventListener('submit', function(e){ e.preventDefault(); ask(ta.value); });

  /* ================= міні-вікно-запрошення ================= */
  var peekTimer = null;
  function showPeek(){
    if (isOpen || msgs.length || ss('aic_tip') || document.querySelector('.ob:not([hidden])')) return;
    ss('aic_tip', '1');
    var pt = peek.querySelector('.pt'), pc = peek.querySelector('.pc');
    pc.textContent = '';
    CHIPS.slice(0, 2).forEach(function(c){
      var b = document.createElement('button'); b.type = 'button'; b.textContent = c;
      b.addEventListener('click', function(){ open(false); ask(c); });
      pc.appendChild(b);
    });
    peek.hidden = false; anim(peek, 'in');
    if (reduce){ pt.textContent = PEEK; return; }
    pt.innerHTML = '<span class="aic-dots"><i></i><i></i><i></i></span>';
    setTimeout(function(){
      var i = 0; pt.innerHTML = '<span class="tx"></span><span class="cur"></span>';
      var tx = pt.querySelector('.tx');
      (function type(){ if (peek.hidden) return; tx.textContent = PEEK.slice(0, ++i); if (i < PEEK.length) peekTimer = setTimeout(type, 24); else setTimeout(function(){ var c = pt.querySelector('.cur'); if (c) c.remove(); }, 1600); })();
    }, 900);
  }
  function hidePeek(now){
    clearTimeout(peekTimer);
    if (peek.hidden) return;
    if (now || reduce){ peek.hidden = true; return; }
    anim(peek, 'out', function(){ peek.hidden = true; });
  }
  peek.querySelector('.px').addEventListener('click', function(){ hidePeek(); });
  peek.querySelector('.pi').addEventListener('click', function(){ open(); });

  /* ================= показ кнопки ================= */
  function consentOpen(){ var c = document.querySelector('.consent'); return !!(c && !c.hidden && c.offsetParent !== null); }
  function start(){
    if (consentOpen()){ setTimeout(start, 1500); return; }
    root.hidden = false;
    if (ss('aic_open') && !mobile()) open(false);
    else if (!ss('aic_tip') && !msgs.length) setTimeout(showPeek, mobile() ? 12000 : 7000);
  }
  setTimeout(start, 1000);

  /* ================= посилання з #chat ================= */
  function fromHash(){
    if (location.hash !== '#chat') return;
    try { history.replaceState(null, '', location.pathname + location.search); } catch(e){}
    open();
  }
  window.addEventListener('hashchange', fromHash);
  setTimeout(fromHash, 1100);
})();