/* Биржа заданий — админ-панель */
(function () {
  'use strict';
  const $ = (s, el) => (el || document).querySelector(s);
  const page = $('#page');
  const A = { cur: '₴', settings: null, stats: null };

  const SUB = { started: ['Начато', 'blue'], pending: ['На проверке', 'amber'], approved: ['Принято', 'green'], rejected: ['Отклонено', 'red'], rework: ['Доработка', 'red'] };
  const LST = { done: ['Зачислено', 'green'], hold: ['Холд', 'amber'], cancelled: ['Отменено', 'red'] };
  const TYPES = { task: 'Задание', ref: 'Реферальные', bonus: 'Бонус', withdraw: 'Вывод', adjust: 'Корректировка' };
  const WD = { pending: ['Ожидает', 'amber'], paid: ['Выплачено', 'green'], rejected: ['Отклонено', 'red'] };

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ' + A.cur;
  const b = (map, k) => map[k] ? `<span class="badge ${map[k][1]}">${map[k][0]}</span>` : esc(k);
  const dt = s => s ? s.slice(8, 10) + '.' + s.slice(5, 7) + ' ' + s.slice(11, 16) : '';
  const loader = () => '<div class="loader"><div class="spin"></div></div>';

  function toast(msg, err) {
    let t = $('.toast');
    if (!t) { t = document.createElement('div'); document.body.appendChild(t); }
    t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg;
    clearTimeout(toast.t); toast.t = setTimeout(() => t.remove(), 3500);
  }
  async function api(action, data) {
    const body = Object.assign({ action, token: localStorage.getItem('token') || '' }, data || {});
    let j;
    try { j = await (await fetch(window.API_URL, { method: 'POST', body: JSON.stringify(body) })).json(); }
    catch (e) { throw new Error('Нет связи с сервером'); }
    if (!j.ok) {
      if (/^AUTH:|Нет доступа/.test(j.error)) { localStorage.removeItem('token'); loginForm(); }
      throw new Error(String(j.error).replace(/^AUTH:\s*/, ''));
    }
    return j.data;
  }
  async function act(btn, fn, okMsg) {
    if (btn) { btn.disabled = true; }
    try { await fn(); if (okMsg) toast(okMsg); return true; }
    catch (e) { toast(e.message, true); return false; }
    finally { if (btn) btn.disabled = false; }
  }
  function modal(html) {
    closeModal();
    const m = document.createElement('div');
    m.className = 'modal'; m.id = 'modal';
    m.innerHTML = `<div class="card"><button class="btn light sm x" data-close>✕</button>${html}</div>`;
    m.onclick = e => { if (e.target === m || e.target.closest('[data-close]')) closeModal(); };
    document.body.appendChild(m);
    return m;
  }
  function closeModal() { const m = $('#modal'); if (m) m.remove(); }
  function zoom(src) {
    const z = document.createElement('div'); z.className = 'zoom';
    z.innerHTML = `<img src="${src}" alt="">`; z.onclick = () => z.remove();
    document.body.appendChild(z);
  }

  /* ---------- вход ---------- */
  function loginForm() {
    $('#tabs').innerHTML = '';
    page.innerHTML = `<form class="card auth" id="lf"><h1>Вход в админку</h1>
      <div class="field"><label>E-mail</label><input class="input" name="email" type="email" required></div>
      <div class="field"><label>Пароль</label><input class="input" name="password" type="password" required></div>
      <button class="btn green block big">Войти</button></form>`;
    $('#lf').onsubmit = async e => {
      e.preventDefault();
      try {
        const r = await api('login', Object.fromEntries(new FormData(e.target)));
        if (r.role !== 'admin') { toast('Этот аккаунт не администратор', true); return; }
        localStorage.setItem('token', r.token);
        start();
      } catch (err) { toast(err.message, true); }
    };
  }

  /* ---------- вкладки ---------- */
  const TABS = [['dash', 'Обзор'], ['subs', 'Проверка'], ['wds', 'Выводы'], ['users', 'Пользователи'], ['tasks', 'Задания'], ['ledger', 'Начисления'], ['settings', 'Настройки'], ['log', 'Журнал']];
  function tabs() {
    const cur = location.hash.slice(1) || 'dash';
    const s = A.stats || {};
    const cnt = { subs: s.pendingSubs, wds: s.pendingWds };
    $('#tabs').innerHTML = TABS.map(t => `<a href="#${t[0]}" class="${t[0] === cur ? 'on' : ''}">${t[1]}${cnt[t[0]] ? `<span class="cnt">${cnt[t[0]]}</span>` : ''}</a>`).join('');
  }
  async function refreshStats() { A.stats = await api('a_stats'); A.cur = A.stats.currency || '₴'; tabs(); }

  async function render() {
    tabs();
    const cur = location.hash.slice(1) || 'dash';
    page.innerHTML = loader();
    try {
      await ({ dash, subs, wds, users, tasks, ledger, settings, log }[cur] || dash)();
    } catch (e) { page.innerHTML = `<div class="notice red">${esc(e.message)}</div>`; }
  }

  /* ---------- обзор ---------- */
  async function dash() {
    await refreshStats();
    const s = A.stats;
    const st = (l, v, c) => `<div class="stat"><span class="muted small">${l}</span><b ${c ? `style="color:var(--${c})"` : ''}>${v}</b></div>`;
    page.innerHTML = `
      <h1>Обзор</h1>
      <div class="stats">
        ${st('Ждут проверки', `<a href="#subs">${s.pendingSubs}</a>`, s.pendingSubs ? 'amber' : '')}
        ${st('Заявки на вывод', `<a href="#wds">${s.pendingWds}</a> · ${money(s.pendingWdsSum)}`, s.pendingWds ? 'amber' : '')}
        ${st('Пользователей', s.users)}${st('Новых сегодня', s.usersToday)}${st('Заходили сегодня', s.activeToday)}
        ${st('Принято заданий', s.approved)}
      </div>
      <h2 style="margin-top:24px">Деньги</h2>
      <div class="stats">
        ${st('Ваш доход по сделкам', money(s.income), 'green')}
        ${st('Исполнителям', money(s.toUsers))}${st('Реферальные', money(s.refPaid))}${st('Бонусы за вход', money(s.bonusPaid))}
        ${st('Ваша прибыль', money(s.profit), 'green')}
        ${st('Выплачено/в выводе', money(s.withdrawn))}${st('Долг пользователям (баланс + холд)', money(s.liabilities), 'amber')}
      </div>
      <p class="muted small">«Ваш доход» считается по полю «Мой доход» в заданиях на момент перехода пользователя. Холд снимается автоматически каждый час.</p>
      <button class="btn light" id="rc">Пересчитать балансы и снять просроченный холд</button>`;
    $('#rc').onclick = e => act(e.target, async () => { const r = await api('a_recalc'); toast('Готово. Снято с холда: ' + r.released); }, '');
  }

  /* ---------- проверка скриншотов ---------- */
  let subFilter = 'pending';
  async function subs() {
    const list = await api('a_subs', { status: subFilter });
    page.innerHTML = `
      <h1>Проверка заданий</h1>
      <div class="bar">
        <select class="input" id="sf">${[['pending', 'На проверке'], ['rework', 'На доработке'], ['approved', 'Принятые'], ['rejected', 'Отклонённые'], ['started', 'Начатые (без скрина)'], ['all', 'Все']].map(o => `<option value="${o[0]}" ${o[0] === subFilter ? 'selected' : ''}>${o[1]}</option>`).join('')}</select>
        ${subFilter === 'pending' && list.length ? '<button class="btn green sm" id="allOk">✓ Принять отмеченные</button><label class="small"><input type="checkbox" id="chkAll"> отметить все</label>' : ''}
        <span class="muted small">${list.length} шт.</span>
      </div>
      <div style="display:grid;gap:12px">${list.map(s => `
        <div class="card sub" data-id="${s.id}">
          <div class="shot" data-shot="${s.id}">${s.hasFile ? 'загрузка…' : 'нет скриншота'}</div>
          <div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${subFilter === 'pending' ? `<input type="checkbox" class="chk" value="${s.id}">` : ''}<b>${esc(s.task)}</b> ${b(SUB, s.status)} ${s.partnerOk ? '<span class="badge green">партнёр подтвердил</span>' : ''}</div>
            <div style="margin-top:4px"><a href="#" data-user="${s.userId}">${esc(s.user)}</a> ${s.userStatus === 'banned' ? '<span class="badge red">бан</span>' : ''}</div>
            <div class="small muted">Отправлено: ${dt(s.date)}${s.decidedAt ? ' · решение: ' + dt(s.decidedAt) : ''}</div>
            <div class="small" style="margin-top:6px">Исполнителю: <b style="color:var(--green)">${money(s.reward)}</b>
              ${s.referrer ? ` · пригласившему (${esc(s.referrer)}): <b>${money(s.refReward)}</b>` : ' · без пригласившего'} · ваш доход: <b>${money(s.payout)}</b></div>
            ${s.note ? `<div class="notice blue small" style="margin-top:8px">💬 ${esc(s.note)}</div>` : ''}
            ${s.comment ? `<div class="notice red small" style="margin-top:8px">Комментарий: ${esc(s.comment)}</div>` : ''}
          </div>
          <div class="acts">
            ${s.status !== 'approved' ? `<button class="btn green sm" data-d="approve">✓ Принять</button>` : ''}
            ${s.status !== 'rework' ? `<button class="btn light sm" data-d="rework">↺ На доработку</button>` : ''}
            ${s.status !== 'rejected' ? `<button class="btn red sm" data-d="reject">✕ ${s.status === 'approved' ? 'Отменить начисление' : 'Отклонить'}</button>` : ''}
          </div>
        </div>`).join('') || '<div class="card muted">Пусто 🎉</div>'}</div>`;
    $('#sf').onchange = e => { subFilter = e.target.value; render(); };
    const all = $('#chkAll');
    if (all) all.onchange = () => page.querySelectorAll('.chk').forEach(c => { c.checked = all.checked; });
    const allOk = $('#allOk');
    if (allOk) allOk.onclick = () => {
      const ids = [...page.querySelectorAll('.chk:checked')].map(c => c.value);
      if (!ids.length) return toast('Ничего не отмечено', true);
      act(allOk, async () => { await api('a_decide', { ids, decision: 'approve' }); await refreshStats(); render(); }, 'Принято: ' + ids.length);
    };
    page.querySelectorAll('[data-d]').forEach(btn => btn.onclick = () => {
      const id = btn.closest('[data-id]').dataset.id, d = btn.dataset.d;
      let comment = '';
      if (d !== 'approve') {
        comment = prompt(d === 'rework' ? 'Что нужно исправить? (увидит пользователь)' : 'Причина отклонения (увидит пользователь)');
        if (comment === null) return;
      }
      act(btn, async () => {
        await api('a_decide', { id, decision: d, comment });
        btn.closest('.sub').remove();
        refreshStats();
      }, d === 'approve' ? 'Принято, деньги начислены' : 'Готово');
    });
    page.querySelectorAll('[data-user]').forEach(a => a.onclick = e => { e.preventDefault(); userCard(a.dataset.user); });
    // скриншоты подгружаем по очереди
    for (const s of list.filter(x => x.hasFile)) {
      const box = page.querySelector(`[data-shot="${s.id}"]`);
      if (!box || !document.body.contains(box)) break;
      try {
        const f = await api('a_file', { id: s.id });
        box.innerHTML = `<img src="${f.dataUrl}" alt="">`;
        box.onclick = () => zoom(f.dataUrl);
      } catch (e) { box.textContent = 'ошибка загрузки'; }
    }
  }

  /* ---------- выводы ---------- */
  let wdFilter = 'pending';
  async function wds() {
    const list = await api('a_wds', { status: wdFilter });
    page.innerHTML = `
      <h1>Заявки на вывод</h1>
      <div class="bar"><select class="input" id="wf">${[['pending', 'Ожидают'], ['paid', 'Выплаченные'], ['rejected', 'Отклонённые'], ['all', 'Все']].map(o => `<option value="${o[0]}" ${o[0] === wdFilter ? 'selected' : ''}>${o[1]}</option>`).join('')}</select>
      <span class="muted small">Сначала переведите деньги, потом нажмите «Выплачено». «Отклонить» возвращает сумму на баланс.</span></div>
      <div class="card scroll"><table class="tbl"><tr><th>Дата</th><th>Пользователь</th><th>Сумма</th><th>Способ</th><th>Реквизиты</th><th>Статус</th><th></th></tr>
      ${list.map(w => `<tr data-id="${w.id}"><td>${dt(w.created)}</td><td><a href="#" data-user="${w.userId}">${esc(w.user)}</a> ${w.userStatus === 'banned' ? '<span class="badge red">бан</span>' : ''}</td>
        <td><b>${money(w.amount)}</b></td><td>${esc(w.method)}</td><td><code>${esc(w.details)}</code></td><td>${b(WD, w.status)}${w.comment ? '<div class="small muted">' + esc(w.comment) + '</div>' : ''}</td>
        <td style="white-space:nowrap">${w.status === 'pending' ? '<button class="btn green sm" data-w="paid">Выплачено</button> <button class="btn red sm" data-w="rejected">Отклонить</button>' : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">Пусто</td></tr>'}
      </table></div>`;
    $('#wf').onchange = e => { wdFilter = e.target.value; render(); };
    page.querySelectorAll('[data-w]').forEach(btn => btn.onclick = () => {
      const id = btn.closest('tr').dataset.id, d = btn.dataset.w;
      let comment = '';
      if (d === 'rejected') { comment = prompt('Причина (увидит пользователь)'); if (comment === null) return; }
      else if (!confirm('Подтверждаете, что деньги отправлены?')) return;
      act(btn, async () => { await api('a_wdDecide', { id, decision: d, comment }); await refreshStats(); render(); }, 'Готово');
    });
    page.querySelectorAll('[data-user]').forEach(a => a.onclick = e => { e.preventDefault(); userCard(a.dataset.user); });
  }

  /* ---------- пользователи ---------- */
  let userQ = '';
  async function users() {
    const list = await api('a_users', { q: userQ });
    page.innerHTML = `
      <h1>Пользователи</h1>
      <form class="bar" id="uq"><input class="input" name="q" placeholder="E-mail, имя, ID или реф-код" value="${esc(userQ)}" style="min-width:260px"><button class="btn sm">Найти</button></form>
      <div class="card scroll"><table class="tbl"><tr><th>E-mail</th><th>Баланс</th><th>Холд</th><th>Заработал</th><th>С друзей</th><th>Друзей</th><th>Пригласил</th><th>Регистрация</th><th>Статус</th></tr>
      ${list.map(u => `<tr class="click" data-user="${u.id}"><td><b>${esc(u.email)}</b><div class="small muted">${esc(u.name)}</div></td><td>${money(u.balance)}</td><td>${money(u.hold)}</td>
        <td>${money(u.earned)}</td><td>${money(u.refEarned)}</td><td>${u.refs}</td><td class="small">${esc(u.referrer)}</td><td class="small">${dt(u.created)}</td>
        <td>${u.status === 'banned' ? '<span class="badge red">бан</span>' : u.role === 'admin' ? '<span class="badge dark">админ</span>' : '<span class="badge green">активен</span>'}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">Никого не найдено</td></tr>'}
      </table></div>`;
    $('#uq').onsubmit = e => { e.preventDefault(); userQ = e.target.q.value.trim(); render(); };
    page.querySelectorAll('[data-user]').forEach(r => r.onclick = () => userCard(r.dataset.user));
  }

  async function userCard(id) {
    const m = modal(loader());
    let d;
    try { d = await api('a_user', { id }); } catch (e) { m.querySelector('.card').innerHTML += `<div class="notice red">${esc(e.message)}</div>`; return; }
    const u = d.user;
    m.querySelector('.card').innerHTML = `<button class="btn light sm x" data-close>✕</button>
      <h2>${esc(u.email)} ${u.status === 'banned' ? '<span class="badge red">заблокирован</span>' : ''} ${u.role === 'admin' ? '<span class="badge dark">админ</span>' : ''}</h2>
      <div class="muted small">ID ${esc(u.id)} · реф-код ${esc(u.refCode)} · регистрация ${dt(u.created)} · был ${dt(u.lastSeen)}${u.referrer ? ' · пригласил: ' + esc(u.referrer) : ''}</div>
      ${u.banReason ? `<div class="notice red small" style="margin-top:8px">Причина бана: ${esc(u.banReason)}</div>` : ''}
      <div class="stats" style="margin:14px 0">
        <div class="stat"><span class="muted small">Баланс</span><b style="color:var(--green)">${money(u.balance)}</b></div>
        <div class="stat"><span class="muted small">Холд</span><b>${money(u.hold)}</b></div>
        <div class="stat"><span class="muted small">За задания</span><b>${money(u.earned)}</b></div>
        <div class="stat"><span class="muted small">За друзей</span><b>${money(u.refEarned)}</b></div>
      </div>
      <div class="grid2">
        <form class="card" style="background:var(--bg);box-shadow:none" id="adj"><h3>Начислить / списать</h3>
          <div class="f3"><div class="field"><label>Сумма (минус — списание)</label><input class="input" name="amount" type="number" step="0.01" required></div>
          <div class="field"><label>Холд, дней</label><input class="input" name="holdDays" type="number" min="0" value="0"></div>
          <div class="field"><label>&nbsp;</label><button class="btn">Применить</button></div></div>
          <div class="field" style="margin:0"><label>Комментарий (видит пользователь)</label><input class="input" name="comment" maxlength="200"></div></form>
        <div class="card" style="background:var(--bg);box-shadow:none"><h3>Управление</h3>
          ${u.status === 'banned' ? '<button class="btn green sm" id="unban">Разблокировать</button>'
            : `<form id="ban"><div class="field"><input class="input" name="reason" placeholder="Причина блокировки" required></div>
               <label class="small"><input type="checkbox" name="wipe"> Обнулить баланс и холд</label><br><button class="btn red sm" style="margin-top:8px">Заблокировать</button></form>`}
          <form id="us" style="margin-top:14px"><div class="field"><label>Заметка (видите только вы)</label><input class="input" name="note" value="${esc(u.note)}"></div>
          <div class="f3"><div class="field"><label>Роль</label><select class="input" name="role"><option value="user">Пользователь</option><option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Админ</option></select></div>
          <div class="field"><label>Новый пароль</label><input class="input" name="password" placeholder="не менять"></div>
          <div class="field"><label>&nbsp;</label><button class="btn sm">Сохранить</button></div></div></form>
        </div>
      </div>
      <h3 style="margin-top:18px">Начисления</h3>
      <div class="scroll"><table class="tbl"><tr><th>Дата</th><th>Тип</th><th>Сумма</th><th>Статус</th><th>Комментарий</th><th></th></tr>
      ${d.ledger.map(l => ledgerRow(l)).join('') || '<tr><td colspan="6" class="muted">Нет записей</td></tr>'}</table></div>
      <h3 style="margin-top:18px">Задания</h3>
      <div class="scroll"><table class="tbl"><tr><th>Дата</th><th>Задание</th><th>Сумма</th><th>Статус</th></tr>
      ${d.subs.map(s => `<tr><td>${dt(s.date)}</td><td>${esc(s.task)}</td><td>${money(s.reward)}</td><td>${b(SUB, s.status)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Нет</td></tr>'}</table></div>
      <h3 style="margin-top:18px">Приглашённые (${d.refs.length})</h3>
      <div class="scroll"><table class="tbl">${d.refs.map(f => `<tr class="click" data-user="${f.id}"><td>${esc(f.email)}</td><td>${money(f.earned)}</td><td>${dt(f.created)}</td><td>${f.status === 'banned' ? '<span class="badge red">бан</span>' : ''}</td></tr>`).join('') || '<tr><td class="muted">Нет</td></tr>'}</table></div>`;
    const reload = () => { userCard(id); if ((location.hash.slice(1) || 'dash') === 'users') users(); };
    $('#adj', m).onsubmit = e => { e.preventDefault(); act(e.target.querySelector('button'), async () => { await api('a_adjust', Object.assign({ userId: id }, Object.fromEntries(new FormData(e.target)))); reload(); }, 'Баланс изменён'); };
    const ban = $('#ban', m);
    if (ban) ban.onsubmit = e => { e.preventDefault(); if (!confirm('Заблокировать пользователя?')) return; act(e.target.querySelector('button'), async () => { await api('a_ban', { userId: id, reason: e.target.reason.value, wipe: e.target.wipe.checked }); reload(); }, 'Заблокирован'); };
    const unban = $('#unban', m);
    if (unban) unban.onclick = () => act(unban, async () => { await api('a_unban', { userId: id }); reload(); }, 'Разблокирован');
    $('#us', m).onsubmit = e => { e.preventDefault(); act(e.target.querySelector('button'), async () => { await api('a_userSave', Object.assign({ userId: id }, Object.fromEntries(new FormData(e.target)))); reload(); }, 'Сохранено'); };
    bindLedger(m, reload);
    m.querySelectorAll('[data-user]').forEach(r => r.onclick = () => userCard(r.dataset.user));
  }

  function ledgerRow(l, withUser) {
    const cls = l.status === 'cancelled' ? 'off' : l.amount < 0 ? 'minus' : 'plus';
    return `<tr data-l="${l.id}"><td class="small">${dt(l.created)}</td>${withUser ? `<td><a href="#" data-user="${l.userId}">${esc(l.user)}</a></td>` : ''}<td>${TYPES[l.type] || l.type}</td>
      <td class="amt ${cls}"><b>${money(l.amount)}</b></td><td>${b(LST, l.status)}${l.status === 'hold' ? '<div class="small muted">до ' + dt(l.releaseAt) + '</div>' : ''}</td>
      <td class="small">${esc(l.comment)}${l.adminId ? '<div class="muted">' + esc(l.adminId) + '</div>' : ''}</td>
      <td style="white-space:nowrap">${l.status === 'hold' ? '<button class="btn light sm" data-la="release">Снять холд</button> ' : ''}${l.status !== 'cancelled' && l.type !== 'withdraw' ? '<button class="btn light sm" data-la="cancel">Отменить</button>' : ''}</td></tr>`;
  }
  function bindLedger(root, reload) {
    root.querySelectorAll('[data-la]').forEach(btn => btn.onclick = () => {
      const a = btn.dataset.la;
      if (a === 'cancel' && !confirm('Отменить это начисление? Сумма уйдёт с баланса пользователя.')) return;
      act(btn, async () => { await api('a_ledgerAct', { id: btn.closest('tr').dataset.l, act: a }); reload(); }, 'Готово');
    });
  }

  /* ---------- задания ---------- */
  async function tasks() {
    const [list, st] = await Promise.all([api('a_tasks'), A.settings ? A.settings : api('a_settings')]);
    A.settings = st;
    page.innerHTML = `
      <div class="bar"><h1 style="margin:0;flex:1">Задания</h1><button class="btn green" id="newT">+ Новое задание</button></div>
      <div class="card scroll"><table class="tbl"><tr><th>#</th><th>Задание</th><th>Категория</th><th>Ваш доход</th><th>Исполнителю</th><th>Пригласившему</th><th>Холд</th><th>Выполнено</th><th>Статус</th></tr>
      ${list.map(t => `<tr class="click" data-t="${t.id}"><td>${esc(t.sort)}</td><td>${esc(t.logo)} <b>${esc(t.title)}</b><div class="small muted">${esc(t.short)}</div></td><td>${esc(t.category)}</td>
        <td>${money(t.payout)}</td><td><b style="color:var(--green)">${money(t.reward)}</b></td><td>${money(t.refReward)}</td><td>${Number(t.holdDays) ? t.holdDays + ' дн.' : 'нет'}</td>
        <td>${esc(t.doneCount)}${Number(t.limitTotal) ? ' / ' + t.limitTotal : ''}</td><td>${t.active === 'yes' ? '<span class="badge green">вкл</span>' : '<span class="badge">выкл</span>'}</td></tr>`).join('')}
      </table></div>
      <p class="muted small">В ссылке можно использовать <code>{sid}</code> — подставится уникальный код выполнения (для постбэков партнёрок) и <code>{uid}</code> — ID пользователя.</p>`;
    $('#newT').onclick = () => taskForm({ active: 'yes', sort: list.length + 1, holdDays: 0, payout: '', reward: '', refReward: '', limitTotal: 0, logo: '⭐', category: '' });
    page.querySelectorAll('[data-t]').forEach(r => r.onclick = () => taskForm(list.find(t => t.id === r.dataset.t)));
  }

  function taskForm(t) {
    const S = {}; A.settings.forEach(s => { S[s.key] = s.value; });
    const cats = String(S.categories || '').split(',').map(s => s.trim()).filter(Boolean);
    const m = modal(`
      <h2>${t.id ? 'Задание: ' + esc(t.title) : 'Новое задание'}</h2>
      <form id="tf">
        <div class="f3">
          <div class="field"><label>Название</label><input class="input" name="title" value="${esc(t.title)}" required></div>
          <div class="field"><label>Иконка (эмодзи)</label><input class="input" name="logo" value="${esc(t.logo)}" maxlength="8"></div>
          <div class="field"><label>Категория</label><select class="input" name="category">${cats.map(c => `<option ${c === t.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
        </div>
        <div class="field"><label>Коротко (видно в списке)</label><input class="input" name="short" value="${esc(t.short)}" maxlength="120"></div>
        <div class="field"><label>Шаги выполнения — каждый с новой строки</label><textarea class="input" name="steps" rows="6">${esc(t.steps)}</textarea></div>
        <div class="field"><label>Ваша реферальная ссылка (пользователь её не видит — переход идёт через прокладку)</label><input class="input" name="url" value="${esc(t.url)}" placeholder="https://…"></div>
        <div class="f3">
          <div class="field"><label>Ваш доход за сделку</label><input class="input" name="payout" type="number" step="0.01" value="${esc(t.payout)}"></div>
          <div class="field"><label>Исполнителю (пусто = авто)</label><input class="input" name="reward" type="number" step="0.01" value="${esc(t.reward)}"></div>
          <div class="field"><label>Пригласившему (пусто = авто)</label><input class="input" name="refReward" type="number" step="0.01" value="${esc(t.refReward)}"></div>
        </div>
        <div class="calc" id="calc"></div>
        <button type="button" class="btn light sm" id="auto" style="margin:-4px 0 14px">↻ Рассчитать суммы по % из настроек</button>
        <div class="f3">
          <div class="field"><label>Холд, дней (0 — сразу)</label><input class="input" name="holdDays" type="number" min="0" value="${esc(t.holdDays)}"></div>
          <div class="field"><label>Лимит выполнений (0 — без лимита)</label><input class="input" name="limitTotal" type="number" min="0" value="${esc(t.limitTotal)}"></div>
          <div class="field"><label>Порядок</label><input class="input" name="sort" type="number" value="${esc(t.sort)}"></div>
        </div>
        <div class="f3">
          <div class="field"><label>Метка (например «Популярное»)</label><input class="input" name="badge" value="${esc(t.badge)}" maxlength="20"></div>
          <div class="field"><label>Статус</label><select class="input" name="active"><option value="yes">Включено</option><option value="no" ${t.active !== 'yes' ? 'selected' : ''}>Выключено</option></select></div>
          <div class="field"><label>&nbsp;</label><button class="btn green">Сохранить</button></div>
        </div>
      </form>`);
    const f = $('#tf', m);
    const calc = () => {
      const p = Number(f.payout.value) || 0;
      const rw = f.reward.value !== '' ? Number(f.reward.value) : Math.round(p * Number(S.userShare)) / 100;
      const base = S.refBase === 'reward' ? rw : p;
      const rf = f.refReward.value !== '' ? Number(f.refReward.value) : Math.round(base * Number(S.refShare)) / 100;
      f.reward.placeholder = 'авто: ' + rw; f.refReward.placeholder = 'авто: ' + rf;
      $('#calc', m).innerHTML = `Со сделки ${money(p)}: исполнителю <b>${money(rw)}</b>, пригласившему <b>${money(rf)}</b>, вам остаётся <b>${money(p - rw - rf)}</b> (если пригласившего нет — <b>${money(p - rw)}</b>)`;
    };
    ['payout', 'reward', 'refReward'].forEach(n => f[n].addEventListener('input', calc));
    calc();
    $('#auto', m).onclick = () => { f.reward.value = ''; f.refReward.value = ''; calc(); };
    f.onsubmit = e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(f)); d.id = t.id || '';
      act(f.querySelector('button.btn.green'), async () => { await api('a_saveTask', { task: d }); closeModal(); render(); }, 'Задание сохранено');
    };
  }

  /* ---------- начисления ---------- */
  let lf = { type: '', status: '' };
  async function ledger() {
    const list = await api('a_ledger', lf);
    const opt = (map, cur) => '<option value="">все</option>' + Object.keys(map).map(k => `<option value="${k}" ${k === cur ? 'selected' : ''}>${Array.isArray(map[k]) ? map[k][0] : map[k]}</option>`).join('');
    page.innerHTML = `
      <h1>Начисления и списания</h1>
      <div class="bar">Тип: <select class="input" id="lt">${opt(TYPES, lf.type)}</select> Статус: <select class="input" id="ls">${opt(LST, lf.status)}</select></div>
      <div class="card scroll"><table class="tbl"><tr><th>Дата</th><th>Пользователь</th><th>Тип</th><th>Сумма</th><th>Статус</th><th>Комментарий</th><th></th></tr>
      ${list.map(l => ledgerRow(l, true)).join('') || '<tr><td colspan="7" class="muted">Пусто</td></tr>'}</table></div>`;
    $('#lt').onchange = e => { lf.type = e.target.value; render(); };
    $('#ls').onchange = e => { lf.status = e.target.value; render(); };
    bindLedger(page, render);
    page.querySelectorAll('[data-user]').forEach(a => a.onclick = e => { e.preventDefault(); userCard(a.dataset.user); });
  }

  /* ---------- настройки ---------- */
  async function settings() {
    A.settings = await api('a_settings');
    page.innerHTML = `
      <h1>Настройки</h1>
      <form class="card" id="sf">
        ${A.settings.map(s => `<div class="field"><label>${esc(s.description || s.key)} <span class="muted small">(${esc(s.key)})</span></label>
          ${s.key === 'withdrawMethods' ? `<textarea class="input" name="${s.key}">${esc(s.value)}</textarea>` : `<input class="input" name="${s.key}" value="${esc(s.value)}">`}</div>`).join('')}
        <button class="btn green big">Сохранить</button>
      </form>
      <div class="card" style="margin-top:14px"><h3>Постбэк для партнёрок</h3>
        <p class="small muted">Если партнёрская сеть умеет отправлять постбэк — укажите в ссылке задания <code>{sid}</code> (например, <code>…&subid={sid}</code>), а в кабинете партнёрки адрес:</p>
        <code style="word-break:break-all">${esc(window.API_URL)}?action=postback&amp;key=${esc((A.settings.find(s => s.key === 'postbackKey') || {}).value)}&amp;sid={subid}</code>
        <p class="small muted">Отчёт с подтверждением партнёра получит зелёную метку «партнёр подтвердил» — проверять скриншот станет проще.</p></div>`;
    $('#sf').onsubmit = e => {
      e.preventDefault();
      act(e.target.querySelector('button'), async () => { await api('a_saveSettings', { settings: Object.fromEntries(new FormData(e.target)) }); A.settings = null; }, 'Сохранено');
    };
  }

  /* ---------- журнал ---------- */
  async function log() {
    const list = await api('a_log');
    page.innerHTML = `<h1>Журнал действий</h1><div class="card scroll"><table class="tbl"><tr><th>Время</th><th>Кто</th><th>Действие</th><th>Подробности</th></tr>
      ${list.map(l => `<tr><td class="small" style="white-space:nowrap">${dt(l.time)}</td><td class="small">${esc(l.admin)}</td><td>${esc(l.action)}</td><td class="small">${esc(l.details)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Пусто</td></tr>'}</table></div>`;
  }

  async function start() {
    if (!localStorage.getItem('token')) { loginForm(); return; }
    try { await refreshStats(); } catch (e) { if (!localStorage.getItem('token')) return; page.innerHTML = `<div class="notice red">${esc(e.message)}</div>`; return; }
    window.onhashchange = render;
    render();
  }
  start();
})();
