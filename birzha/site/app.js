/* Биржа заданий — сайт для пользователей */
(function () {
  'use strict';
  const S = { cfg: null, me: null, tasks: null, cat: 'Все' };
  const $ = (sel, el) => (el || document).querySelector(sel);
  const page = $('#page'), side = $('#side'), wrap = $('#wrap');

  const STATUS = {
    started: ['Начато', 'blue'], pending: ['На проверке', 'amber'], approved: ['Выполнено ✓', 'green'],
    rejected: ['Отклонено', 'red'], rework: ['Нужно доработать', 'red']
  };
  const TYPES = { task: 'Задание', ref: 'За друга', bonus: 'Ежедневный бонус', withdraw: 'Вывод', adjust: 'Корректировка' };
  const WD = { pending: ['В обработке', 'amber'], paid: ['Выплачено', 'green'], rejected: ['Отклонено', 'red'] };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function money(n, sign) {
    const v = Math.round((Number(n) || 0) * 100) / 100;
    const s = Math.abs(v).toLocaleString('ru-RU', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
    return (sign && v > 0 ? '+' : v < 0 ? '−' : '') + s + ' ' + ((S.cfg && S.cfg.currency) || '₴');
  }
  function date(s) { return s ? s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4) : ''; }
  function badge(map, key) { const b = map[key]; return b ? `<span class="badge ${b[1]}">${b[0]}</span>` : ''; }
  function holdText(d) { return d > 0 ? `Зачисление через ${d} дн.` : 'Зачисление сразу'; }

  let toastT;
  function toast(msg, err) {
    let t = $('.toast');
    if (!t) { t = document.createElement('div'); document.body.appendChild(t); }
    t.className = 'toast' + (err ? ' err' : '');
    t.textContent = msg;
    clearTimeout(toastT);
    toastT = setTimeout(() => t.remove(), 3500);
  }

  async function api(action, data) {
    const body = Object.assign({ action, token: localStorage.getItem('token') || '' }, data || {});
    let j;
    try {
      const r = await fetch(window.API_URL, { method: 'POST', body: JSON.stringify(body) });
      j = await r.json();
    } catch (e) { throw new Error('Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.'); }
    if (!j.ok) {
      if (String(j.error).indexOf('AUTH:') === 0) {
        localStorage.removeItem('token'); S.me = null;
        location.hash = '#/login';
        throw new Error(j.error.slice(5).trim());
      }
      throw new Error(j.error);
    }
    return j.data;
  }

  function busy(btn, on) {
    if (!btn) return;
    if (on) { btn.dataset.t = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spin" style="width:18px;height:18px;border-width:2px"></span>'; }
    else { btn.disabled = false; if (btn.dataset.t) btn.innerHTML = btn.dataset.t; }
  }
  const loader = () => '<div class="loader"><div class="spin"></div></div>';

  /* ---------- оболочка ---------- */
  function shell() {
    const logged = !!S.me;
    const h = location.hash.replace(/^#\/?/, '').split('/')[0] || '';
    const links = logged
      ? [['', 'Задания', '📋'], ['history', 'История', '🧾'], ['ref', 'Друзья', '👥'], ['withdraw', 'Вывод', '💳'], ['profile', 'Профиль', '👤']]
      : [['', 'Главная', '🏠'], ['login', 'Вход', '🔑'], ['register', 'Регистрация', '✨']];
    if (logged && S.me.role === 'admin') links.push(['admin', 'Админка', '⚙️']);
    const href = k => k === 'admin' ? 'admin.html' : '#/' + k;
    const on = k => (k === h || (k === '' && h === 'task')) ? 'on' : '';
    $('#nav').innerHTML = links.map(l => `<a class="${on(l[0])}" href="${href(l[0])}">${l[1]}</a>`).join('');
    $('#bnav').innerHTML = links.filter(l => l[0] !== 'admin').map(l => `<a class="${on(l[0])}" href="${href(l[0])}"><span>${l[2]}</span>${l[1]}</a>`).join('');
    $('#topBal').textContent = logged ? money(S.me.balance) : '';
    wrap.classList.toggle('full', !logged);
    side.innerHTML = logged ? sideHtml() : '';
    if (logged) bindSide();
  }

  function sideHtml() {
    const m = S.me, b = m.bonus;
    const days = b.days.map((d, i) => {
      const done = b.canClaim ? i < b.streak % b.days.length : i <= b.dayIndex;
      const now = b.canClaim && i === b.dayIndex;
      return `<div class="day ${done ? 'done' : ''} ${now ? 'now' : ''}">Д${i + 1}<b>${String(d).replace('.', ',')}</b></div>`;
    }).join('');
    const link = refLink();
    return `
    <div class="card bal-card">
      <div>
        <div class="bal-label">Ваш баланс</div>
        <div class="bal-big">${money(m.balance)}</div>
        <div class="bal-hold">${m.hold > 0 ? `В ожидании: <b>${money(m.hold)}</b>` : 'Доступно к выводу'}</div>
      </div>
      <a class="btn green block" href="#/withdraw" style="max-width:180px">Вывести</a>
    </div>
    <div class="card bonus-card ${b.canClaim ? '' : 'claimed'}">
      <h3>🎁 Бонус за вход</h3>
      <div class="muted small">Заходите каждый день — бонус растёт</div>
      <div class="days">${days}</div>
      ${b.canClaim
        ? `<button class="btn green block" id="claim">Забрать ${money(b.amount)}</button>`
        : `<button class="btn light block" disabled>Получено сегодня ✓</button>`}
    </div>
    <div class="card ref-card">
      <h3>👥 Приглашайте друзей</h3>
      <div class="muted small" style="margin-bottom:10px">${S.cfg.maxRef > 0 ? `До <b style="color:var(--green)">${money(S.cfg.maxRef)}</b> за каждое задание друга` : 'Получайте деньги за задания друзей'}</div>
      <div class="copy"><input class="input" readonly value="${esc(link)}"><button class="btn sm" data-copy="${esc(link)}">Копировать</button></div>
    </div>`;
  }

  function bindSide() {
    const c = $('#claim');
    if (c) c.onclick = async () => {
      busy(c, true);
      try {
        const r = await api('bonus');
        toast(r.amount > 0 ? `+${money(r.amount)} на баланс! День ${r.streak} 🔥` : 'Бонус отмечен');
        await loadMe(); shell();
      } catch (e) { toast(e.message, true); busy(c, false); }
    };
  }

  function refLink() {
    return S.me ? location.origin + location.pathname.replace(/[^/]*$/, '') + '?ref=' + S.me.refCode : '';
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-copy]');
    if (!b) return;
    const txt = b.dataset.copy;
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(
      () => toast('Ссылка скопирована'),
      () => { const i = b.previousElementSibling; if (i) { i.select(); document.execCommand('copy'); toast('Ссылка скопирована'); } });
  });

  async function loadMe() { S.me = await api('me'); }

  /* ---------- лендинг ---------- */
  function landing() {
    const c = S.cfg;
    const max = c.top.reduce((m, t) => Math.max(m, t.reward), 0);
    const cards = c.top.map(t => `
      <a class="card task" href="#/register">
        <div class="task-head"><div class="ico">${esc(t.logo || '⭐')}</div>
          <div><div class="task-title">${esc(t.title)}</div><div class="muted small">${esc(t.category)}</div></div></div>
        <div class="task-short">${esc(t.short)}</div>
        <div class="task-foot"><div class="reward">+${money(t.reward)}</div><span class="badge ${t.holdDays > 0 ? '' : 'green'}">${t.holdDays > 0 ? '⏱ ' + t.holdDays + ' дн.' : '⚡ сразу'}</span></div>
      </a>`).join('');
    page.innerHTML = `
      <section class="hero">
        <h1>Выполняйте простые задания —<br><span>получайте деньги</span></h1>
        <p>Регистрации, опросы, оформление карт. Вы сразу видите, сколько получите за каждое задание.${max ? ` До <b style="color:var(--green)">${money(max)}</b> за одно задание.` : ''}</p>
        ${c.regOpen ? '<a class="btn green big" href="#/register">Начать зарабатывать</a>' : ''}
        <div style="margin-top:12px"><a href="#/login">У меня уже есть аккаунт</a></div>
      </section>
      ${cards ? `<h2 style="margin-top:20px">Задания сейчас</h2><div class="tasks">${cards}</div>` : ''}
      <h2 style="margin-top:34px">Как это работает</h2>
      <div class="how">
        <div class="card"><div class="n">1️⃣</div><h3>Выберите задание</h3><div class="muted">Сумма вознаграждения написана крупно — никаких процентов и сложных условий.</div></div>
        <div class="card"><div class="n">2️⃣</div><h3>Выполните и пришлите скриншот</h3><div class="muted">Перейдите по кнопке, выполните шаги и загрузите один скриншот как подтверждение.</div></div>
        <div class="card"><div class="n">3️⃣</div><h3>Получите деньги</h3><div class="muted">После проверки сумма зачисляется на баланс. Выводите на карту или кошелёк.</div></div>
      </div>
      <div class="grid2" style="margin-top:14px">
        <div class="card"><h3>🎁 Бонус каждый день</h3><div class="muted">Заходите ежедневно и забирайте бонус — чем длиннее серия, тем больше: ${c.bonusDays.map(d => money(d)).join(' → ')}.</div></div>
        <div class="card"><h3>👥 Деньги за друзей</h3><div class="muted">Приглашайте друзей по своей ссылке и получайте ${c.maxRef > 0 ? 'до <b>' + money(c.maxRef) + '</b>' : 'деньги'} за каждое выполненное ими задание. У друга ничего не удерживается.</div></div>
      </div>
      <h2 style="margin-top:34px">Вопросы</h2>
      <div class="card faq">
        <details><summary>Это бесплатно?</summary><p class="muted">Да. Вы ничего не платите — компании-партнёры платят за новых клиентов, и часть этих денег получаете вы.</p></details>
        <details><summary>Что значит «зачисление через N дней»?</summary><p class="muted">Некоторые партнёры подтверждают выполнение не сразу. Деньги видны в разделе «В ожидании» и автоматически становятся доступными через указанный срок.</p></details>
        <details><summary>Как вывести деньги?</summary><p class="muted">Минимальная сумма вывода — ${money(c.minWithdraw)}. Способы: ${c.methods.map(esc).join(', ')}.</p></details>
        <details><summary>Можно ли делать задание повторно?</summary><p class="muted">Нет, каждое задание выполняется один раз на человека. Несколько аккаунтов одного человека блокируются.</p></details>
      </div>
      <div class="foot">${esc(c.siteName)}${c.support ? ' · Поддержка: ' + esc(c.support) : ''}</div>`;
  }

  /* ---------- вход и регистрация ---------- */
  function authPage(isReg) {
    if (isReg && !S.cfg.regOpen) { page.innerHTML = '<div class="card auth center">Регистрация временно закрыта.</div>'; return; }
    const ref = localStorage.getItem('ref');
    page.innerHTML = `
      <form class="card auth" id="af">
        <h1>${isReg ? 'Регистрация' : 'Вход'}</h1>
        ${isReg && ref ? '<div class="notice green small" style="margin-bottom:14px">Вас пригласил друг — добро пожаловать! 👋</div>' : ''}
        ${isReg ? '<div class="field"><label>Имя</label><input class="input" name="name" maxlength="40" placeholder="Как к вам обращаться"></div>' : ''}
        <div class="field"><label>E-mail</label><input class="input" name="email" type="email" required autocomplete="email"></div>
        <div class="field"><label>Пароль</label><input class="input" name="password" type="password" required minlength="6" autocomplete="${isReg ? 'new-password' : 'current-password'}"></div>
        <input class="trap" name="website" tabindex="-1" autocomplete="off">
        ${isReg ? '<label class="small muted" style="display:flex;gap:8px;margin-bottom:14px"><input type="checkbox" required> Мне есть 18 лет, я буду использовать только один аккаунт</label>' : ''}
        <button class="btn green block big">${isReg ? 'Создать аккаунт' : 'Войти'}</button>
        <p class="center small">${isReg ? 'Уже есть аккаунт? <a href="#/login">Войти</a>' : 'Нет аккаунта? <a href="#/register">Зарегистрироваться</a>'}</p>
      </form>`;
    $('#af').onsubmit = async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      if (isReg) f.ref = ref || '';
      const btn = e.target.querySelector('button.btn');
      busy(btn, true);
      try {
        const r = await api(isReg ? 'register' : 'login', f);
        localStorage.setItem('token', r.token);
        await loadMe();
        toast(isReg ? 'Аккаунт создан! Выбирайте первое задание 🚀' : 'С возвращением!');
        location.hash = '#/';
      } catch (err) { toast(err.message, true); busy(btn, false); }
    };
  }

  /* ---------- задания ---------- */
  async function tasksPage() {
    page.innerHTML = loader();
    S.tasks = await api('tasks');
    renderTasks();
  }
  function renderTasks() {
    const cats = ['Все'].concat(S.cfg.categories.filter(c => S.tasks.some(t => t.category === c)));
    const list = S.tasks.filter(t => S.cat === 'Все' || t.category === S.cat)
      .sort((a, b) => (a.status === 'approved') - (b.status === 'approved'));
    const avail = S.tasks.filter(t => !t.status || t.status === 'started' || t.status === 'rework');
    const sum = avail.reduce((a, t) => a + t.reward, 0);
    page.innerHTML = `
      <h1>Задания</h1>
      ${sum > 0 ? `<p class="muted" style="margin-top:-4px">Доступно заданий на <b style="color:var(--green)">${money(sum)}</b></p>` : ''}
      ${S.me.pending ? `<div class="notice amber" style="margin-bottom:14px">На проверке: ${S.me.pending}. Обычно проверяем в течение суток.</div>` : ''}
      ${cats.length > 2 ? `<div class="chips">${cats.map(c => `<button class="chip ${c === S.cat ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
      <div class="tasks">${list.map(taskCard).join('') || '<div class="card muted">Скоро здесь появятся новые задания.</div>'}</div>`;
    page.querySelectorAll('[data-cat]').forEach(b => { b.onclick = () => { S.cat = b.dataset.cat; renderTasks(); }; });
  }
  function taskCard(t) {
    const tag = t.status ? badge(STATUS, t.status) : t.badge ? `<span class="badge dark">${esc(t.badge)}</span>` : '';
    return `
      <a class="card task ${t.status === 'approved' ? 'done' : ''}" href="#/task/${esc(t.id)}">
        <div class="task-head"><div class="ico">${esc(t.logo || '⭐')}</div>
          <div><div class="task-title">${esc(t.title)}</div><div class="muted small">${esc(t.category)}</div></div></div>
        ${tag ? `<div>${tag}</div>` : ''}
        <div class="task-short">${esc(t.short)}</div>
        <div class="task-foot"><div class="reward">+${money(t.reward)}</div><span class="badge ${t.holdDays > 0 ? '' : 'green'}">${t.holdDays > 0 ? '⏱ ' + t.holdDays + ' дн.' : '⚡ сразу'}</span></div>
      </a>`;
  }

  async function taskPage(id) {
    page.innerHTML = loader();
    const t = await api('task', { id });
    const st = t.status;
    const steps = String(t.steps || '').split('\n').map(s => s.trim()).filter(Boolean);
    const canSubmit = st === 'started' || st === 'rework';
    let state = '';
    if (st === 'pending') state = '<div class="notice amber">⏳ Скриншот отправлен и ждёт проверки. Обычно это занимает до суток.</div>';
    if (st === 'approved') state = `<div class="notice green">✅ Задание выполнено! ${money(t.reward)} ${t.holdDays > 0 ? 'зачислены в ожидание и станут доступны через ' + t.holdDays + ' дн.' : 'зачислены на баланс.'}</div>`;
    if (st === 'rejected') state = `<div class="notice red">❌ Отчёт отклонён.${t.comment ? ' Причина: ' + esc(t.comment) : ''}</div>`;
    if (st === 'rework') state = `<div class="notice red">✍️ Нужно доработать: ${esc(t.comment || 'загрузите другой скриншот')}</div>`;
    page.innerHTML = `
      <a class="back" href="#/">← Все задания</a>
      <div class="card">
        <div class="task-hero">
          <div class="ico">${esc(t.logo || '⭐')}</div>
          <div><h1 style="margin:0">${esc(t.title)}</h1><div class="muted">${esc(t.short)}</div></div>
          <div class="reward">+${money(t.reward)}<small>${holdText(t.holdDays)}</small></div>
        </div>
        ${state ? '<div style="margin-top:16px">' + state + '</div>' : ''}
      </div>
      ${steps.length ? `<div class="card" style="margin-top:14px"><h2>Что нужно сделать</h2><ol class="steps">${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>` : ''}
      ${st !== 'approved' && st !== 'rejected' && st !== 'pending' ? `
      <div class="card" style="margin-top:14px;display:grid;gap:22px">
        <div class="stage">
          <div class="stage-n">1</div>
          <div style="flex:1"><h3>Выполните задание</h3>
            <div class="muted small" style="margin-bottom:10px">Откроется страница партнёра в новой вкладке. Регистрируйтесь только по этой кнопке — иначе выполнение не засчитается.</div>
            <button class="btn green big" id="goBtn">Перейти к выполнению →</button></div>
        </div>
        <div class="stage ${canSubmit ? '' : 'off'}">
          <div class="stage-n">2</div>
          <div style="flex:1"><h3>Загрузите скриншот</h3>
            <div class="muted small" style="margin-bottom:10px">Один скриншот, на котором видно, что задание выполнено (например, личный кабинет после регистрации).</div>
            <label class="drop" id="drop"><input type="file" accept="image/*" id="file" hidden ${canSubmit ? '' : 'disabled'}><span id="dropTxt">📷 Нажмите, чтобы выбрать скриншот</span></label>
            <div class="field" style="margin-top:12px"><label>Комментарий (необязательно)</label><input class="input" id="note" maxlength="300" placeholder="Например, e-mail, на который регистрировались" ${canSubmit ? '' : 'disabled'}></div>
            <button class="btn block big" id="sendBtn" ${canSubmit ? '' : 'disabled'}>Отправить на проверку</button></div>
        </div>
      </div>` : ''}`;

    const go = $('#goBtn');
    if (go) go.onclick = async () => {
      const w = window.open('', '_blank');
      busy(go, true);
      try {
        const r = await api('click', { id });
        const base = r.transitUrl || window.TRANSIT_URL || 'go.html';
        const url = base + (base.indexOf('?') >= 0 ? '&' : '?') + 'c=' + encodeURIComponent(r.code);
        if (w) w.location.href = url; else location.href = url;
        if (!canSubmit) taskPage(id); else busy(go, false);
      } catch (e) { if (w) w.close(); toast(e.message, true); busy(go, false); }
    };
    let image = '';
    const file = $('#file');
    if (file) file.onchange = async () => {
      if (!file.files[0]) return;
      try {
        image = await compress(file.files[0]);
        $('#dropTxt').innerHTML = `<img src="${image}" alt="">`;
      } catch (e) { toast(e.message, true); }
    };
    const send = $('#sendBtn');
    if (send) send.onclick = async () => {
      if (!image) { toast('Сначала выберите скриншот', true); return; }
      busy(send, true);
      try {
        await api('submit', { id, image, note: $('#note').value });
        toast('Отправлено на проверку ✅');
        await loadMe(); shell(); taskPage(id);
      } catch (e) { toast(e.message, true); busy(send, false); }
    };
  }

  function compress(fileObj) {
    return new Promise((res, rej) => {
      if (!/^image\//.test(fileObj.type)) { rej(new Error('Нужен файл изображения')); return; }
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1600 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        const g = c.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        res(c.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => rej(new Error('Не удалось открыть изображение'));
      img.src = URL.createObjectURL(fileObj);
    });
  }

  /* ---------- история ---------- */
  async function historyPage() {
    page.innerHTML = loader();
    const h = await api('history');
    const led = h.ledger.map(l => {
      const cls = l.status === 'cancelled' ? 'off' : l.amount < 0 ? 'minus' : 'plus';
      const st = l.status === 'hold' ? `<span class="badge amber">ожидание до ${date(l.releaseAt)}</span>` : l.status === 'cancelled' ? '<span class="badge red">отменено</span>' : '';
      return `<div class="row"><div><b>${TYPES[l.type] || l.type}</b> ${st}<div class="muted small">${esc(l.comment)} · ${date(l.date)}</div></div><div class="amt ${cls}">${money(l.amount, true)}</div></div>`;
    }).join('');
    const subs = h.subs.map(s => `<div class="row"><div><b>${esc(s.title)}</b> ${badge(STATUS, s.status)}<div class="muted small">${date(s.date)}${s.comment ? ' · ' + esc(s.comment) : ''}</div></div>
      ${s.status === 'rework' || s.status === 'started' ? `<a class="btn sm" href="#/task/${esc(s.taskId)}">Открыть</a>` : `<div class="amt">${money(s.reward)}</div>`}</div>`).join('');
    page.innerHTML = `
      <h1>История</h1>
      <div class="grid2" style="margin-bottom:14px">
        <div class="stat"><span class="muted small">Заработано на заданиях</span><b style="color:var(--green)">${money(S.me.earned)}</b></div>
        <div class="stat"><span class="muted small">Заработано на друзьях</span><b style="color:var(--green)">${money(S.me.refEarned)}</b></div>
      </div>
      <div class="card"><h2>Мои задания</h2><div class="rows">${subs || '<div class="muted">Вы ещё не брали задания.</div>'}</div></div>
      <div class="card" style="margin-top:14px"><h2>Начисления и списания</h2><div class="rows">${led || '<div class="muted">Пока пусто.</div>'}</div></div>`;
  }

  /* ---------- друзья ---------- */
  async function refPage() {
    page.innerHTML = loader();
    const r = await api('refs');
    const link = refLink();
    page.innerHTML = `
      <h1>Приглашайте друзей</h1>
      <div class="card">
        <p style="margin-top:0;font-size:18px">Друг регистрируется по вашей ссылке и выполняет задания — <b>вы получаете деньги за каждое его задание</b>. У друга ничего не удерживается.</p>
        <div class="copy"><input class="input" readonly value="${esc(link)}"><button class="btn green" data-copy="${esc(link)}">Копировать</button></div>
        <div class="grid2" style="margin-top:16px">
          <div class="stat"><span class="muted small">Друзей</span><b>${r.friends.length}</b></div>
          <div class="stat"><span class="muted small">Заработано на друзьях</span><b style="color:var(--green)">${money(r.refEarned)}</b></div>
        </div>
      </div>
      ${r.tasks.length ? `<div class="card" style="margin-top:14px"><h2>Сколько вы получите</h2><div class="muted small" style="margin-bottom:6px">Когда друг выполнит задание, вам начислится:</div>
        <div class="rows">${r.tasks.map(t => `<div class="row"><div>${esc(t.logo || '⭐')} ${esc(t.title)}</div><div class="amt plus">+${money(t.refReward)}</div></div>`).join('')}</div></div>` : ''}
      <div class="card" style="margin-top:14px"><h2>Ваши друзья</h2><div class="rows">
        ${r.friends.map(f => `<div class="row"><div><b>${esc(f.name || f.email)}</b><div class="muted small">${esc(f.email)} · с ${date(f.date)} · заданий: ${f.tasks}</div></div><div class="amt plus">${money(f.earned)}</div></div>`).join('') || '<div class="muted">Пока никого. Отправьте ссылку друзьям в мессенджере!</div>'}
      </div></div>`;
  }

  /* ---------- вывод ---------- */
  async function withdrawPage() {
    page.innerHTML = loader();
    const [h] = await Promise.all([api('history'), loadMe()]);
    shell();
    const c = S.cfg, m = S.me;
    page.innerHTML = `
      <h1>Вывод денег</h1>
      <div class="card">
        <div class="bal-label">Доступно к выводу</div>
        <div class="bal-big">${money(m.balance)}</div>
        ${m.hold > 0 ? `<div class="bal-hold">Ещё <b>${money(m.hold)}</b> в ожидании — станут доступны автоматически</div>` : ''}
        ${m.balance < c.minWithdraw ? `<div class="notice blue" style="margin:10px 0 16px">Минимальная сумма вывода — ${money(c.minWithdraw)}. Осталось заработать ${money(c.minWithdraw - m.balance)}.</div>` : ''}
        <form id="wf" style="margin-top:14px">
          <div class="field"><label>Способ</label><select class="input" name="method">${c.methods.map(x => `<option>${esc(x)}</option>`).join('')}</select></div>
          <div class="field"><label>Реквизиты</label><input class="input" name="details" required maxlength="200" placeholder="Номер карты, e-mail PayPal или адрес кошелька"></div>
          <div class="field"><label>Сумма</label><input class="input" name="amount" type="number" step="0.01" min="${c.minWithdraw}" max="${m.balance}" value="${m.balance >= c.minWithdraw ? m.balance : ''}" required></div>
          <button class="btn green block big" ${m.balance < c.minWithdraw ? 'disabled' : ''}>Заказать выплату</button>
        </form>
      </div>
      <div class="card" style="margin-top:14px"><h2>Мои заявки</h2><div class="rows">
        ${h.wds.map(w => `<div class="row"><div><b>${money(w.amount)}</b> ${badge(WD, w.status)}<div class="muted small">${esc(w.method)} · ${date(w.date)}${w.comment ? ' · ' + esc(w.comment) : ''}</div></div></div>`).join('') || '<div class="muted">Заявок пока нет.</div>'}
      </div></div>`;
    $('#wf').onsubmit = async e => {
      e.preventDefault();
      const btn = e.target.querySelector('button');
      busy(btn, true);
      try {
        await api('withdraw', Object.fromEntries(new FormData(e.target)));
        toast('Заявка принята! Выплатим в ближайшее время.');
        withdrawPage();
      } catch (err) { toast(err.message, true); busy(btn, false); }
    };
  }

  /* ---------- профиль ---------- */
  function profilePage() {
    const m = S.me;
    page.innerHTML = `
      <h1>Профиль</h1>
      <div class="card"><div><b>${esc(m.name)}</b></div><div class="muted">${esc(m.email)}</div>
        ${S.cfg.support ? `<p class="small">Поддержка: <b>${esc(S.cfg.support)}</b></p>` : ''}
        <button class="btn light" id="out" style="margin-top:10px">Выйти</button></div>
      <form class="card" id="pf" style="margin-top:14px"><h2>Сменить пароль</h2>
        <div class="field"><label>Текущий пароль</label><input class="input" type="password" name="old" required></div>
        <div class="field"><label>Новый пароль</label><input class="input" type="password" name="password" required minlength="6"></div>
        <button class="btn">Сохранить</button></form>`;
    $('#out').onclick = async () => {
      try { await api('logout'); } catch (e) { /* всё равно выходим */ }
      localStorage.removeItem('token'); S.me = null; location.hash = '#/';
    };
    $('#pf').onsubmit = async e => {
      e.preventDefault();
      try { await api('changePass', Object.fromEntries(new FormData(e.target))); toast('Пароль изменён'); e.target.reset(); }
      catch (err) { toast(err.message, true); }
    };
  }

  /* ---------- маршрутизация ---------- */
  async function render() {
    const [r, arg] = location.hash.replace(/^#\/?/, '').split('/');
    const logged = !!S.me;
    if (!logged && ['', 'login', 'register'].indexOf(r) < 0) { location.hash = '#/login'; return; }
    if (logged && (r === 'login' || r === 'register')) { location.hash = '#/'; return; }
    shell();
    window.scrollTo(0, 0);
    try {
      if (!logged) { r === 'login' ? authPage(false) : r === 'register' ? authPage(true) : landing(); return; }
      if (r === 'task' && arg) await taskPage(arg);
      else if (r === 'history') await historyPage();
      else if (r === 'ref') await refPage();
      else if (r === 'withdraw') await withdrawPage();
      else if (r === 'profile') profilePage();
      else await tasksPage();
    } catch (e) {
      page.innerHTML = `<div class="card"><div class="notice red">${esc(e.message)}</div><p><a href="#/">На главную</a></p></div>`;
    }
  }

  async function init() {
    const ref = new URLSearchParams(location.search).get('ref');
    if (ref) { localStorage.setItem('ref', ref); history.replaceState(null, '', location.pathname + (location.hash || '#/register')); }
    try {
      const tasks = [api('config')];
      if (localStorage.getItem('token')) tasks.push(loadMe().catch(() => { localStorage.removeItem('token'); S.me = null; }));
      [S.cfg] = await Promise.all(tasks);
    } catch (e) {
      page.innerHTML = `<div class="card"><div class="notice red">${esc(e.message)}</div><p class="muted small">Если вы владелец сайта — проверьте адрес API в config.js.</p></div>`;
      return;
    }
    document.title = S.cfg.siteName + ' — задания с оплатой';
    $('#siteName').textContent = S.cfg.siteName;
    if (ref && !S.me) location.hash = '#/register';
    window.addEventListener('hashchange', render);
    render();
  }
  init();
})();
