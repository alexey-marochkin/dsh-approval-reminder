// @ts-check
import { registerActivation } from './windows-activation.mjs';

import { registerNativeRoute } from './native-route.mjs';
import { startNative } from './native-runtime.mjs';

/** Подключает нативные уведомления Windows и запасной путь браузерного уведомления.
 * @param {import('./types/activation.d.mts').ActivationContext} ctx */
export function apply(ctx) {
  registerActivation(ctx);
  registerNativeRoute(ctx, startNative);
}
