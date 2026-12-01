// Запуск без установки зависимостей: node --test scripts/notifications.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Script } from 'node:vm';

const client = new Script(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), { filename: 'client.js' });
const noop = () => {};
const debugKey = 'dsh-approval-reminder:debug';
const logKey = 'dsh-approval-reminder:log';
const desktop = { url: 'dsh-app://app/', platform: 'Win32', protocolVersion: 1 };

// Каждый источник Cordis публикует только свои изменения: навигация не имитирует новый статус.
function observable(initial) {
  let value = initial;
  const listeners = new Set();
  return {
    getSnapshot: () => value,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish(next) {
      value = next;
      for (const listener of listeners) listener();
    },
  };
}

// Запускает реальную фабрику клиента в отдельном окне без DOM, сети, динамиков и системных баннеров.
function start(t, preferences = {}, options = {}) {
  const current = observable({ key: 'A' });
  const panelInfo = observable({ activePanelId: null });
  const sessionStatus = observable(new Map());
  const notifications = [];
  const opened = [];
  const requests = [];
  const warnings = [];
  const disposers = [];
  const storage = new Map(options.storedLog ? [[logKey, options.storedLog]] : []);
  let settings;
  let tones = 0;
  let focused = true;
  let focusCalls = 0;
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible', hasFocus: () => focused });
  window.navigator = { platform: options.platform ?? 'Win32' };
  window.top = options.subframe ? {} : window;
  window.location = new URL(options.url ?? 'https://web.example.invalid/');
  if (options.protocolVersion !== undefined) window.dshDesktop = { protocolVersion: options.protocolVersion };
  // Этот fetch никогда не обращается в сеть: записывает вызовы и моделирует отказ моста.
  if (!options.noFetch) window.fetch = async (url, init) => {
    requests.push({ url, init });
    if (options.bridgeError) throw options.bridgeError;
    return { ok: true, status: 204 };
  };

  // Имитирует реальное событие окна независимо от visibilitychange документа.
  function focus(value) {
    focused = value;
    window.dispatchEvent(new Event(value ? 'focus' : 'blur'));
  }
  window.focus = () => { focusCalls++; focus(true); };
  window.localStorage = { getItem: key => preferences[key] ?? null };
  window.sessionStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)) };
  window.AudioContext = class {
    state = 'running';
    currentTime = 0;
    createOscillator() {
      return { frequency: {}, connect: noop, start: () => { tones++; }, stop: noop };
    }
    createGain() {
      return { connect: noop, gain: { setValueAtTime: noop, linearRampToValueAtTime: noop, exponentialRampToValueAtTime: noop } };
    }
    async close() {}
  };
  class Notification {
    static permission = options.permission ?? 'granted';
    closed = false;
    constructor(title, init) {
      if (options.constructorError) throw options.constructorError;
      this.title = title;
      Object.assign(this, init);
      notifications.push(this);
    }
    close() { this.closed = true; }
  }

  window.Notification = Notification;
  const services = {
    uiSession: { adapter: { current }, sessionStatus },
    layout: { panelInfo },
    uiWorkspace: { openSession(id) { opened.push(id); current.publish({ key: id }); panelInfo.publish({ activePanelId: null }); } },
    sessions: { list: observable({ byId: { A: { displayTitle: 'Чат A' }, B: { displayTitle: 'Чат B' }, C: { origin: 'subagent' } } }) },
    locale: { register: () => noop, bind: () => (key, params) => params?.title ?? key, resolveText: text => text.ru ?? text },
    slots: { inject: (_key, register) => register(), register(entry) { settings = entry.inject(); return noop; } },
  };
  const ctx = {
    ...services,
    get: name => services[name],
    inject(names, run) { if (names.every(name => name in services)) run(ctx); return noop; },
    effect(run) { const dispose = run() ?? noop; disposers.push(dispose); return dispose; },
  };
  t.after(() => {
    for (const dispose of disposers.reverse()) dispose();
    if (options.constructorError) {
      assert.ok(warnings.every(args => args.includes(options.constructorError)), 'Не должно быть посторонних ошибок');
    } else {
      assert.deepEqual(warnings, [], 'Клиент не должен скрывать ошибки каналов напоминания');
    }
  });
  window.__ModuleLoader__ = { load({ factory }) {
    const plugin = factory(name => {
      assert.equal(name, 'react');
      return { createElement: () => assert.fail('Тест не должен рендерить UI') };
    });
    plugin.apply(ctx);
  } };
  client.runInNewContext({ window, document, Event, Notification, console: { debug: noop, warn: (...args) => warnings.push(args) } });
  document.dispatchEvent(new Event('pointerdown')); // Разблокировать тестовый AudioContext штатным жестом.

  // Заменяет запись одной сессии, сохраняя остальные одновременно ожидающие взаимодействия.
  function status(id, entry) {
    sessionStatus.publish(new Map(sessionStatus.getSnapshot()).set(id, entry));
  }
  return {
    notifications, opened, requests, status, focus,
    sendTest: () => settings.sendTest(),
    log: () => storage.get(logKey),
    tags: () => notifications.map(n => n.tag),
    get tones() { return tones; },
    get focusCalls() { return focusCalls; },
    select: id => current.publish({ key: id }),
    panel: id => panelInfo.publish({ activePanelId: id }),
    visibility(value) { document.visibilityState = value; document.dispatchEvent(new Event('visibilitychange')); },
    pending(id, kind, key = 'request-1') {
      const copy = kind === 'approval' ? { reason: 'Нужно разрешение' } : { questions: [{ question: 'Какой вариант?' }] };
      status(id, { pendingInteraction: { sessionId: id, kind, key, ...copy } });
    },
  };
}

