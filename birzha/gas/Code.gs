/**
 * ============================================================
 *  БИРЖА ЗАДАНИЙ — серверная часть (Google Apps Script)
 * ============================================================
 *  1. Вставьте этот файл в редактор Apps Script, привязанный к Google Таблице
 *     (Таблица → Расширения → Apps Script).
 *  2. Впишите ниже e-mail и пароль администратора.
 *  3. Выберите функцию setup и нажмите «Выполнить» (один раз).
 *  4. Развернуть → Новое развертывание → Веб-приложение:
 *       Запуск от имени: Я;  Доступ: Все.
 *     Скопируйте URL (…/exec) в site/config.js и transit/go.html.
 * ============================================================
 */

const TZ = 'Europe/Kyiv';
const SETUP_ADMIN_EMAIL = 'admin@example.com';
const SETUP_ADMIN_PASSWORD = 'СменитеЭтотПароль123';

const SCHEMA = {
  Users: ['id', 'email', 'name', 'passHash', 'salt', 'refCode', 'referrerId', 'role', 'status', 'banReason',
    'balance', 'hold', 'earned', 'refEarned', 'bonusStreak', 'bonusLast', 'created', 'lastSeen', 'note'],
  Tasks: ['id', 'active', 'sort', 'category', 'logo', 'title', 'short', 'steps', 'url', 'payout', 'reward',
    'refReward', 'holdDays', 'badge', 'limitTotal', 'doneCount', 'created'],
  Subs: ['id', 'userId', 'taskId', 'status', 'fileId', 'userNote', 'comment', 'payout', 'reward', 'refReward',
    'clickedAt', 'submittedAt', 'decidedAt', 'partnerOk', 'adminId'],
  Ledger: ['id', 'userId', 'amount', 'type', 'status', 'releaseAt', 'subId', 'wdId', 'fromId', 'comment',
    'adminId', 'created'],
  Withdrawals: ['id', 'userId', 'amount', 'method', 'details', 'status', 'comment', 'created', 'decidedAt',
    'ledgerId'],
  Settings: ['key', 'value', 'description'],
  Sessions: ['token', 'userId', 'created', 'expires'],
  Log: ['time', 'adminId', 'action', 'details']
};

const DEFAULT_SETTINGS = [
  ['siteName', 'Доход+', 'Название сайта'],
  ['currency', '₴', 'Знак валюты'],
  ['userShare', '35', '% от вашего дохода по сделке, который получает исполнитель (авторасчёт)'],
  ['refShare', '15', '% для пригласившего (авторасчёт)'],
  ['refBase', 'deal', 'deal — % от суммы сделки; reward — % от заработка друга'],
  ['minWithdraw', '100', 'Минимальная сумма вывода'],
  ['minTasksForWithdraw', '1', 'Сколько подтверждённых заданий нужно для первого вывода'],
  ['withdrawMethods', 'Карта банка (Украина)\nPayPal\nUSDT (TRC20)', 'Способы вывода — каждый с новой строки'],
  ['bonusDays', '0.5,0.5,1,1,1.5,2,3', 'Ежедневный бонус по дням серии (через запятую)'],
  ['categories', 'Опросы,Банки,Регистрации,Другое', 'Категории заданий через запятую'],
  ['support', '', 'Контакт поддержки, например @username'],
  ['transitUrl', '', 'Полный адрес страницы-прокладки go.html'],
  ['regOpen', 'yes', 'yes — регистрация открыта, no — закрыта'],
  ['postbackKey', '', 'Секрет для постбэков партнёрок (создаётся автоматически)']
];

const MEMO = {};

/* ============================ ВХОД ============================ */

function doPost(e) {
  let out;
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    out = { ok: true, data: route(req) };
  } catch (err) {
    out = { ok: false, error: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** GET: проверка работы и постбэк партнёрки:
 *  …/exec?action=postback&key=СЕКРЕТ&sid={subid} — отмечает, что партнёр подтвердил регистрацию. */
function doGet(e) {
  const p = (e && e.parameter) || {};
  let text = 'API работает';
  if (p.action === 'postback') {
    try {
      text = withLock(() => postback(p));
    } catch (err) { text = 'ERROR: ' + err.message; }
  }
  return ContentService.createTextOutput(text);
}

const PUBLIC = { config: apiConfig, register: apiRegister, login: apiLogin, transit: apiTransit };
const USER = {
  me: apiMe, tasks: apiTasks, task: apiTask, click: apiClick, submit: apiSubmit, history: apiHistory,
  refs: apiRefs, bonus: apiBonus, withdraw: apiWithdraw, changePass: apiChangePass, logout: apiLogout
};
const ADMIN = {
  a_stats: aStats, a_subs: aSubs, a_file: aFile, a_decide: aDecide, a_users: aUsers, a_user: aUser,
  a_adjust: aAdjust, a_ban: aBan, a_unban: aUnban, a_userSave: aUserSave, a_tasks: aTasks,
  a_saveTask: aSaveTask, a_wds: aWds, a_wdDecide: aWdDecide, a_ledger: aLedger, a_ledgerAct: aLedgerAct,
  a_settings: aSettings, a_saveSettings: aSaveSettings, a_log: aLog, a_recalc: aRecalc
};
const WRITE = ['register', 'login', 'click', 'submit', 'bonus', 'withdraw', 'changePass', 'logout',
  'a_decide', 'a_adjust', 'a_ban', 'a_unban', 'a_userSave', 'a_saveTask', 'a_wdDecide', 'a_ledgerAct',
  'a_saveSettings', 'a_recalc'];

function route(req) {
  const a = String(req.action || '');
  const run = () => {
    if (PUBLIC[a]) return PUBLIC[a](req);
    if (USER[a]) return USER[a](req, auth(req.token));
    if (ADMIN[a]) {
      const u = auth(req.token);
      if (u.role !== 'admin') fail('Нет доступа');
      return ADMIN[a](req, u);
    }
    fail('Неизвестное действие');
  };
  return WRITE.indexOf(a) >= 0 ? withLock(run) : run();
}

function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const r = fn();
    SpreadsheetApp.flush();
    return r;
  } finally {
    lock.releaseLock();
  }
}

