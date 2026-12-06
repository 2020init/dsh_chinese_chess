/* Subscribes a component to the shared game snapshot. */
import { React } from '../core/react.js'
import { api } from '../core/api.js'
import { store } from '../core/store.js'

export function useGameState() {
  const [state, setState] = React.useState(store.state)
  React.useEffect(() => store.subscribe(setState), [])
  return [state, store.set]
}

export async function fetchState() {
  try {
    const res = await fetch(api('state'))
    const body = await res.json()
    if (body.state) store.set(body.state)
    return body.state
  } catch (error) {
    return null
  }
}
