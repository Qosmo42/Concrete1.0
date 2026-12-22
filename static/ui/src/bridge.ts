import { invoke as forgeInvoke, view } from '@forge/bridge';

export interface ForgeViewContext {
  cloudId?: string;
  accountId?: string;
  moduleKey?: string;
  extension?: {
    type?: string;
    issue?: {
      key?: string;
      id?: string;
    };
    project?: {
      key?: string;
      id?: string;
    };
  };
}

export async function invokeResolver<T = unknown>(
  functionKey: string,
  payload?: Record<string, unknown>
): Promise<T> {
  return (await forgeInvoke<T>(functionKey, payload)) as T;
}

export async function getViewContext(): Promise<ForgeViewContext> {
  const ctx = await view.getContext();
  return (ctx ?? {}) as ForgeViewContext;
}
