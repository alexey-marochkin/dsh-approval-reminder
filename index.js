// @ts-check
import { registerActivation } from './windows-activation.mjs';

import { registerNativeRoute } from './native-route.mjs';
import { startNative } from './native-runtime.mjs';

/** Проверяет доступность базовых механизмов контекста DSH и записывает статус в __DEVOS_API_HEALTH__.
 * @param {unknown} ctx */
function reportReminderApiHealth(ctx) {
  const c = /** @type {any} */ (ctx);
  const handles = [
    { id: 'ctx.inject', kind: 'optional', ok: typeof c?.inject === 'function' },
    { id: 'ctx.effect', kind: 'optional', ok: typeof c?.effect === 'function' },
  ];
  const degraded = handles.filter((h) => !h.ok).map((h) => h.id);
  const g = /** @type {any} */ (globalThis);
  const store = g.__DEVOS_API_HEALTH__ || (g.__DEVOS_API_HEALTH__ = Object.create(null));
  store['@devos-dsh/dsh-approval-reminder'] = {
    ...(store['@devos-dsh/dsh-approval-reminder'] || {}),
    host: { version: '0.10.3', ok: true, handles, missing: [], degraded, checkedAt: Date.now() },
  };
}

/** Подключает нативные уведомления Windows и запасной путь браузерного уведомления.
 * @param {import('./types/activation.d.mts').ActivationContext} ctx */
export function apply(ctx) {
  reportReminderApiHealth(ctx);
  registerActivation(ctx);
  registerNativeRoute(ctx, startNative);
}
