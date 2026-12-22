/** Minimal typed publish/subscribe. Handlers run synchronously, in subscription order. */
export class EventBus<M extends object> {
  private handlers = new Map<keyof M, Array<(payload: never) => void>>();

  on<K extends keyof M>(type: K, fn: (payload: M[K]) => void): void {
    const list = this.handlers.get(type) ?? [];
    list.push(fn as (payload: never) => void);
    this.handlers.set(type, list);
  }

  emit<K extends keyof M>(type: K, payload: M[K]): void {
    const list = this.handlers.get(type);
    if (list) for (const fn of list) (fn as (p: M[K]) => void)(payload);
  }
}
