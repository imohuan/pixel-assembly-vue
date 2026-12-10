const QUERY_KEY = 'canvas'

export const readQueryCanvasId = () => {
  try {
    return new URL(window.location.href).searchParams.get(QUERY_KEY) || ''
  } catch {
    return ''
  }
}

export const writeQueryCanvasId = (canvasId, replace = false) => {
  try {
    const url = new URL(window.location.href)
    if (canvasId) url.searchParams.set(QUERY_KEY, canvasId)
    else url.searchParams.delete(QUERY_KEY)
    const next = url.toString()
    if (next === window.location.href) return
    if (replace) window.history.replaceState({ canvasId }, '', next)
    else window.history.pushState({ canvasId }, '', next)
  } catch {}
}
