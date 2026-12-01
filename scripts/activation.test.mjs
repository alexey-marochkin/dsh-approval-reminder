import assert from 'node:assert/strict';
import test from 'node:test';
import { activateDesktop, registerActivation } from '../windows-activation.mjs';

const path = '/api/approval-reminder/activate';

// Только подставные DSH-сервисы, HTTP-объекты, ход часов и функция запуска: ни сети, ни процессов.
function fixture(options = {}) {
  const runtime = { platform: 'win32', versions: {electron: '44'}, connected: true,
    argv: ['electron', 'C:\\DSH\\@deepseek-ai\\dsh-desktop-host\\lib\\index.js'], env: {}, ...options.runtime };
  let route, dispose, calls = 0, time = 0;
  const connection = { allowsRemoteAuthorities: false, browserPeer: {id: 'browser'},
    admit: () => ({peer: {id: 'browser'}}), ...options.connection };
  const scope = { connection, webServer: {host: options.host ?? '127.0.0.1', register(r) {
    route = r; return () => { route = undefined; };
  }}, effect(setup) { dispose = setup(); } };
  registerActivation({inject(names, setup) { assert.deepEqual(names, ['webServer', 'connection']); setup(scope); }},
    runtime, async (...args) => { ++calls; assert.equal(args.length, 0); await options.activate?.(); }, () => time);
  return { runtime, connection, get route() { return route; }, get calls() { return calls; },
    advance(ms) { time += ms; }, dispose() { dispose?.(); },
    async post(overrides = {}, headers = {}) {
      let status;
      const req = {method: 'POST', url: path, socket: {remoteAddress: '::ffff:127.0.0.1'},
        headers: {'x-dsh-reminder-click': '1', 'content-length': '0', ...headers}, ...overrides};
      await route.handler(req, { setHeader() {}, writeHead(code) { status = code; }, end(...args) { assert.equal(args.length, 0); } });
      return status;
    } };
}

test('Точный маршрут принадлежит DSH; допуск получает исходный запрос, результат — пустой 204', async () => {
  let admitted;
  const f = fixture({connection: {admit(req) { admitted = req; return {peer: {id: 'browser'}}; }}});
  assert.equal(f.route.kind, 'exact'); assert.equal(f.route.path, path);
  assert.equal(await f.post(), 204); assert.equal(admitted.socket.remoteAddress, '::ffff:127.0.0.1');
  assert.equal(f.calls, 1); f.dispose(); assert.equal(f.route, undefined);
});

test('Нет маршрута вне локального Win32 Desktop child или на сетевом listener', () => {
  for (const runtime of [{platform: 'linux'}, {versions: {}}, {connected: false}, {argv: []},
    {argv: ['node', '/@deepseek-ai/dsh/lib/index.js']}, {argv: ['node', '/@deepseek-ai/dsh-desktop-host/lib/index.js.bak']},
    ...['SSH_CONNECTION', 'SSH_CLIENT', 'SSH_TTY'].map(key => ({env: {[key]: 'set'}}))]) {
    assert.equal(fixture({runtime}).route, undefined);
  }
  for (const host of ['0.0.0.0', '::', '192.0.2.1', '::ffff:192.0.2.1', 'localhost', '']) assert.equal(fixture({host}).route, undefined);
  for (const host of ['::1', '127.0.0.2', '::ffff:7f00:1']) assert.ok(fixture({host}).route);
  assert.equal(fixture({connection: {allowsRemoteAuthorities: true}}).route, undefined);
});

test('Допустим только пустой POST точного пути непосредственно от loopback и Desktop forwarder', async () => {
  const f = fixture();
  for (const [req, headers, expected] of [
    [{method: 'OPTIONS'}, {}, 405], [{method: 'GET'}, {}, 405], [{url: path + '?'}, {}, 400],
    [{url: path + '?session=1'}, {}, 400], [{url: path + '/'}, {}, 400],
    [{}, {'content-length': '3'}, 400], [{}, {'transfer-encoding': 'chunked'}, 400],
    [{}, {origin: 'dsh-app://app'}, 403], [{}, {origin: 'null'}, 403], [{}, {'sec-fetch-site': 'same-origin'}, 403],
    [{}, {'x-dsh-reminder-click': undefined}, 403], [{}, {'x-dsh-reminder-click': ['1','1']}, 403],
    [{socket: {remoteAddress: '::ffff:192.0.2.1'}}, {'x-forwarded-for': '127.0.0.1'}, 403], [{socket: undefined}, {}, 403],
  ]) assert.equal(await f.post(req, headers), expected);
  assert.equal(f.calls, 0);
  assert.equal(await f.post({socket: {remoteAddress: '::1'}}, {'content-length': undefined}), 204);
});

test('Допуск браузерного peer нельзя заменить API-peer или маркером; политика перепроверяется', async () => {
  for (const [result, expected] of [[{rejection: 401}, 401], [{rejection: 403}, 403], [{peer: {id: 'api'}}, 403]]) {
    const f = fixture({connection: {admit: () => result}}); assert.equal(await f.post(), expected); assert.equal(f.calls, 0);
  }
  const f = fixture(); f.connection.allowsRemoteAuthorities = true; assert.equal(await f.post(), 403);
  f.connection.allowsRemoteAuthorities = false; f.runtime.connected = false; assert.equal(await f.post(), 403); assert.equal(f.calls, 0);
});

test('Нет параллельных запусков или мгновенных повторов, в том числе при отказе ShellExecute', async () => {
  let finish;
  const f = fixture({activate: () => new Promise(resolve => { finish = resolve; })});
  const first = f.post(); f.advance(10000); assert.equal(await f.post(), 429); finish(); assert.equal(await first, 204);
  const refused = fixture({activate: () => { throw Error('failed'); }});
  assert.equal(await refused.post(), 503); assert.equal(await refused.post(), 429);
  refused.advance(1500); assert.equal(await refused.post(), 503); assert.equal(refused.calls, 2);
});

test('URI, команда, системный исполняемый файл и окружение фиксированы; PowerShell в тесте не запускается', async () => {
  const directory = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0';
  let calls = 0;
  await activateDesktop({SystemRoot: 'C:\\Windows', PATH: 'ignored', TOKEN: 'private', ELECTRON_RUN_AS_NODE: '1', PSModulePath: 'ignored'},
    async (exe, args, opts) => {
      ++calls; assert.equal(exe, directory + '\\powershell.exe');
      assert.deepEqual(args, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', "Start-Process -ErrorAction Stop -FilePath 'dsh://open'"]);
      assert.deepEqual(opts.env, {SystemRoot: 'C:\\Windows', WINDIR: 'C:\\Windows', PSModulePath: directory + '\\Modules'});
      assert.equal(opts.cwd, directory); assert.equal(opts.shell, false); assert.equal(opts.windowsHide, true); assert.ok(opts.timeout > 0);
    });
  assert.equal(calls, 1);
  for (const root of [undefined, 'Windows', '\\\\server\\windows', 'C:\\Windows\\..\\tmp']) {
    await assert.rejects(activateDesktop({SystemRoot: root}, () => { assert.fail('Неожиданный запуск'); }), /Нет системного каталога/);
  }
});