function fail(msg) { throw new Error(msg); }

/* ============================ ТАБЛИЦЫ ============================ */

function ss() {
  if (!MEMO._ss) {
    const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
    MEMO._ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActive();
  }
  return MEMO._ss;
}
function sheet(name) { return ss().getSheetByName(name); }

function rows(name) {
  if (MEMO[name]) return MEMO[name];
  const vals = sheet(name).getDataRange().getValues();
  const head = vals.shift() || [];
  MEMO[name] = vals.map((r, i) => {
    const o = { _row: i + 2 };
    head.forEach((k, j) => {
      const v = r[j];
      o[k] = v === null || v === undefined ? '' :
        v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd HH:mm:ss') : String(v);
    });
    return o;
  }).filter(o => o[SCHEMA[name][0]] !== '');
  return MEMO[name];
}

function insert(name, obj) {
  const head = SCHEMA[name];
  const sh = sheet(name);
  const row = sh.getLastRow() + 1;
  if (row > sh.getMaxRows()) {
    sh.insertRowsAfter(sh.getMaxRows(), 500);
    sh.getRange(row, 1, 500, head.length).setNumberFormat('@');
  }
  sh.getRange(row, 1, 1, head.length).setValues([head.map(k => obj[k] === undefined ? '' : String(obj[k]))]);
  obj._row = row;
  if (MEMO[name]) MEMO[name].push(obj);
  return obj;
}

function save(name, obj) {
  const head = SCHEMA[name];
  sheet(name).getRange(obj._row, 1, 1, head.length)
    .setValues([head.map(k => obj[k] === undefined ? '' : String(obj[k]))]);
}

function find(name, key, val) { return rows(name).find(r => r[key] === String(val)) || null; }

function setting(key) {
  if (!MEMO._settings) {
    MEMO._settings = {};
    rows('Settings').forEach(r => { MEMO._settings[r.key] = r.value; });
  }
  return MEMO._settings[key] !== undefined ? MEMO._settings[key] : '';
}

/* ============================ УТИЛИТЫ ============================ */

function now() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'); }
function today() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function dayShift(days) { return Utilities.formatDate(new Date(Date.now() + days * 86400000), TZ, 'yyyy-MM-dd'); }
function addDays(days) {
  return Utilities.formatDate(new Date(Date.now() + days * 86400000), TZ, 'yyyy-MM-dd HH:mm:ss');
}
function uid(len) { return Utilities.getUuid().replace(/-/g, '').slice(0, len || 10); }
function num(v) { const n = Number(String(v).replace(',', '.')); return isFinite(n) ? n : 0; }
function r2(n) { return Math.round(num(n) * 100) / 100; }
function clean(s, max) { return String(s === undefined || s === null ? '' : s).trim().slice(0, max || 500); }

function hash(pass, salt) {
  let h = salt + '|' + pass;
  for (let i = 0; i < 50; i++) {
    h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h, Utilities.Charset.UTF_8));
  }
  return h;
}

function maskEmail(email) {
  const [a, b] = String(email).split('@');
  return (a.slice(0, 2) + '***@' + (b || ''));
}

function log(admin, action, details) {
  insert('Log', { time: now(), adminId: admin ? admin.email : 'system', action, details: clean(details, 1000) });
}

/* ============================ СЕССИИ ============================ */

function newSession(user) {
  const token = uid(32) + uid(32);
  insert('Sessions', { token, userId: user.id, created: now(), expires: addDays(30) });
  CacheService.getScriptCache().put('s_' + token, user.id, 21600);
  return token;
}

function auth(token) {
  if (!token) fail('AUTH: Войдите в аккаунт');
  const cache = CacheService.getScriptCache();
  let userId = cache.get('s_' + token);
  if (!userId) {
    const s = find('Sessions', 'token', token);
    if (!s || s.expires < now()) fail('AUTH: Сессия истекла, войдите снова');
    userId = s.userId;
    cache.put('s_' + token, userId, 21600);
  }
  const u = find('Users', 'id', userId);
  if (!u) fail('AUTH: Аккаунт не найден');
  if (u.status === 'banned') fail('AUTH: Аккаунт заблокирован' + (u.banReason ? ': ' + u.banReason : ''));
  return u;
}

/* ============================ БАЛАНС ============================ */

function addLedger(o) {
  return insert('Ledger', Object.assign({
    id: uid(10), status: 'done', releaseAt: '', subId: '', wdId: '', fromId: '', comment: '', adminId: '',
    created: now()
  }, o, { amount: r2(o.amount) }));
}

function recalc(userId) {
  const u = find('Users', 'id', userId);
  if (!u) return;
  let bal = 0, hold = 0, earned = 0, refEarned = 0;
  rows('Ledger').forEach(l => {
    if (l.userId !== u.id || l.status === 'cancelled') return;
    const a = num(l.amount);
    if (l.status === 'done') bal += a;
    if (l.status === 'hold') hold += a;
    if (l.type === 'task') earned += a;
    if (l.type === 'ref') refEarned += a;
  });
  u.balance = r2(bal); u.hold = r2(hold); u.earned = r2(earned); u.refEarned = r2(refEarned);
  save('Users', u);
}

