// @ts-check
import { execFile } from 'node:child_process';
import { BlockList, isIP } from 'node:net';
import { win32 } from 'node:path';
import process from 'node:process';
import { promisify } from 'node:util';

const ROUTE = '/api/approval-reminder/activate';
const loopbacks = new BlockList();
loopbacks.addSubnet('127.0.0.0', 8);
loopbacks.addAddress('::1', 'ipv6');
const execute = promisify(execFile);

/** Проверяет IP сокета или bind, не доверяя Host либо заголовкам прокси. @param {string | undefined} ip */
export function isLoopback(ip) {
  if (!ip) return false;
  const family = isIP(ip);
  return family !== 0 && loopbacks.check(ip, family === 4 ? 'ipv4' : 'ipv6');
}

/** Доступен только дочернему процессу штатного локального Desktop, а не CLI/Web/SSH.
 * @param {import('./types/activation.d.mts').HostRuntime} p */
export function isDesktop(p) {
  return p.platform === 'win32' && !!p.versions.electron && p.connected === true &&
    p.argv[1]?.replaceAll('\\', '/').toLowerCase().endsWith('/@deepseek-ai/dsh-desktop-host/lib/index.js') &&
    ['SSH_CONNECTION', 'SSH_CLIENT', 'SSH_TTY'].every(key => p.env[key] === undefined);
}

/** Передаёт только фиксированный URI через системный PowerShell. Не наследует PATH, сеансовые токены и параметры Electron.
 * @param {import('./types/activation.d.mts').HostRuntime['env']} env @param {typeof execute} [run] */
export async function activateDesktop(env, run = execute) {
  const root = env.SystemRoot;
  if (!root || !/^[a-z]:\\/i.test(root) || win32.normalize(root) !== root) throw new Error('Нет системного каталога');
  const directory = win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0');
  await run(win32.join(directory, 'powershell.exe'), [
    '-NoLogo', '-NoProfile', '-NonInteractive', '-Command', "Start-Process -ErrorAction Stop -FilePath 'dsh://open'",
  ], { shell: false, windowsHide: true, cwd: directory, timeout: 5000, maxBuffer: 16 * 1024,
    env: { SystemRoot: root, WINDIR: root, PSModulePath: win32.join(directory, 'Modules') } });
}

/** Регистрирует ровно один пустой POST на уже существующем сервере; владение маршрутом — у инъекции Cordis.
 * @param {import('./types/activation.d.mts').ActivationContext} ctx @param {import('./types/activation.d.mts').HostRuntime} [runtime]
 * @param {() => Promise<void>} [activate] @param {() => number} [now] */
export function registerActivation(ctx, runtime = process, activate = () => activateDesktop(runtime.env), now = () => performance.now()) {
  if (!isDesktop(runtime)) return;
  ctx.inject(['webServer', 'connection'], scope => {
    const { webServer, connection } = scope;
    const enabled = () => isDesktop(runtime) && connection.allowsRemoteAuthorities === false && isLoopback(webServer.host);
    if (!enabled()) return;
    let busy = false;
    let nextAllowed = -Infinity;
    scope.effect(() => webServer.register({ kind: 'exact', path: ROUTE, async handler(req, res) {
      let status;
      try {
        const h = req.headers;
        if (!enabled() || !isLoopback(req.socket?.remoteAddress)) status = 403;
        else if (req.url !== ROUTE) status = 400;
        else if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); status = 405; }
        else if (h['transfer-encoding'] !== undefined || (h['content-length'] !== undefined && h['content-length'] !== '0')) status = 400;
        // Эти заголовки убирает Desktop. Маркер отличает контракт вызова, но не удостоверяет жест пользователя.
        else if (h.origin !== undefined || h['sec-fetch-site'] !== undefined || h['x-dsh-reminder-click'] !== '1') status = 403;
        else {
          const admission = connection.admit(req);
          if ('rejection' in admission) status = admission.rejection;
          else if (admission.peer.id !== connection.browserPeer.id) status = 403;
          else if (busy || now() < nextAllowed) status = 429;
          else {
            busy = true;
            nextAllowed = now() + 1500;
            try { await activate(); status = 204; }
            finally { busy = false; }
          }
        }
      } catch { status = 503; }
      res.writeHead(status, { 'Cache-Control': 'no-store' });
      res.end();
    } }), 'approval-reminder: Windows Desktop activation');
  });
}
