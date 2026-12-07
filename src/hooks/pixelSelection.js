export const createSelection = () => ({ mask: null, width: 0, height: 0, count: 0, segments: [] })

export const selectionSegments = (mask, width, height) => {
  const segments = []
  for (let y = 0; y < height; y += 1) {
    const row = y * width
    for (let x = 0; x < width; x += 1) {
      const index = row + x
      if (!mask[index]) continue
      if (y === 0 || !mask[index - width]) segments.push(x, y, x + 1, y)
      if (y === height - 1 || !mask[index + width]) segments.push(x, y + 1, x + 1, y + 1)
      if (x === 0 || !mask[index - 1]) segments.push(x, y, x, y + 1)
      if (x === width - 1 || !mask[index + 1]) segments.push(x + 1, y, x + 1, y + 1)
    }
  }
  return segments
}

export const selectionRows = (mask, width, height) => {
  const rows = []
  for (let y = 0; y < height; y += 1) {
    const row = y * width
    let start = -1
    for (let x = 0; x <= width; x += 1) {
      const active = x < width && mask[row + x]
      if (active && start < 0) start = x
      else if (!active && start >= 0) {
        rows.push(start, y, x, y + 1)
        start = -1
      }
    }
  }
  return rows
}

export const buildSelection = (mask, width, height) => {
  let count = 0
  for (let index = 0; index < mask.length; index += 1) {
    if (mask[index]) count += 1
  }
  if (!count) return createSelection()
  return { mask, width, height, count, segments: null, rows: selectionRows(mask, width, height) }
}

export const combineSelection = (current, next, op, width, height) => {
  if (op === 'replace' || !current?.mask || current.width !== width || current.height !== height) {
    return buildSelection(next, width, height)
  }
  const base = current.mask
  const out = new Uint8Array(next.length)
  if (op === 'subtract') {
    for (let index = 0; index < out.length; index += 1) out[index] = base[index] && !next[index] ? 1 : 0
  } else {
    for (let index = 0; index < out.length; index += 1) out[index] = base[index] || next[index] ? 1 : 0
  }
  return buildSelection(out, width, height)
}

const clampRange = (value, max) => Math.max(0, Math.min(max - 1, value))

export const rectMask = (width, height, from, to) => {
  const mask = new Uint8Array(width * height)
  const left = clampRange(Math.min(from.x, to.x), width)
  const right = clampRange(Math.max(from.x, to.x), width)
  const top = clampRange(Math.min(from.y, to.y), height)
  const bottom = clampRange(Math.max(from.y, to.y), height)
  for (let y = top; y <= bottom; y += 1) {
    const row = y * width
    for (let x = left; x <= right; x += 1) mask[row + x] = 1
  }
  return mask
}

export const wandMask = (imageData, width, height, x, y, tolerance) => {
  const startX = Math.floor(x)
  const startY = Math.floor(y)
  if (startX < 0 || startY < 0 || startX >= width || startY >= height) return null
  const data = imageData.data
  const startIndex = startY * width + startX
  const startOffset = startIndex * 4
  const sr = data[startOffset]
  const sg = data[startOffset + 1]
  const sb = data[startOffset + 2]
  const sa = data[startOffset + 3]
  if (sa < 8) return null
  const limit = Math.max(0, Math.min(255, Math.round(Number(tolerance) || 0)))
  const mask = new Uint8Array(width * height)
  const visited = new Uint8Array(width * height)
  const stack = [startIndex]
  let count = 0
  while (stack.length) {
    const index = stack.pop()
    if (visited[index]) continue
    visited[index] = 1
    const at = index * 4
    if (Math.abs(data[at] - sr) > limit || Math.abs(data[at + 1] - sg) > limit || Math.abs(data[at + 2] - sb) > limit || Math.abs(data[at + 3] - sa) > limit) continue
    mask[index] = 1
    count += 1
    const px = index % width
    if (px > 0) stack.push(index - 1)
    if (px < width - 1) stack.push(index + 1)
    if (index - width >= 0) stack.push(index - width)
    if (index + width < width * height) stack.push(index + width)
  }
  return count ? mask : null
}

export const clearMaskedPixels = (context, mask, width, height) => {
  const image = context.getImageData(0, 0, width, height)
  const data = image.data
  for (let index = 0; index < mask.length; index += 1) {
    if (!mask[index]) continue
    const at = index * 4
    data[at] = 0
    data[at + 1] = 0
    data[at + 2] = 0
    data[at + 3] = 0
  }
  context.putImageData(image, 0, 0)
}

export const applyMaskedPixels = (source, mask, width, height, paint = null) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.drawImage(source, 0, 0)
  const image = context.getImageData(0, 0, width, height)
  const data = image.data
  const values = paint ? [paint[0], paint[1], paint[2], paint[3] ?? 255] : [0, 0, 0, 0]
  for (let index = 0; index < mask.length; index += 1) {
    if (!mask[index]) continue
    const at = index * 4
    data[at] = values[0]
    data[at + 1] = values[1]
    data[at + 2] = values[2]
    data[at + 3] = values[3]
  }
  context.putImageData(image, 0, 0)
  return canvas
}

export const fillMaskedPixels = (context, mask, width, height, rgb) => {
  const image = context.getImageData(0, 0, width, height)
  const data = image.data
  for (let index = 0; index < mask.length; index += 1) {
    if (!mask[index]) continue
    const at = index * 4
    data[at] = rgb[0]
    data[at + 1] = rgb[1]
    data[at + 2] = rgb[2]
    data[at + 3] = 255
  }
  context.putImageData(image, 0, 0)
}

export const hexToRgb = hex => {
  const value = String(hex || '').replace('#', '')
  const full = value.length === 3 ? value.split('').map(char => char + char).join('') : value.padEnd(6, '0')
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0
  ]
}

export const rgbToHex = (red, green, blue) => `#${[red, green, blue].map(value => Number(value).toString(16).padStart(2, '0')).join('')}`