/** Снимает холд у начислений, срок которых прошёл. Запускается триггером каждый час. */
function releaseHolds() {
  return withLock(() => {
    const t = now();
    const touched = {};
    rows('Ledger').forEach(l => {
      if (l.status === 'hold' && l.releaseAt && l.releaseAt <= t) {
        l.status = 'done';
        save('Ledger', l);
        touched[l.userId] = 1;
      }
    });
    Object.keys(touched).forEach(recalc);
    return Object.keys(touched).length;
  });
}

function cleanSessions() {
  withLock(() => {
    const t = now();
    const sh = sheet('Sessions');
    const list = rows('Sessions').filter(s => s.expires < t).map(s => s._row).sort((a, b) => b - a);
    list.forEach(r => sh.deleteRow(r));
  });
}

/* ============================ ПУБЛИЧНОЕ ============================ */

function publicTask(t) {
  return {
    id: t.id, title: t.title, short: t.short, logo: t.logo, category: t.category, badge: t.badge,
    reward: r2(t.reward), refReward: r2(t.refReward), holdDays: num(t.holdDays)
  };
}

function activeTasks() {
  return rows('Tasks').filter(t => t.active === 'yes')
    .sort((a, b) => num(a.sort) - num(b.sort));
}

function apiConfig() {
  const top = activeTasks().filter(t => !limitReached(t)).slice(0, 6).map(publicTask);
  return {
    siteName: setting('siteName'), currency: setting('currency'),
    categories: setting('categories').split(',').map(s => s.trim()).filter(String),
    bonusDays: setting('bonusDays').split(',').map(num),
    minWithdraw: num(setting('minWithdraw')),
    methods: setting('withdrawMethods').split('\n').map(s => s.trim()).filter(String),
    support: setting('support'), regOpen: setting('regOpen') !== 'no',
    top, maxRef: top.reduce((m, t) => Math.max(m, t.refReward), 0)
  };
}

