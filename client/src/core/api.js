/* Host HTTP client. The page is cross-origin from the DSH web server, so every
 * call goes through the base URL the host injects. */

export const base = () => {
  const transport = window.__DSH_TRANSPORT__
  return (transport && transport.streamBaseUrl) || ''
}

export const api = (path) => base() + '/xiangqi/api/' + path

export const report = (payload) => {
  try {
    const img = new window.Image()
    img.src = api('report') + '?d=' + encodeURIComponent(JSON.stringify(payload))
  } catch {
    /* diagnostics only */
  }
}

/** One hook per page: browser crashes are invisible to the agent otherwise. */
export function installErrorHook() {
  if (window.__xqErrorHook) return
  window.__xqErrorHook = true

  window.addEventListener('error', (event) => {
    const message = String(event.message || '')
    // Chrome reports benign ResizeObserver bookkeeping as an error event.
    if (/ResizeObserver loop/.test(message)) return
    report({
      phase: 'client-error',
      message,
      source: String(event.filename || ''),
      stack: String((event.error && event.error.stack) || '').slice(0, 600),
    })
  })

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason
    report({
      phase: 'client-rejection',
      message: String((reason && reason.message) || reason || ''),
      stack: String((reason && reason.stack) || '').slice(0, 600),
    })
  })
}
