/** A store for an app that never handles a request with it: any call is a bug. */
export function unusedStore<T extends object>(): T {
  return new Proxy({} as T, {
    get: (_target, name) => () => {
      throw new Error(`An unused store was called (${String(name)}).`);
    },
  });
}