function apiRegister(req) {
  if (setting('regOpen') === 'no') fail('Регистрация временно закрыта');
  if (req.website) fail('Ошибка'); // ловушка для ботов
  const email = clean(req.email, 120).toLowerCase();
  const pass = String(req.password || '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('Введите корректный e-mail');
  if (pass.length < 6) fail('Пароль — минимум 6 символов');
  if (find('Users', 'email', email)) fail('Такой e-mail уже зарегистрирован');
  let referrerId = '';
  if (req.ref) {
    const r = find('Users', 'refCode', clean(req.ref, 20).toUpperCase());
    if (r && r.status === 'active') referrerId = r.id;
  }
  let refCode;
  do { refCode = uid(6).toUpperCase(); } while (find('Users', 'refCode', refCode));
  const salt = uid(16);
  const u = insert('Users', {
    id: uid(10), email, name: clean(req.name, 40) || email.split('@')[0], passHash: hash(pass, salt), salt,
    refCode, referrerId, role: 'user', status: 'active', banReason: '', balance: 0, hold: 0, earned: 0,
    refEarned: 0, bonusStreak: 0, bonusLast: '', created: now(), lastSeen: now(), note: ''
  });
  return { token: newSession(u), role: u.role };
}

function apiLogin(req) {
  const email = clean(req.email, 120).toLowerCase();
  const u = find('Users', 'email', email);
  if (!u || hash(String(req.password || ''), u.salt) !== u.passHash) {
    Utilities.sleep(800);
    fail('Неверный e-mail или пароль');
  }
  if (u.status === 'banned') fail('Аккаунт заблокирован' + (u.banReason ? ': ' + u.banReason : ''));
  u.lastSeen = now();
  save('Users', u);
  return { token: newSession(u), role: u.role };
}

/** Страница-прокладка получает адрес перехода по коду клика (без входа в аккаунт). */
function apiTransit(req) {
  const s = find('Subs', 'id', clean(req.c, 20));
  if (!s) fail('Ссылка недействительна');
  const t = find('Tasks', 'id', s.taskId);
  if (!t || t.active !== 'yes') fail('Задание недоступно');
  const u = find('Users', 'id', s.userId);
  const url = String(t.url).replace(/\{sid\}/g, s.id).replace(/\{uid\}/g, u ? u.id : '');
  return {
    url, title: t.title, logo: t.logo, steps: t.steps, reward: r2(s.reward || t.reward),
    currency: setting('currency'), siteName: setting('siteName')
  };
}

/* ============================ ПОЛЬЗОВАТЕЛЬ ============================ */

function apiMe(req, u) {
  const days = setting('bonusDays').split(',').map(num);
  const t = today();
  const streakAlive = u.bonusLast === t || u.bonusLast === dayShift(-1);
  const streak = streakAlive ? num(u.bonusStreak) : 0;
  const canClaim = u.bonusLast !== t;
  const nextIdx = canClaim ? streak % days.length : (streak - 1) % days.length;
  if (u.lastSeen.slice(0, 10) !== t) { // отметка «был сегодня» — максимум раз в день
    withLock(() => { u.lastSeen = now(); save('Users', u); });
  }
  return {
    id: u.id, email: u.email, name: u.name, role: u.role, refCode: u.refCode,
    balance: r2(u.balance), hold: r2(u.hold), earned: r2(u.earned), refEarned: r2(u.refEarned),
    bonus: { days, streak, canClaim, dayIndex: nextIdx, amount: days[nextIdx] || 0 },
    pending: rows('Subs').filter(s => s.userId === u.id && s.status === 'pending').length
  };
}

function limitReached(t) { return num(t.limitTotal) > 0 && num(t.doneCount) >= num(t.limitTotal); }

function apiTasks(req, u) {
  const mine = {};
  rows('Subs').forEach(s => { if (s.userId === u.id) mine[s.taskId] = s; });
  return activeTasks().filter(t => mine[t.id] || !limitReached(t)).map(t => {
    const o = publicTask(t);
    const s = mine[t.id];
    o.status = s ? s.status : '';
    return o;
  });
}

function apiTask(req, u) {
  const t = find('Tasks', 'id', clean(req.id, 20));
  if (!t || t.active !== 'yes') fail('Задание не найдено или выключено');
  const s = rows('Subs').find(x => x.userId === u.id && x.taskId === t.id);
  const o = publicTask(t);
  o.steps = t.steps;
  o.status = s ? s.status : '';
  o.comment = s ? s.comment : '';
  o.hasFile = !!(s && s.fileId);
  return o;
}

function apiClick(req, u) {
  const t = find('Tasks', 'id', clean(req.id, 20));
  if (!t || t.active !== 'yes') fail('Задание недоступно');
  let s = rows('Subs').find(x => x.userId === u.id && x.taskId === t.id);
  if (!s) {
    if (limitReached(t)) fail('Лимит выполнений задания исчерпан');
    s = insert('Subs', {
      id: uid(10), userId: u.id, taskId: t.id, status: 'started', fileId: '', userNote: '', comment: '',
      payout: r2(t.payout), reward: r2(t.reward), refReward: r2(t.refReward), clickedAt: now(),
      submittedAt: '', decidedAt: '', partnerOk: '', adminId: ''
    });
  }
  if (s.status === 'approved') fail('Задание уже выполнено');
  const base = setting('transitUrl') || '';
  return { code: s.id, transitUrl: base };
}

function apiSubmit(req, u) {
  const t = find('Tasks', 'id', clean(req.id, 20));
  if (!t) fail('Задание не найдено');
  const s = rows('Subs').find(x => x.userId === u.id && x.taskId === t.id);
  if (!s) fail('Сначала нажмите «Перейти к выполнению» и выполните задание');
  if (['started', 'rework'].indexOf(s.status) < 0) fail('Отчёт уже отправлен');
  const b64 = String(req.image || '').replace(/^data:image\/\w+;base64,/, '');
  if (b64.length < 1000) fail('Прикрепите скриншот');
  if (b64.length > 8000000) fail('Скриншот слишком большой');
  const folder = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER_ID'));
  const blob = Utilities.newBlob(Utilities.base64Decode(b64), 'image/jpeg',
    t.title.replace(/[^\wа-яё -]/gi, '').slice(0, 30) + '_' + u.email + '_' + s.id + '.jpg');
  if (s.fileId) { try { DriveApp.getFileById(s.fileId).setTrashed(true); } catch (e) { /* уже удалён */ } }
  s.fileId = folder.createFile(blob).getId();
  s.userNote = clean(req.note, 500);
  s.status = 'pending';
  s.submittedAt = now();
  s.comment = '';
  save('Subs', s);
  return { status: s.status };
}

function apiHistory(req, u) {
  const titles = {};
  rows('Tasks').forEach(t => { titles[t.id] = t.title; });
  const subs = rows('Subs').filter(s => s.userId === u.id)
    .map(s => ({ taskId: s.taskId, title: titles[s.taskId] || '—', status: s.status, reward: r2(s.reward),
      comment: s.comment, date: s.submittedAt || s.clickedAt }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const ledger = rows('Ledger').filter(l => l.userId === u.id)
    .map(l => ({ amount: r2(l.amount), type: l.type, status: l.status, releaseAt: l.releaseAt,
      comment: l.comment, date: l.created }))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 200);
  const wds = rows('Withdrawals').filter(w => w.userId === u.id)
    .map(w => ({ amount: r2(w.amount), method: w.method, status: w.status, comment: w.comment, date: w.created }))
    .sort((a, b) => b.date.localeCompare(a.date));
  return { subs, ledger, wds };
}

function apiRefs(req, u) {
  const byFriend = {};
  rows('Ledger').forEach(l => {
    if (l.userId === u.id && l.type === 'ref' && l.status !== 'cancelled') {
      byFriend[l.fromId] = (byFriend[l.fromId] || 0) + num(l.amount);
    }
  });
  const done = {};
  rows('Subs').forEach(s => { if (s.status === 'approved') done[s.userId] = (done[s.userId] || 0) + 1; });
  const friends = rows('Users').filter(f => f.referrerId === u.id).map(f => ({
    name: f.name ? f.name.slice(0, 1) + '***' : '', email: maskEmail(f.email), date: f.created.slice(0, 10),
    tasks: done[f.id] || 0, earned: r2(byFriend[f.id] || 0)
  }));
  const tasks = activeTasks().filter(t => num(t.refReward) > 0)
    .map(t => ({ title: t.title, logo: t.logo, refReward: r2(t.refReward) }));
  return { refCode: u.refCode, refEarned: r2(u.refEarned), friends, tasks };
}

function apiBonus(req, u) {
  const t = today();
  if (u.bonusLast === t) fail('Бонус за сегодня уже получен. Возвращайтесь завтра!');
  const days = setting('bonusDays').split(',').map(num);
  const streak = u.bonusLast === dayShift(-1) ? num(u.bonusStreak) + 1 : 1;
  const amount = days[(streak - 1) % days.length] || 0;
  u.bonusStreak = streak; u.bonusLast = t;
  save('Users', u);
  if (amount > 0) {
    addLedger({ userId: u.id, amount, type: 'bonus', comment: 'Ежедневный бонус, день ' + streak });
    recalc(u.id);
  }
  return { amount, streak };
}

function apiWithdraw(req, u) {
  const amount = r2(req.amount);
  const methods = setting('withdrawMethods').split('\n').map(s => s.trim()).filter(String);
  const method = clean(req.method, 60);
  const details = clean(req.details, 200);
  if (methods.indexOf(method) < 0) fail('Выберите способ вывода');
  if (details.length < 4) fail('Укажите реквизиты');
  if (amount < num(setting('minWithdraw'))) fail('Минимальная сумма вывода — ' + setting('minWithdraw') + ' ' + setting('currency'));
  recalc(u.id);
  if (amount > num(u.balance)) fail('Недостаточно средств на балансе');
  const approved = rows('Subs').filter(s => s.userId === u.id && s.status === 'approved').length;
  if (approved < num(setting('minTasksForWithdraw'))) {
    fail('Для вывода нужно выполнить хотя бы ' + setting('minTasksForWithdraw') + ' задание(й)');
  }
  if (rows('Withdrawals').some(w => w.userId === u.id && w.status === 'pending')) {
    fail('У вас уже есть заявка на вывод в обработке');
  }
  const wdId = uid(10);
  const l = addLedger({ userId: u.id, amount: -amount, type: 'withdraw', wdId, comment: 'Вывод: ' + method });
  insert('Withdrawals', { id: wdId, userId: u.id, amount, method, details, status: 'pending', comment: '',
    created: now(), decidedAt: '', ledgerId: l.id });
  recalc(u.id);
  return { ok: 1 };
}

function apiChangePass(req, u) {
  if (hash(String(req.old || ''), u.salt) !== u.passHash) fail('Текущий пароль неверный');
  if (String(req.password || '').length < 6) fail('Новый пароль — минимум 6 символов');
  u.salt = uid(16);
  u.passHash = hash(String(req.password), u.salt);
  save('Users', u);
  return { ok: 1 };
}

function apiLogout(req, u) {
  const s = find('Sessions', 'token', req.token);
  if (s) { s.expires = now(); save('Sessions', s); }
  CacheService.getScriptCache().remove('s_' + req.token);
  return { ok: 1 };
}

function postback(p) {
  if (!p.key || p.key !== setting('postbackKey')) return 'BAD KEY';
  const s = find('Subs', 'id', clean(p.sid, 20));
  if (!s) return 'NOT FOUND';
  s.partnerOk = now();
  save('Subs', s);
  return 'OK';
}

/* ============================ АДМИН ============================ */

function userMap() {
  const m = {};
  rows('Users').forEach(u => { m[u.id] = u; });
  return m;
}
function taskMap() {
  const m = {};
  rows('Tasks').forEach(t => { m[t.id] = t; });
  return m;
}

function aStats() {
  const users = rows('Users');
  const t = today();
  const subs = rows('Subs');
  const approved = subs.filter(s => s.status === 'approved');
  let paidOut = 0, refPaid = 0, bonusPaid = 0, liabilities = 0;
  rows('Ledger').forEach(l => {
    if (l.status === 'cancelled') return;
    if (l.type === 'withdraw') paidOut -= num(l.amount);
    if (l.type === 'ref') refPaid += num(l.amount);
    if (l.type === 'bonus') bonusPaid += num(l.amount);
  });
  users.forEach(u => { liabilities += num(u.balance) + num(u.hold); });
  const income = approved.reduce((a, s) => a + num(s.payout), 0);
  const toUsers = approved.reduce((a, s) => a + num(s.reward), 0);
  const wds = rows('Withdrawals').filter(w => w.status === 'pending');
  return {
    users: users.length, usersToday: users.filter(u => u.created.slice(0, 10) === t).length,
    activeToday: users.filter(u => u.lastSeen.slice(0, 10) === t).length,
    pendingSubs: subs.filter(s => s.status === 'pending').length,
    pendingWds: wds.length, pendingWdsSum: r2(wds.reduce((a, w) => a + num(w.amount), 0)),
    approved: approved.length, income: r2(income), toUsers: r2(toUsers), refPaid: r2(refPaid),
    bonusPaid: r2(bonusPaid), profit: r2(income - toUsers - refPaid - bonusPaid),
    withdrawn: r2(paidOut), liabilities: r2(liabilities), currency: setting('currency')
  };
}

function aSubs(req) {
  const status = clean(req.status, 20) || 'pending';
  const um = userMap(), tm = taskMap();
  return rows('Subs').filter(s => status === 'all' || s.status === status)
    .map(s => ({
      id: s.id, status: s.status, user: um[s.userId] ? um[s.userId].email : '?', userId: s.userId,
      userStatus: um[s.userId] ? um[s.userId].status : '',
      task: tm[s.taskId] ? tm[s.taskId].title : '?', reward: r2(s.reward), refReward: r2(s.refReward),
      payout: r2(s.payout), hasFile: !!s.fileId, note: s.userNote, comment: s.comment,
      partnerOk: s.partnerOk, date: s.submittedAt || s.clickedAt, decidedAt: s.decidedAt,
      referrer: um[s.userId] && um[s.userId].referrerId && um[um[s.userId].referrerId] ?
        um[um[s.userId].referrerId].email : ''
    }))
    .sort((a, b) => status === 'pending' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date))
    .slice(0, 300);
}

function aFile(req) {
  const s = find('Subs', 'id', clean(req.id, 20));
  if (!s || !s.fileId) fail('Скриншот не найден');
  const f = DriveApp.getFileById(s.fileId);
  const blob = f.getBlob();
  return {
    dataUrl: 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()),
    driveUrl: f.getUrl()
  };
}

