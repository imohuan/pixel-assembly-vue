const toNumber = value => {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

export const partsBounds = parts => {
  if (!Array.isArray(parts) || !parts.length) return null
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const part of parts) {
    const x = toNumber(part?.x)
    const y = toNumber(part?.y)
    const width = toNumber(part?.width)
    const height = toNumber(part?.height)
    if (x === null || y === null || width === null || height === null) continue
    if (width <= 0 || height <= 0) continue
    if (x < left) left = x
    if (y < top) top = y
    if (x + width > right) right = x + width
    if (y + height > bottom) bottom = y + height
  }
  if (!Number.isFinite(left) || !Number.isFinite(top) || right <= left || bottom <= top) return null
  return { x: left, y: top, width: right - left, height: bottom - top }
}

export const fitViewToTarget = (pane, target, padding = .86) => {
  if (!pane || !target) return null
  const paneWidth = toNumber(pane.width)
  const paneHeight = toNumber(pane.height)
  const width = toNumber(target.width)
  const height = toNumber(target.height)
  if (!paneWidth || !paneHeight || width === null || height === null) return null
  if (width <= 0 || height <= 0) return null
  const scale = Math.min((paneWidth * padding) / width, (paneHeight * padding) / height)
  if (!Number.isFinite(scale) || scale <= 0) return null
  const centerX = (toNumber(target.x) || 0) + width / 2
  const centerY = (toNumber(target.y) || 0) + height / 2
  return {
    x: paneWidth / 2 - centerX * scale,
    y: paneHeight / 2 - centerY * scale,
    scale
  }
}
