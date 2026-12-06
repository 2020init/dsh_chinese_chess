/* Tiny pub/sub for the game snapshot shared by the panel and the tab. */

export const store = {
  listeners: new Set(),
  state: null,
  set(next) {
    store.state = next
    for (const fn of store.listeners) fn(next)
  },
  subscribe(fn) {
    store.listeners.add(fn)
    return () => store.listeners.delete(fn)
  },
}
