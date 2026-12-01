// @ts-check
import { registerActivation } from './windows-activation.mjs';

/** Подключает единственное локальное действие: передать Windows просьбу открыть DSH.
 * @param {import('./types/activation.d.mts').ActivationContext} ctx */
export function apply(ctx) {
  registerActivation(ctx);
}
