import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { Readable } from 'node:stream';
import test from 'node:test';
import { registerNativeRoute } from '../native-route.mjs';

const path = '/api/approval-reminder/native';
const owner = '1'.repeat(32), token = 'a'.repeat(32);
const show = { op: 'show', owner, token, title: 'Проверка', body: 'Текст', silent: false };
const headers = { 'content-type': 'application/json', 'x-dsh-reminder-native': '1' };

// Только память: настоящий поток байтов, подставные Cordis и контроллер. Реальных сокетов и баннеров нет.
function fixture(options = {}) {
  const runtime = { platform: 'win32', versions: {electron: '44'}, connected: true,
    argv: ['electron', 'C:\\DSH\\@deepseek-ai\\dsh-desktop-host\\lib\\index.js'], env: {}, ...options.runtime };
  const history = [];
  const controller = { ready: false,
    async show(...args) { history.push(['show', ...args]); return 204; },
    close(...args) { history.push(['close', ...args]); },
    async poll(id) { history.push(['poll', id]); return [token]; },
    dispose() { history.push('dispose'); }, ...options.controller };
  const connection = { allowsRemoteAuthorities: false, browserPeer: {id: 'browser'},
    admit(req) { return {peer: {id: 'browser'}}; }, ...options.connection };
  let route, dispose;
  const webServer = { host: options.host ?? '::1', register(r) {
    history.push('register');
    if (options.collision) throw Error('duplicate');
    route = r; return () => { history.push('unregister'); route = undefined; };
  }};
  const ctx = { inject(names, setup) {
    assert.deepEqual(names, ['webServer', 'connection']);
    setup({connection, webServer, effect: mount => { dispose = mount(); }});
  }};
  registerNativeRoute(ctx, () => { history.push('start'); return controller; }, runtime);
  return { history, connection, controller, runtime, webServer, dispose,
    get route() { return route; },
    request(cmd, options = {}) {
      const chunks = options.chunks ?? [Buffer.from(JSON.stringify(cmd))];
      const req = Object.assign(Readable.from(chunks), { method: 'POST', url: path,
        socket: {remoteAddress: '::ffff:127.0.0.1'}, headers: {...headers, ...options.headers}, ...options.req });
      const res = Object.assign(new EventEmitter(), { headers: {}, status: undefined, body: undefined,
        destroyed: false, writableEnded: false,
        setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
        writeHead(code) { this.status = code; }, end(text) { this.body = text; this.writableEnded = true; } });
      const done = route.handler(req, res).then(() => res);
      return { req, res, done };
    } };
}

test('Контроллер стартует при монтировании точного маршрута; оба ресурса снимаются даже при коллизии', () => {
  const f = fixture();
  assert.deepEqual(f.history, ['start', 'register']);
  assert.equal(f.route.kind, 'exact'); assert.equal(f.route.path, path);
  f.dispose(); f.dispose(); assert.equal(f.route, undefined);
  assert.deepEqual(f.history, ['start', 'register', 'unregister', 'dispose']);
  let disposed = false;
  assert.throws(() => fixture({collision: true, controller: {dispose() { disposed = true; }}}), /duplicate/);
  assert.equal(disposed, true);
});

test('Недопустимый Desktop, listener или доверие удалённым адресам не запускают контроллер', () => {
  for (const options of [{runtime: {platform: 'linux'}}, {runtime: {versions: {}}}, {runtime: {connected: false}},
    {runtime: {argv: ['node', 'dsh']}}, ...['SSH_CONNECTION', 'SSH_CLIENT', 'SSH_TTY'].map(k => ({runtime: {env: {[k]: ''}}})),
    {host: '::'}, {host: '0.0.0.0'}, {host: 'localhost'}, {host: '192.0.2.1'}, {connection: {allowsRemoteAuthorities: true}}]) {
    const f = fixture(options); assert.equal(f.route, undefined); assert.deepEqual(f.history, []);
  }
  for (const host of ['::1', '127.0.0.2', '::ffff:127.0.0.1']) assert.ok(fixture({host}).route);
});