function cancelSubLedger(subId) {
  const touched = {};
  rows('Ledger').forEach(l => {
    if (l.subId === subId && l.status !== 'cancelled') {
      l.status = 'cancelled';
      save('Ledger', l);
      touched[l.userId] = 1;
    }
  });
  Object.keys(touched).forEach(recalc);
}

function approveSub(s, admin) {
  const t = find('Tasks', 'id', s.taskId) || { title: '?', holdDays: 0 };
  const u = find('Users', 'id', s.userId);
  const holdDays = num(t.holdDays);
  const st = holdDays > 0 ? 'hold' : 'done';
  const rel = holdDays > 0 ? addDays(holdDays) : '';
  s.status = 'approved'; s.decidedAt = now(); s.comment = ''; s.adminId = admin.email;
  save('Subs', s);
  addLedger({ userId: s.userId, amount: s.reward, type: 'task', status: st, releaseAt: rel, subId: s.id,
    comment: 'Задание: ' + t.title, adminId: admin.email });
  recalc(s.userId);
  if (u && u.referrerId && num(s.refReward) > 0) {
    const r = find('Users', 'id', u.referrerId);
    if (r && r.status === 'active') {
      addLedger({ userId: r.id, amount: s.refReward, type: 'ref', status: st, releaseAt: rel, subId: s.id,
        fromId: u.id, comment: 'Друг ' + maskEmail(u.email) + ' выполнил: ' + t.title, adminId: admin.email });
      recalc(r.id);
    }
  }
  t.doneCount = num(t.doneCount) + 1;
  if (t._row) save('Tasks', t);
}