for (const [kind, reason] of [['question', 'Какой вариант?'], ['approval', 'Нужно разрешение']]) {
  test(`В видимом A свой ${kind} не создаёт баннер, но ${kind} из B создаёт`, t => {
    const h = start(t);
    h.pending('A', kind);
    assert.deepEqual(h.tags(), []);
    assert.equal(h.tones, 2, 'Для своего запроса звучит сигнал на странице');
    h.pending('B', kind);
    assert.deepEqual(h.tags(), [`dsh-${kind}:B`]);
    const [banner] = h.notifications;
    assert.ok(banner.body.includes(reason));
    assert.ok(banner.body.includes('Чат B'));
    assert.equal(banner.requireInteraction, true);
    assert.equal(h.tones, 2, 'Глобальный сигнал по умолчанию выключен');
  });
}

for (const [event, leave] of [['blur', h => h.focus(false)], ['visibilitychange', h => h.visibility('hidden')]]) {
  test(`${event}: даже запрос выбранного A получает баннер`, t => {
    const h = start(t);
    h.pending('A', 'approval');
    assert.deepEqual(h.tags(), []);
    leave(h);
    assert.deepEqual(h.tags(), ['dsh-approval:A']);
    h.pending('B', 'question');
    assert.deepEqual(h.tags(), ['dsh-approval:A', 'dsh-question:B']);
  });
}

test('Уход из A в B с нерешённым вопросом создаёт баннер без нового снимка статусов', t => {
  const h = start(t);
  h.pending('A', 'question');
  assert.deepEqual(h.tags(), []);
  h.select('B');
  assert.deepEqual(h.tags(), ['dsh-question:A']);
  h.status('A', {});
  assert.equal(h.notifications[0].closed, true, 'Ответ закрывает баннер без навигации');
});

test('Центральная панель скрывает чат, даже если его ключ не изменился', t => {
  const h = start(t);
  h.pending('A', 'question');
  h.panel('settings');
  assert.deepEqual(h.tags(), ['dsh-question:A']);
  h.panel(null);
  assert.equal(h.notifications[0].closed, true);
});

test('Возврат фокуса в A сохраняет чужие баннеры; открытие B закрывает только B', t => {
  const h = start(t);
  h.focus(false);
  h.pending('B', 'question');
  h.pending('C', 'approval');
  assert.deepEqual(h.tags(), ['dsh-question:B', 'dsh-approval:C']);
  const [b, c] = h.notifications;
  h.focus(true);
  assert.equal(b.closed, false);
  assert.equal(c.closed, false);
  h.select('B');
  assert.equal(b.closed, true);
  assert.equal(c.closed, false);
  assert.equal(h.tones, 0, 'Уже доставленный вопрос не должен снова прозвучать в B');
});

test('Клик открывает нужный чат и фокусирует окно; тот же запрос не появляется повторно', t => {
  const h = start(t);
  h.focus(false);
  h.pending('B', 'approval');
  h.pending('B', 'approval');
  assert.deepEqual(h.tags(), ['dsh-approval:B']);
  const [first] = h.notifications;
  first.onclick();
  assert.deepEqual(h.opened, ['B']);
  assert.equal(h.focusCalls, 1);
  assert.equal(first.closed, true);
  h.select('A');
  h.pending('B', 'approval');
  assert.deepEqual(h.tags(), ['dsh-approval:B']);
  h.pending('B', 'approval', 'request-2');
  assert.deepEqual(h.tags(), ['dsh-approval:B', 'dsh-approval:B'], 'Новый ключ напоминает заново');
  assert.equal(h.notifications[1].closed, false);
});