test('Проверяет транспорт, точные путь/метод и заголовки до допуска и чтения тела', async () => {
  let admitted = 0;
  const f = fixture({connection: {admit() { admitted++; return {peer: {id: 'browser'}}; }}});
  for (const [req, headers, code] of [
    [{url: path + '?'}, {}, 400], [{url: path + '/'}, {}, 400], [{url: path + '?token=private'}, {}, 400],
    [{method: 'GET'}, {}, 405], [{method: 'OPTIONS'}, {}, 405], [{socket: {}}, {}, 403],
    [{socket: {remoteAddress: '::ffff:192.0.2.1'}}, {'x-forwarded-for': '127.0.0.1'}, 403],
    [{}, {origin: 'null'}, 403], [{}, {origin: ''}, 403], [{}, {'sec-fetch-site': 'same-origin'}, 403],
    [{}, {'x-dsh-reminder-native': undefined}, 403], [{}, {'x-dsh-reminder-native': ['1', '1']}, 403],
    [{}, {'content-type': undefined}, 415], [{}, {'content-type': 'text/plain'}, 415],
    [{}, {'content-type': 'application/jsonp'}, 415],
  ]) {
    const call = f.request(show, {req, headers});
    const res = await call.done;
    assert.equal(res.status, code); assert.equal(res.body, undefined); assert.equal(res.headers['cache-control'], 'no-store');
    if (code === 405) assert.equal(res.headers.allow, 'POST');
    assert.equal(call.req.readableDidRead, false);
  }
  assert.equal(admitted, 0); assert.deepEqual(f.history, ['start', 'register']);
  f.runtime.connected = false; assert.equal((await f.request(show).done).status, 403);
  f.runtime.connected = true; f.connection.allowsRemoteAuthorities = true; assert.equal((await f.request(show).done).status, 403);
  f.connection.allowsRemoteAuthorities = false; f.webServer.host = '::'; assert.equal((await f.request(show).done).status, 403);
  assert.equal(admitted, 0);
});

test('Штатный admission получает исходный запрос; недопустимый peer не получает даже статус', async () => {
  for (const [result, code] of [[{rejection: 401}, 401], [{rejection: 403}, 403], [{peer: {id: 'api'}}, 403]]) {
    let admitted;
    const f = fixture({connection: {admit(req) { admitted = req; return result; }}});
    const call = f.request({op: 'status'});
    assert.equal((await call.done).status, code); assert.equal(admitted, call.req); assert.equal(call.res.body, undefined);
    assert.equal(call.req.readableDidRead, false);
  }
});

test('Фактические 32 КиБ включительно; 413 до парсинга при переполнении потока или Content-Length', async () => {
  const f = fixture();
  const bytes = Buffer.from(JSON.stringify({op: 'status'}).padEnd(32768));
  for (const head of [{'content-length': '32768'}, {'transfer-encoding': 'chunked'}]) {
    assert.equal((await f.request(null, {headers: head, chunks: [bytes.subarray(0, 3), bytes.subarray(3)]}).done).status, 200);
  }
  const advertised = f.request(null, {headers: {'content-length': '32769'}});
  assert.equal((await advertised.done).status, 413); assert.equal(advertised.req.readableDidRead, false);
  for (const head of [{}, {'content-length': '1'}, {'transfer-encoding': 'chunked'}]) {
    const res = await f.request(null, {headers: head, chunks: [bytes, Buffer.from(' ')]}).done;
    assert.equal(res.status, 413); assert.equal(res.body, undefined);
  }
  const invalidUtf8 = Buffer.concat([Buffer.from('{"op":"show","title":"'), Buffer.from([255]),
    Buffer.from(`","body":"","owner":"${owner}","token":"${token}","silent":false}`)]);
  assert.equal((await f.request(null, {chunks: [invalidUtf8]}).done).status, 400);
  for (const body of ['', 'oops', 'null', '[]', '{}', 'true', '"status"', '{"op":"status","__proto__":{}}'])
    assert.equal((await f.request(null, {chunks: [Buffer.from(body)]}).done).status, 400);
});