function aDecide(req, admin) {
  const ids = [].concat(req.ids || req.id || []);
  const decision = req.decision;
  if (['approve', 'reject', 'rework'].indexOf(decision) < 0) fail('Неверное решение');
  let n = 0;
  ids.forEach(id => {
    const s = find('Subs', 'id', clean(id, 20));
    if (!s) return;
    if (decision === 'approve') {
      if (s.status === 'approved') return;
      approveSub(s, admin);
    } else {
      if (s.status === 'approved') {
        cancelSubLedger(s.id);
        const t = find('Tasks', 'id', s.taskId);
        if (t) { t.doneCount = Math.max(0, num(t.doneCount) - 1); save('Tasks', t); }
      }
      s.status = decision === 'reject' ? 'rejected' : 'rework';
      s.comment = clean(req.comment, 300);
      s.decidedAt = now(); s.adminId = admin.email;
      save('Subs', s);
    }
    n++;
    log(admin, 'Отчёт: ' + decision, s.id + ' ' + (req.comment || ''));
  });
  return { n };
}

function aUsers(req) {
  const q = clean(req.q, 100).toLowerCase();
  const um = userMap();
  const refCount = {};
  rows('Users').forEach(u => { if (u.referrerId) refCount[u.referrerId] = (refCount[u.referrerId] || 0) + 1; });
  return rows('Users').filter(u => !q || u.email.indexOf(q) >= 0 || u.name.toLowerCase().indexOf(q) >= 0 ||
      u.id === q || u.refCode.toLowerCase() === q)
    .sort((a, b) => b.created.localeCompare(a.created)).slice(0, 300)
    .map(u => ({ id: u.id, email: u.email, name: u.name, role: u.role, status: u.status,
      balance: r2(u.balance), hold: r2(u.hold), earned: r2(u.earned), refEarned: r2(u.refEarned),
      refs: refCount[u.id] || 0, referrer: u.referrerId && um[u.referrerId] ? um[u.referrerId].email : '',
      created: u.created, lastSeen: u.lastSeen }));
}

function aUser(req) {
  const u = find('Users', 'id', clean(req.id, 20));
  if (!u) fail('Пользователь не найден');
  const tm = taskMap(), um = userMap();
  return {
    user: { id: u.id, email: u.email, name: u.name, role: u.role, status: u.status, banReason: u.banReason,
      balance: r2(u.balance), hold: r2(u.hold), earned: r2(u.earned), refEarned: r2(u.refEarned),
      refCode: u.refCode, note: u.note, created: u.created, lastSeen: u.lastSeen, bonusStreak: u.bonusStreak,
      referrer: u.referrerId && um[u.referrerId] ? um[u.referrerId].email : '' },
    ledger: rows('Ledger').filter(l => l.userId === u.id).sort((a, b) => b.created.localeCompare(a.created))
      .map(l => ({ id: l.id, amount: r2(l.amount), type: l.type, status: l.status, releaseAt: l.releaseAt,
        comment: l.comment, adminId: l.adminId, created: l.created })),
    subs: rows('Subs').filter(s => s.userId === u.id)
      .map(s => ({ id: s.id, task: tm[s.taskId] ? tm[s.taskId].title : '?', status: s.status,
        reward: r2(s.reward), date: s.submittedAt || s.clickedAt, hasFile: !!s.fileId })),
    refs: rows('Users').filter(f => f.referrerId === u.id).map(f => ({ id: f.id, email: f.email,
      status: f.status, earned: r2(f.earned), created: f.created }))
  };
}

function aAdjust(req, admin) {
  const u = find('Users', 'id', clean(req.userId, 20));
  if (!u) fail('Пользователь не найден');
  const amount = r2(req.amount);
  if (!amount) fail('Укажите сумму (минус — списание)');
  const days = num(req.holdDays);
  const comment = clean(req.comment, 200) || (amount > 0 ? 'Начисление от администрации' : 'Списание администрацией');
  addLedger({ userId: u.id, amount, type: 'adjust', status: days > 0 ? 'hold' : 'done',
    releaseAt: days > 0 ? addDays(days) : '', comment, adminId: admin.email });
  recalc(u.id);
  log(admin, 'Корректировка баланса', u.email + ': ' + amount + ' (' + comment + ')');
  return { ok: 1 };
}

