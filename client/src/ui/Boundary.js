/* Render guard: a throwing board shows a retry card instead of a blank slot.
 *
 * A class component is required for error boundaries, but its base class is only
 * available after the host hands React to the bundle, so the class is created
 * lazily instead of at module evaluation time. */
import { React, h } from '../core/react.js'
import { report } from '../core/api.js'

export function makeBoundary() {
  const Base = React.Component
  return class Boundary extends Base {
    constructor(props) {
      super(props)
      this.state = { error: null }
    }
    static getDerivedStateFromError(error) {
      return { error }
    }
    componentDidCatch(error) {
      report({
        phase: 'client-boundary',
        message: String((error && error.message) || error),
        stack: String((error && error.stack) || '').slice(0, 600),
      })
    }
    render() {
      if (!this.state.error) return this.props.children
      return h(
        'div',
        { style: { padding: 14, fontSize: 12, color: 'var(--dsw-alias-text-secondary, #666)' } },
        h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '象棋渲染失败'),
        h('div', { style: { opacity: 0.75, wordBreak: 'break-all' } }, String((this.state.error && this.state.error.message) || this.state.error)),
        h(
          'button',
          { onClick: () => this.setState({ error: null }), style: { marginTop: 10, fontSize: 11, padding: '2px 10px' } },
          '重试',
        ),
      )
    }
  }
}