test('Каждая операция принимает только собственную точную схему, пределы строк считаются в UTF-16', async () => {
  const f = fixture();
  const invalid = [{op: 'status', owner}, {op: 'poll'}, {op: 'poll', owner, token}, {op: 'close', owner},
    {op: 'close', owner, token, title: 'secret'}, {...show, sessionId: 'private'}, {...show, op: 'wake'},
    {...show, title: null}, {...show, title: ''}, {...show, body: 0}, {...show, silent: 'false'}, {...show, silent: 0},
    {...show, title: '😀'.repeat(80) + 'x'}, {...show, body: '😀'.repeat(1024) + 'x'}];
  for (const key of Object.keys(show)) { const copy = {...show}; delete copy[key]; invalid.push(copy); }
  for (const id of ['', '0'.repeat(32), 'a'.repeat(31), 'A'.repeat(32), 'a'.repeat(33), 'f'.repeat(32) + '\n', {}, 1, null])
    invalid.push({...show, owner: id}, {...show, token: id}, {op: 'poll', owner: id}, {op: 'close', owner, token: id});
  for (const cmd of invalid) {
    const res = await f.request(cmd).done; assert.equal(res.status, 400); assert.equal(res.body, undefined);
  }
  assert.deepEqual(f.history, ['start', 'register']);
  for (const [title, body, silent] of [['я', '', false], ['😀'.repeat(80), '😀'.repeat(1024), true]]) {
    const bytes = Buffer.from(JSON.stringify({...show, title, body, silent}));
    const pos = bytes.indexOf(Buffer.from(title)) + 1;
    const res = await f.request(null, {chunks: [bytes.subarray(0, pos), bytes.subarray(pos)]}).done;
    assert.equal(res.status, 204); assert.equal(res.body, undefined);
    assert.deepEqual(f.history.at(-1), ['show', owner, token, title, body, silent]);
  }
});

test('Status возвращает только ready; close — пустой 204; poll — только непрозрачные билеты владельца', async () => {
  const f = fixture();
  for (const ready of [false, true]) {
    f.controller.ready = ready;
    const res = await f.request({op: 'status'}).done;
    assert.equal(res.status, 200); assert.deepEqual(JSON.parse(res.body), {ready});
    assert.equal(res.headers['cache-control'], 'no-store'); assert.equal(res.headers['content-type'], 'application/json');
  }
  const close = await f.request({op: 'close', owner, token}).done;
  assert.equal(close.status, 204); assert.equal(close.body, undefined); assert.deepEqual(f.history.at(-1), ['close', owner, token]);
  const poll = await f.request({op: 'poll', owner}).done;
  assert.equal(poll.status, 200); assert.deepEqual(JSON.parse(poll.body), {tokens: [token]});
  assert.deepEqual(f.history.at(-1), ['poll', owner]); assert.equal(poll.listenerCount('close'), 0);
  f.controller.poll = async () => ['private title'];
  const bad = await f.request({op: 'poll', owner}).done; assert.equal(bad.status, 503); assert.equal(bad.body, undefined);
});

test('Show не отвечает до результата контроллера и никогда не выдаёт неоднозначность за гарантированный отказ', async () => {
  const events = new EventEmitter();
  const f = fixture({controller: {async show() { const outcome = once(events, 'result'); events.emit('pending'); return (await outcome)[0]; }}});
  for (const [outcome, expected] of [[204, 204], [409, 409], [503, 503], [504, 504], [201, 504], ['204', 504]]) {
    const pending = once(events, 'pending'); const { done, res } = f.request(show);
    await pending; assert.equal(res.writableEnded, false);
    events.emit('result', outcome); assert.equal((await done).status, expected); assert.equal(res.body, undefined);
  }
  f.controller.show = async () => { throw Error('private title'); };
  const error = await f.request(show).done; assert.equal(error.status, 504); assert.equal(error.body, undefined);
});

test('Разрыв HTTP-ответа отменяет только текущий poll; в закрытый ответ ничего не пишется', async () => {
  const events = new EventEmitter();
  const f = fixture({controller: {async poll(id, signal) {
    const aborted = once(signal, 'abort'); events.emit('polling', id, signal);
    await aborted; return [token];
  }}});
  const pending = once(events, 'polling'); const { done, res } = f.request({op: 'poll', owner});
  const [id, signal] = await pending; assert.equal(id, owner); assert.equal(signal.aborted, false);
  res.destroyed = true; res.emit('close'); await done;
  assert.equal(signal.aborted, true); assert.equal(res.status, undefined); assert.equal(res.listenerCount('close'), 0);
});
