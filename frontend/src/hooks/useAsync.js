import { useCallback, useEffect, useState } from 'react'

// Runs `load` on mount and whenever `retry()` is called.
export function useAsync(load, enabled = true) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ attempt: -1, data: null, error: null })

  useEffect(() => {
    if (!enabled) return undefined
    let active = true

    load()
      .then((data) => active && setState({ attempt, data, error: null }))
      .catch((error) => active && setState({ attempt, data: null, error }))

    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, enabled])

  const retry = useCallback(() => setAttempt((count) => count + 1), [])
  const status = state.attempt !== attempt ? 'loading' : state.error ? 'error' : 'success'

  return { status, data: state.data, error: state.error, retry }
}