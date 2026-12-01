// @ts-check
import { createInterface } from 'node:readline';

const TTL = 24 * 60 * 60 * 1000;
/** @typedef {{owner:string, expires:number, clicked:boolean, ack?:(status:number)=>void}} Ticket */

/** Связывает вывод одного дочернего обработчика с экземпляром страницы; чаты и тексты не кэшируются. */
export class NativeController {
  /** @type {Map<string,Ticket>} */ tickets = new Map();
  /** @type {Map<string,()=>void>} */ waiters = new Map();
  /** @type {import('node:child_process').ChildProcessWithoutNullStreams | null} */ child = null;
  ready = false;

  /** Подключает stdio одного обработчика. READY приходит лишь после регистрации URI и запуска приёмника.
   * @param {import('node:child_process').ChildProcessWithoutNullStreams} child */
  attach(child) {
    this.detach(); this.child = child;
    const lines = createInterface({input: child.stdout, crlfDelay: Infinity});
    const ended = () => { if (child === this.child) this.detach(); };
    child.once('error', ended); child.once('close', ended); child.stdin.on('error', ended);
    child.stderr.resume();
    lines.on('line', line => {
      if (this.child !== child) return;
      if (line === 'READY') { this.ready = true; return; }
      const m = /^(SHOWN|FAILED|CLICK) ([0-9a-f]{32})$/.exec(line);
      if (!m) return;
      const t = this.tickets.get(m[2]); if (!t) return;
      if (m[1] === 'FAILED') { this.tickets.delete(m[2]); t.ack?.(503); return; }
      if (m[1] === 'SHOWN') t.ack?.(204);
      if (m[1] === 'CLICK' && !t.clicked && t.expires > Date.now()) {
        t.clicked = true; t.expires = Date.now() + 60000; this.waiters.get(t.owner)?.();
      }
    });
  }

  /** Регистрация принадлежит помощнику; при EOF или STOP он отзывает свои тосты и снимает её. */
  detach() {
    this.ready = false;
    const old = this.child; this.child = null;
    if (old && !old.stdin.destroyed && !old.stdin.writableEnded) old.stdin.end('STOP\n');
    for (const t of this.tickets.values()) t.ack?.(504);
    this.tickets.clear(); for (const wake of this.waiters.values()) wake();
  }

  /** Удаляет просроченные метки; никакой навигации по времени или событию focus. */
  sweep() {
    const now = Date.now();
    for (const [token,t] of this.tickets) if (t.expires <= now) this.close(t.owner, token);
  }

  /** Отправляет ровно один SHOW: 504 означает, что исход неизвестен, а не разрешение на дубликат.
   * @param {string} owner @param {string} token @param {string} title @param {string} body @param {boolean} silent @returns {Promise<number>} */
  async show(owner, token, title, body, silent) {
    this.sweep(); const child = this.child;
    if (!child || !this.ready) return 503;
    if (this.tickets.has(token) || this.tickets.size >= 256) return 409;
    /** @type {Ticket} */ const t = {owner, expires: Date.now() + TTL, clicked:false};
    this.tickets.set(token,t);
    return new Promise(resolve => {
      const timer = setTimeout(() => t.ack?.(504), 5000);
      t.ack = status => { clearTimeout(timer); delete t.ack; resolve(status); };
      child.stdin.write(`SHOW ${token} ${Number(silent)} ${Buffer.from(title).toString('base64')} ${Buffer.from(body).toString('base64')}\n`, err => { if (err) t.ack?.(504); });
    });
  }

  /** Отмена от другой страницы не влияет на билет. Обработанный клик подтверждается таким же CLOSE.
   * @param {string} owner @param {string} token */
  close(owner, token) {
    const t = this.tickets.get(token); if (!t || t.owner !== owner) return;
    this.tickets.delete(token); t.ack?.(504);
    if (this.ready) this.child?.stdin.write(`CLOSE ${token}\n`);
    this.waiters.get(owner)?.();
  }

  /** Короткое ожидание только для страницы с живыми билетами. Подтверждение — CLOSE, не HTTP-доставка.
   * @param {string} owner @param {AbortSignal} signal @returns {Promise<string[]>} */
  async poll(owner, signal) {
    this.sweep();
    const owned = () => [...this.tickets].filter(([,t]) => t.owner === owner);
    const clicked = () => owned().filter(([,t]) => t.clicked).map(([id]) => id);
    if (signal.aborted || !this.ready || !owned().length) return [];
    let found = clicked(); if (found.length) return found;
    if (this.waiters.has(owner)) return [];
    await new Promise(resolve => {
      const wake = () => { this.waiters.delete(owner); clearTimeout(timeout); signal.removeEventListener('abort',wake); resolve(undefined); };
      const timeout = setTimeout(wake, 14000);
      this.waiters.set(owner,wake); signal.addEventListener('abort',wake,{once:true});
    });
    return signal.aborted ? [] : clicked();
  }
  /** Отключает текущий канал и завершает ожидающих клиентов. */
  dispose() { this.detach(); }
}