function aBan(req, admin) {
  const u = find('Users', 'id', clean(req.userId, 20));
  if (!u) fail('Пользователь не найден');
  if (u.role === 'admin') fail('Нельзя заблокировать администратора');
  u.status = 'banned';
  u.banReason = clean(req.reason, 200);
  save('Users', u);
  if (req.wipe) {
    rows('Ledger').forEach(l => {
      if (l.userId === u.id && l.status === 'hold') { l.status = 'cancelled'; save('Ledger', l); }
    });
    recalc(u.id);
    if (num(u.balance) > 0) {
      addLedger({ userId: u.id, amount: -num(u.balance), type: 'adjust', comment: 'Обнуление при блокировке',
        adminId: admin.email });
      recalc(u.id);
    }
  }
  log(admin, 'Бан', u.email + ': ' + u.banReason + (req.wipe ? ' (баланс обнулён)' : ''));
  return { ok: 1 };
}

function aUnban(req, admin) {
  const u = find('Users', 'id', clean(req.userId, 20));
  if (!u) fail('Пользователь не найден');
  u.status = 'active'; u.banReason = '';
  save('Users', u);
  log(admin, 'Разбан', u.email);
  return { ok: 1 };
}

function aUserSave(req, admin) {
  const u = find('Users', 'id', clean(req.userId, 20));
  if (!u) fail('Пользователь не найден');
  if (req.note !== undefined) u.note = clean(req.note, 500);
  if (req.role && ['user', 'admin'].indexOf(req.role) >= 0 && u.id !== admin.id) u.role = req.role;
  if (req.password) {
    if (String(req.password).length < 6) fail('Пароль — минимум 6 символов');
    u.salt = uid(16); u.passHash = hash(String(req.password), u.salt);
  }
  save('Users', u);
  log(admin, 'Изменение пользователя', u.email + (req.password ? ' (новый пароль)' : '') + (req.role ? ' роль ' + req.role : ''));
  return { ok: 1 };
}

function aTasks() {
  return rows('Tasks').slice().sort((a, b) => num(a.sort) - num(b.sort)).map(t => {
    const o = {};
    SCHEMA.Tasks.forEach(k => { o[k] = t[k]; });
    return o;
  });
}

function calcRewards(t) {
  const payout = num(t.payout);
  if (t.reward === '' || t.reward === undefined) t.reward = r2(payout * num(setting('userShare')) / 100);
  if (t.refReward === '' || t.refReward === undefined) {
    const base = setting('refBase') === 'reward' ? num(t.reward) : payout;
    t.refReward = r2(base * num(setting('refShare')) / 100);
  }
}

