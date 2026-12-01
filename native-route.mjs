// @ts-check
import process from 'node:process';
import { isDesktop, isLoopback } from './windows-activation.mjs';

const ROUTE = '/api/approval-reminder/native';
const MAX_BYTES = 32 * 1024;
const TOO_LARGE = Symbol('too-large');

/** @typedef {Readonly<{ready: boolean}> & {
 * show(owner: string, token: string, title: string, body: string, silent: boolean): Promise<number>;
 * close(owner: string, token: string): void; poll(owner: string, signal: AbortSignal): Promise<string[]>; dispose(): void;
 * }} NativeController */
/** @typedef {import('node:http').ServerResponse} Response */

/** Читает лишь ограниченное число байтов и не обрывает сокет до отправки 413.
 * @param {import('node:http').IncomingMessage} req @returns {Promise<unknown>} */
async function readCommand(req) {
  const length = req.headers['content-length'];
  if (length !== undefined) {
    if (typeof length !== 'string' || !/^\d+$/.test(length)) return null;
    if (Number(length) > MAX_BYTES) return TOO_LARGE;
  }
  let size = 0;
  /** @type {Buffer[]} */ const chunks = [];
  try {
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length; // IncomingMessage отдаёт Buffer, поэтому считаем байты, а не символы.
      if (size > MAX_BYTES) return TOO_LARGE;
      chunks.push(chunk);
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size)));
  } catch { return null; }
}

/** Проверяет ровно перечисленные собственные JSON-поля, без приведения типов. @param {object} cmd @param {string[]} keys */
function exact(cmd, keys) {
  return Object.keys(cmd).length === keys.length && keys.every(key => Object.hasOwn(cmd, key));
}

/** Проверяет непрозрачный идентификатор страницы или билета. @param {unknown} value @returns {value is string} */
function isId(value) {
  return typeof value === 'string' && /^[0-9a-f]{32}$/.test(value) && value !== '0'.repeat(32);
}

/** Ошибки не раскрывают ни тело запроса, ни исключение обработчика. @param {Response} res @param {number} status @param {{ready: boolean} | {tokens: string[]}} [json] */
function reply(res, status, json) {
  if (res.destroyed || res.writableEnded) return;
  res.setHeader('Cache-Control', 'no-store');
  if (json !== undefined) res.setHeader('Content-Type', 'application/json');
  res.writeHead(status);
  if (json !== undefined) res.end(JSON.stringify(json));
  else res.end();
}

/** Выполняет только команду с точной схемой. Показ с неизвестным результатом не даёт разрешения на повтор.
 * @param {NativeController} controller @param {Record<string, unknown>} cmd @param {Response} res */
async function dispatch(controller, cmd, res) {
  const { op, owner, token, title, body, silent } = cmd;
  if (op === 'status' && exact(cmd, ['op'])) return reply(res, 200, { ready: controller.ready === true });
  if (!isId(owner)) return reply(res, 400);
  if (op === 'poll' && exact(cmd, ['op', 'owner'])) {
    const abort = new AbortController();
    const closed = () => abort.abort();
    res.once('close', closed);
    try {
      if (res.destroyed) return closed();
      const tokens = await controller.poll(owner, abort.signal);
      if (abort.signal.aborted) return;
      if (!Array.isArray(tokens) || !tokens.every(isId)) return reply(res, 503);
      return reply(res, 200, { tokens });
    } finally { res.off('close', closed); }
  }
  if (!isId(token)) return reply(res, 400);
  if (op === 'close' && exact(cmd, ['op', 'owner', 'token'])) {
    controller.close(owner, token);
    return reply(res, 204);
  }
  if (op !== 'show' || !exact(cmd, ['op', 'owner', 'token', 'title', 'body', 'silent']) ||
      typeof title !== 'string' || !title.length || title.length > 160 ||
      typeof body !== 'string' || body.length > 2048 || typeof silent !== 'boolean') return reply(res, 400);
  let status;
  try { status = await controller.show(owner, token, title, body, silent); }
  catch { status = 504; }
  return reply(res, [204, 409, 503, 504].includes(status) ? status : 504);
}

/** Запускает контроллер при монтировании эффекта только в локальном Desktop; его срок жизни совпадает с маршрутом.
 * @param {import('./types/activation.d.mts').ActivationContext} ctx @param {() => NativeController} start
 * @param {import('./types/activation.d.mts').HostRuntime} [runtime] */
export function registerNativeRoute(ctx, start, runtime = process) {
  if (!isDesktop(runtime)) return;
  ctx.inject(['webServer', 'connection'], scope => {
    const { webServer, connection } = scope;
    const enabled = () => isDesktop(runtime) && connection.allowsRemoteAuthorities === false && isLoopback(webServer.host);
    if (!enabled()) return;
    scope.effect(() => {
      const controller = start();
      let mounted = true;
      let unregister;
      try {
        unregister = webServer.register({ kind: 'exact', path: ROUTE, async handler(req, res) {
          try {
            if (!mounted || !enabled() || !isLoopback(req.socket?.remoteAddress)) return reply(res, 403);
            if (req.url !== ROUTE) return reply(res, 400);
            if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return reply(res, 405); }
            const h = req.headers;
            if (h.origin !== undefined || h['sec-fetch-site'] !== undefined || h['x-dsh-reminder-native'] !== '1') return reply(res, 403);
            if (typeof h['content-type'] !== 'string' || h['content-type'].toLowerCase() !== 'application/json') return reply(res, 415);
            const admission = connection.admit(req);
            if ('rejection' in admission) return reply(res, admission.rejection);
            if (admission.peer.id !== connection.browserPeer.id) return reply(res, 403);
            const cmd = await readCommand(req);
            if (cmd === TOO_LARGE) return reply(res, 413);
            if (!cmd || typeof cmd !== 'object' || Array.isArray(cmd)) return reply(res, 400);
            if (!mounted || !enabled()) return reply(res, 403);
            await dispatch(controller, /** @type {Record<string, unknown>} */ (cmd), res);
          } catch { reply(res, 503); }
        } });
      } catch (error) { controller.dispose(); throw error; }
      return () => {
        if (!mounted) return;
        mounted = false;
        try { unregister(); } finally { controller.dispose(); }
      };
    }, 'approval-reminder: Windows Desktop native notifications');
  });
}
