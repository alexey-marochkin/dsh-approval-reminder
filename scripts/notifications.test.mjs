// Запуск без установки зависимостей: node --test scripts/notifications.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Script } from 'node:vm';

const client = new Script(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), { filename: 'client.js' });
const noop = () => {};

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
function start(t, preferences = {}) {
  const current = observable({ key: 'A' });
  const panelInfo = observable({ activePanelId: null });
  const sessionStatus = observable(new Map());
  const notifications = [];
  const opened = [];
  const warnings = [];
  const disposers = [];
  let tones = 0;
  let focused = true;
  let focusCalls = 0;
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible', hasFocus: () => focused });

  // Имитирует реальное событие окна независимо от visibilitychange документа.
  function focus(value) {
    focused = value;
    window.dispatchEvent(new Event(value ? 'focus' : 'blur'));
  }
  window.focus = () => { focusCalls++; focus(true); };
  window.localStorage = { getItem: key => preferences[key] ?? null };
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
    static permission = 'granted';
    closed = false;
    constructor(title, options) {
      this.title = title;
      Object.assign(this, options);
      notifications.push(this);
    }
    close() { this.closed = true; }
  }

  const services = {
    uiSession: { adapter: { current }, sessionStatus },
    layout: { panelInfo },
    uiWorkspace: { openSession(id) { opened.push(id); current.publish({ key: id }); panelInfo.publish({ activePanelId: null }); } },
    sessions: { list: observable({ byId: { A: { displayTitle: 'Чат A' }, B: { displayTitle: 'Чат B' }, C: { origin: 'subagent' } } }) },
    locale: { register: () => noop, bind: () => (key, params) => params?.title ?? key, resolveText: text => text.ru ?? text },
    slots: { inject: (_key, register) => register(), register: () => noop },
  };
  const ctx = {
    ...services,
    get: name => services[name],
    inject(names, run) { if (names.every(name => name in services)) run(ctx); return noop; },
    effect(run) { const dispose = run() ?? noop; disposers.push(dispose); return dispose; },
  };
  t.after(() => {
    for (const dispose of disposers.reverse()) dispose();
    assert.deepEqual(warnings, [], 'Клиент не должен скрывать ошибки каналов напоминания');
  });
  window.__ModuleLoader__ = { load({ factory }) {
    const plugin = factory(name => {
      assert.equal(name, 'react');
      return { createElement: () => assert.fail('Тест не должен рендерить UI') };
    });
    plugin.apply(ctx);
  } };
  client.runInNewContext({ window, document, Notification, console: { debug: noop, warn: (...args) => warnings.push(args) } });
  document.dispatchEvent(new Event('pointerdown')); // Разблокировать тестовый AudioContext штатным жестом.

  // Заменяет запись одной сессии, сохраняя остальные одновременно ожидающие взаимодействия.
  function status(id, entry) {
    sessionStatus.publish(new Map(sessionStatus.getSnapshot()).set(id, entry));
  }
  return {
    notifications, opened, status, focus,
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