function aSaveTask(req, admin) {
  const d = req.task || {};
  let t = d.id ? find('Tasks', 'id', d.id) : null;
  const isNew = !t;
  if (!t) t = { id: uid(8), doneCount: 0, created: now() };
  ['active', 'category', 'logo', 'title', 'short', 'url', 'badge'].forEach(k => { t[k] = clean(d[k], 500); });
  t.steps = clean(d.steps, 3000);
  ['sort', 'payout', 'holdDays', 'limitTotal'].forEach(k => { t[k] = r2(d[k]); });
  t.reward = d.reward === '' ? '' : r2(d.reward);
  t.refReward = d.refReward === '' ? '' : r2(d.refReward);
  t.active = d.active === 'yes' ? 'yes' : 'no';
  if (!t.title) fail('Укажите название');
  if (t.active === 'yes' && !/^https?:\/\//.test(t.url)) fail('Укажите реферальную ссылку (https://…)');
  calcRewards(t);
  if (isNew) insert('Tasks', t); else save('Tasks', t);
  log(admin, isNew ? 'Новое задание' : 'Изменение задания', t.title + ': ' + t.reward + ' / реф ' + t.refReward);
  return { id: t.id };
}

function aWds(req) {
  const status = clean(req.status, 20) || 'pending';
  const um = userMap();
  return rows('Withdrawals').filter(w => status === 'all' || w.status === status)
    .sort((a, b) => b.created.localeCompare(a.created)).slice(0, 300)
    .map(w => ({ id: w.id, userId: w.userId, user: um[w.userId] ? um[w.userId].email : '?',
      userStatus: um[w.userId] ? um[w.userId].status : '', amount: r2(w.amount), method: w.method,
      details: w.details, status: w.status, comment: w.comment, created: w.created, decidedAt: w.decidedAt }));
}

function aWdDecide(req, admin) {
  const w = find('Withdrawals', 'id', clean(req.id, 20));
  if (!w) fail('Заявка не найдена');
  if (w.status !== 'pending') fail('Заявка уже обработана');
  if (req.decision === 'paid') {
    w.status = 'paid';
  } else if (req.decision === 'rejected') {
    w.status = 'rejected';
    const l = find('Ledger', 'id', w.ledgerId);
    if (l) { l.status = 'cancelled'; l.comment += ' (отклонено, возврат)'; save('Ledger', l); }
    recalc(w.userId);
  } else fail('Неверное решение');
  w.comment = clean(req.comment, 300);
  w.decidedAt = now();
  save('Withdrawals', w);
  const u = find('Users', 'id', w.userId);
  log(admin, 'Вывод: ' + w.status, (u ? u.email : w.userId) + ' ' + w.amount + ' ' + w.method);
  return { ok: 1 };
}

function aLedger(req) {
  const um = userMap();
  const type = clean(req.type, 20), status = clean(req.status, 20);
  return rows('Ledger').filter(l => (!type || l.type === type) && (!status || l.status === status))
    .sort((a, b) => b.created.localeCompare(a.created)).slice(0, 400)
    .map(l => ({ id: l.id, userId: l.userId, user: um[l.userId] ? um[l.userId].email : '?', amount: r2(l.amount),
      type: l.type, status: l.status, releaseAt: l.releaseAt, comment: l.comment, adminId: l.adminId,
      created: l.created }));
}

function aLedgerAct(req, admin) {
  const l = find('Ledger', 'id', clean(req.id, 20));
  if (!l) fail('Запись не найдена');
  if (req.act === 'release') {
    if (l.status !== 'hold') fail('Запись не в холде');
    l.status = 'done'; l.releaseAt = now();
  } else if (req.act === 'cancel') {
    if (l.status === 'cancelled') fail('Уже отменено');
    if (l.type === 'withdraw') fail('Вывод отменяйте через раздел «Выводы»');
    l.status = 'cancelled';
  } else fail('Неверное действие');
  save('Ledger', l);
  recalc(l.userId);
  log(admin, 'Начисление: ' + req.act, l.id + ' ' + l.amount + ' ' + l.comment);
  return { ok: 1 };
}

function aSettings() {
  return rows('Settings').map(r => ({ key: r.key, value: r.value, description: r.description }));
}

function aSaveSettings(req, admin) {
  const d = req.settings || {};
  rows('Settings').forEach(r => {
    if (d[r.key] !== undefined && String(d[r.key]) !== r.value) {
      log(admin, 'Настройка', r.key + ': ' + r.value + ' → ' + d[r.key]);
      r.value = clean(d[r.key], 2000);
      save('Settings', r);
    }
  });
  return { ok: 1 };
}

function aLog() {
  return rows('Log').slice(-300).reverse().map(l => ({ time: l.time, admin: l.adminId, action: l.action,
    details: l.details }));
}

function aRecalc(req, admin) {
  const n = releaseHolds();
  rows('Users').forEach(u => recalc(u.id));
  log(admin, 'Пересчёт балансов', 'снято с холда у ' + n + ' польз.');
  return { released: n };
}

/* ============================ УСТАНОВКА ============================ */

function setup() {
  const book = SpreadsheetApp.getActive();
  const props = PropertiesService.getScriptProperties();
  props.setProperty('SHEET_ID', book.getId());

  Object.keys(SCHEMA).forEach(name => {
    let sh = book.getSheetByName(name);
    if (!sh) sh = book.insertSheet(name);
    const head = SCHEMA[name];
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#e8f5e9');
    sh.setFrozenRows(1);
    sh.getRange(1, 1, sh.getMaxRows(), head.length).setNumberFormat('@'); // всё храним как текст
  });
  const def = book.getSheetByName('Лист1') || book.getSheetByName('Sheet1');
  if (def && book.getSheets().length > 1) book.deleteSheet(def);

  const have = rows('Settings').map(r => r.key);
  DEFAULT_SETTINGS.forEach(([key, value, description]) => {
    if (have.indexOf(key) < 0) {
      insert('Settings', { key, value: key === 'postbackKey' ? uid(20) : value, description });
    }
  });
  MEMO._settings = null;

  if (!props.getProperty('FOLDER_ID')) {
    props.setProperty('FOLDER_ID', DriveApp.createFolder('Биржа заданий — скриншоты').getId());
  }

  const email = SETUP_ADMIN_EMAIL.toLowerCase();
  if (!find('Users', 'email', email)) {
    const salt = uid(16);
    insert('Users', {
      id: uid(10), email, name: 'Админ', passHash: hash(SETUP_ADMIN_PASSWORD, salt), salt,
      refCode: uid(6).toUpperCase(), referrerId: '', role: 'admin', status: 'active', banReason: '',
      balance: 0, hold: 0, earned: 0, refEarned: 0, bonusStreak: 0, bonusLast: '', created: now(),
      lastSeen: now(), note: ''
    });
  }

  if (!rows('Tasks').length) seedTasks();

  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('releaseHolds').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('cleanSessions').timeBased().everyDays(1).atHour(4).create();
  Logger.log('Готово! Теперь: Развернуть → Новое развертывание → Веб-приложение (от имени: Я, доступ: Все).');
}

function seedTasks() {
  const steps = 'Нажмите «Перейти к выполнению» и зарегистрируйтесь по ссылке\n' +
    'Подтвердите e-mail из письма\nЗаполните профиль полностью (это важно для получения опросов)\n' +
    'Сделайте скриншот страницы личного кабинета, где видно ваш аккаунт\n' +
    'Вернитесь сюда и загрузите скриншот';
  const list = [
    ['📊', 'Fortunable', 'Регистрация в сервисе платных опросов', 'https://fortunable.com/'],
    ['🦙', 'SurveyLama', 'Регистрация и заполнение профиля', 'https://surveylama.com/uk'],
    ['👑', 'King Opinion', 'Регистрация на панели опросов', 'https://www.kingopinion.com/uk/'],
    ['🏙️', 'Metro Opinion', 'Регистрация и первый опрос', 'https://member.metroopinion.com/'],
    ['📝', 'Surveoo', 'Регистрация в сервисе опросов', 'https://www.surveoo.com/uk/'],
    ['🌍', 'Ipsos iSay', 'Регистрация на международной панели', 'https://www.ipsosisay.com/en-us']
  ];
  list.forEach((x, i) => {
    const t = { id: uid(8), active: 'no', sort: i + 1, category: 'Опросы', logo: x[0], title: x[1], short: x[2],
      steps, url: x[3], payout: 0, reward: '', refReward: '', holdDays: 0, badge: '', limitTotal: 0,
      doneCount: 0, created: now() };
    calcRewards(t);
    insert('Tasks', t);
  });
}