test('Для обычных session-UUID тег умещается в WinRT; клик сохраняет полный ID', t => {
  const h = start(t);
  const ids = ['session-00000000-0000-4000-8000-000000000001', 'session-00000000-0000-4000-8000-000000000002'];
  for (const id of ids) {
    h.pending(id, 'question', 'ask-1');
    h.pending(id, 'approval', 'approve-2');
    h.status(id, { running: true });
    h.status(id, { running: false });
  }
  const tags = h.tags();
  assert.equal(new Set(tags).size, 6, 'Теги разных чатов и видов не заменяют чужие баннеры');
  assert.ok(tags.every(tag => /^[\x21-\x7e]{1,16}$/.test(tag)));
  h.pending(ids[0], 'question', 'next');
  assert.equal(h.tags().at(-1), tags[0], 'Тег чата не меняется между вопросами');
  h.notifications.at(-1).onclick();
  assert.deepEqual(h.opened, [ids[0]], 'Сокращение системного тега не изменяет адрес чата');
});

for (const enabled of [true, false]) {
  test(`Завершения ${enabled ? 'включены по умолчанию' : 'выключены'}: отдельные каналы A и B, без субагентов`, t => {
    const h = start(t, enabled ? {} : { 'dsh-approval-reminder:task-finished': '0' });
    for (const id of ['A', 'B', 'C']) h.status(id, { running: false });
    assert.deepEqual(h.tags(), [], 'Первый снимок простоя не является переходом');
    assert.equal(h.tones, 0);
    for (const id of ['A', 'B', 'C']) h.status(id, { running: true });
    for (const id of ['A', 'B', 'C']) h.status(id, { running: false });
    h.status('B', { running: false }); // Повтор idle не завершает ещё одну задачу.
    assert.deepEqual(h.tags(), enabled ? ['dsh-done:B'] : []);
    assert.equal(h.tones, enabled ? 2 : 0);
    if (enabled) {
      const [banner] = h.notifications;
      assert.ok(!banner.requireInteraction, 'Завершение не требует ответа');
      h.select('B');
      assert.equal(banner.closed, true);
    }
  });
}

// Событие-заглушка проверяет маршрутизацию, не фактическую активацию окна Windows.
function click(banner, extra = {}) {
  banner.onclick?.({ type: 'click', isTrusted: true, target: banner, currentTarget: banner, ...extra });
}

for (const kind of ['question', 'approval', 'done']) {
  test(`DSH Desktop: только клик по ${kind} в фоне запрашивает окно; ID не передаётся`, async t => {
    const h = start(t, { [debugKey]: '1' }, desktop);
    h.focus(false);
    if (kind === 'done') {
      h.status('B', { running: true });
      h.status('B', { running: false });
    } else h.pending('B', kind);
    const [banner] = h.notifications;
    banner.onshow();
    assert.deepEqual(h.requests, []);
    assert.equal(h.focusCalls, 0);
    click(banner);
    click(banner);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(h.opened, ['B']);
    assert.equal(h.requests.length, 1);
    const [{ url, init }] = h.requests;
    assert.equal(url, '/api/approval-reminder/activate');
    assert.equal(init.method, 'POST');
    assert.deepEqual(Object.entries(init.headers), [['x-dsh-reminder-click', '1']]);
    assert.equal(init.body, undefined);
    assert.equal(routes(h, kind).at(-1), 'activation-accepted');
  });
}

test('Видимое окно, Edge, другая ОС, вложенный фрейм и синтетический клик не запрашивают Desktop', t => {
  for (const [options, focused, extra] of [
    [desktop, true, {}], [{ ...desktop, url: 'http://127.0.0.1/' }, false, {}],
    [{ ...desktop, platform: 'Linux x86_64' }, false, {}], [{ ...desktop, subframe: true }, false, {}],
    [{ ...desktop, protocolVersion: undefined }, false, {}], [desktop, false, { isTrusted: false }],
    [desktop, false, { currentTarget: {} }],
  ]) {
    const h = start(t, {}, options);
    h.focus(focused);
    h.pending('B', 'question');
    click(h.notifications[0], extra);
    assert.deepEqual(h.opened, ['B']);
    assert.deepEqual(h.requests, []);
  }
});

test('Закрытие рабочего баннера и клик по тесту не поднимают окно', t => {
  const h = start(t, {}, desktop);
  h.focus(false);
  h.pending('B', 'question');
  h.notifications[0].onclose();
  h.sendTest();
  click(h.notifications[1]);
  assert.deepEqual(h.opened, []);
  assert.deepEqual(h.requests, []);
});

test('Отказ локального моста не мешает выбору чата и не приводит к повторам', async t => {
  const h = start(t, { [debugKey]: '1' }, { ...desktop, bridgeError: new Error('недоступно') });
  h.focus(false);
  h.pending('B', 'question');
  click(h.notifications[0]);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(h.opened, ['B']);
  assert.equal(h.requests.length, 1);
  assert.equal(routes(h, 'question').at(-1), 'activation-failed');
});

