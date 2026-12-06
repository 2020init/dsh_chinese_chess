/* React is handed to the bundle by the host after load, so modules read it
 * through a proxy instead of importing it. The proxy keeps `React.useState`
 * working without ES live bindings (the artifact is a plain IIFE). */

const holder = { impl: null }

export function setReact(value) {
  holder.impl = value
}

export const React = new Proxy(
  {},
  {
    get(_, key) {
      const impl = holder.impl
      if (!impl) throw new Error('React accessed before setReact()')
      // No binding: React's helpers are plain functions, and binding a class
      // would strip the prototype that `extends` needs.
      return impl[key]
    },
  },
)

export function h(...args) {
  return holder.impl.createElement(...args)
}
