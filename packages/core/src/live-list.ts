type Change<T> = (prev: T) => T;

/**
 * A list that's loaded and also changed live. A change that arrives while the list is loading may be
 * missing from the answer, so it's applied again on top of it.
 */
export function createLiveList<T>(set: (change: Change<T>) => void) {
  const loading = new Set<Change<T>[]>();

  return {
    change(change: Change<T>) {
      for (const missed of loading) missed.push(change);
      set(change);
    },
    /** What `fetch` returns, with the changes made since it started. */
    async load(fetch: () => Promise<T>): Promise<T> {
      const missed: Change<T>[] = [];
      loading.add(missed);
      try {
        const list = await fetch();
        return missed.reduce<T>((prev, change) => change(prev), list);
      } finally {
        loading.delete(missed);
      }
    },
  };
}