// Читает настоящий формат журнала из изолированного sessionStorage, а не из console.debug.
function routes(h, kind) {
  const trace = JSON.parse(h.log() ?? '[]').filter(e => e.label === 'trace');
  for (const e of trace) {
    assert.deepEqual(Object.keys(e).sort(), ['at', 'details', 'label']);
    assert.equal(typeof e.at, 'string');
    assert.ok(Number.isFinite(Date.parse(e.at)));
    assert.deepEqual(Object.keys(e.details).sort(), ['kind', 'route']);
    assert.ok(['start', 'test', 'question', 'approval', 'done'].includes(e.details.kind));
    assert.ok(['watching', 'unavailable', 'foreground', 'foreground-muted', 'background', 'no-permission', 'created', 'show', 'error', 'opened', 'closed', 'activation-request', 'activation-accepted', 'activation-failed'].includes(e.details.route));
  }
  return trace.filter(e => e.details.kind === kind).map(e => e.details.route);
}

test('Без согласия журнал не создаётся и старые записи не меняются', t => {
  const h = start(t);
  h.pending('B', 'question');
  assert.equal(h.log(), undefined);
  const old = JSON.stringify([{ at: '2026-01-02T03:04:05Z', label: 'old', details: {} }]);
  const off = start(t, { [debugKey]: '0' }, { storedLog: old });
  off.sendTest();
  assert.equal(off.log(), old);
});

test('Видимый A: вопрос B идёт в фон; created без onshow не означает show', t => {
  const legacy = { at: '2026-01-02T03:04:05Z', label: 'old', details: {} };
  const h = start(t, { [debugKey]: '1' }, { storedLog: JSON.stringify([legacy]) });
  assert.deepEqual(routes(h, 'start'), ['watching']);
  assert.deepEqual(JSON.parse(h.log())[0], legacy);
  h.pending('B', 'question');
  assert.deepEqual(routes(h, 'question'), ['background', 'created']);
  h.notifications[0].onerror(new Event('error'));
  assert.deepEqual(routes(h, 'question'), ['background', 'created', 'error']);
});

test('Вопрос в самом A: foreground, а при уходе из A в B — background и created', t => {
  const h = start(t, { [debugKey]: '1' });
  h.pending('A', 'question');
  assert.deepEqual(routes(h, 'question'), ['foreground']);
  h.select('B');
  assert.deepEqual(routes(h, 'question'), ['foreground', 'background', 'created']);
  const [banner] = h.notifications;
  banner.onshow(new Event('show'));
  banner.onclick();
  banner.onclose(new Event('close'));
  assert.deepEqual(routes(h, 'question'), ['foreground', 'background', 'created', 'show', 'opened', 'closed']);
});

test('Отключённый сигнал в открытом чате отличим от запрета системного уведомления', t => {
  const h = start(t, { [debugKey]: '1', 'dsh-approval-reminder:in-page-chime': '0' }, { permission: 'denied' });
  h.pending('A', 'approval');
  assert.deepEqual(routes(h, 'approval'), ['foreground-muted']);
  h.select('B');
  assert.equal(routes(h, 'approval').at(-1), 'no-permission');
  assert.equal(h.sendTest(), false);
  assert.deepEqual(routes(h, 'test'), ['no-permission']);
  assert.deepEqual(h.notifications, []);
});

test('Синхронный отказ конструктора: error без created, show или содержимого запроса', t => {
  const h = start(t, { [debugKey]: '1' }, { constructorError: new Error('закрытый-текст-исключения') });
  h.status('B', {pendingInteraction: { kind: 'approval', sessionId: 'B', key: 'закрытый-ключ',
    reason: 'закрытая-причина', toolName: 'закрытый-инструмент', arguments: { path: 'закрытый-путь' } }});
  assert.deepEqual(routes(h, 'approval'), ['background', 'error']);
  assert.equal(h.sendTest(), false);
  assert.deepEqual(routes(h, 'test'), ['error']);
  assert.doesNotMatch(h.log(), /закрыт|Чат B/);
});

test('Журнал: сообщения тестового баннера, вопроса и завершения различимы и обезличены', t => {
  const h = start(t, { [debugKey]: '1' });
  assert.equal(h.sendTest(), true);
  assert.deepEqual(routes(h, 'test'), ['created']);
  const chat = 'закрытый-id-чата';
  h.status(chat, { running: true, pendingInteraction: { kind: 'question', sessionId: chat, key: 'закрытый-ключ',
    questions: [{ question: 'закрытый-вопрос', options: [{ label: 'закрытый-ответ' }] }] } });
  assert.deepEqual(routes(h, 'question'), ['background', 'created']);
  h.status(chat, {running: false});
  assert.deepEqual(routes(h, 'done'), ['background', 'created']);
  assert.doesNotMatch(h.log(), /закрыт/);
});
