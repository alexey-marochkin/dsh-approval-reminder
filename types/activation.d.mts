import type { IncomingMessage, ServerResponse } from 'node:http';

/** Только поля процесса, необходимые для проверки локального Desktop Host. */
export interface HostRuntime {
  readonly platform: string;
  readonly versions: Readonly<Record<string, string | undefined>>;
  readonly argv: readonly string[];
  readonly connected?: boolean;
  readonly env: Readonly<Record<string, string | undefined>>;
}

/** Узкий контракт существующего HTTP-маршрутизатора и штатного допуска DSH. */
export interface ActivationScope {
  readonly connection: {
    readonly allowsRemoteAuthorities: boolean;
    readonly browserPeer: { readonly id: string };
    admit(req: IncomingMessage): { peer: { readonly id: string } } | { rejection: 401 | 403 };
  };
  readonly webServer: {
    readonly host: string;
    register(route: {
      kind: 'exact'; path: string;
      handler(req: IncomingMessage, res: ServerResponse): Promise<void>;
    }): () => void;
  };
  effect(setup: () => () => void, label: string): unknown;
}

export interface ActivationContext {
  inject(services: string[], setup: (scope: ActivationScope) => void): unknown;
}
