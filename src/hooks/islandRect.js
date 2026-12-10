const toInteger = value => {
  const number = Math.round(Number(value))
  return Number.isFinite(number) ? number : 0
}

export const normalizeRect = (rect, width, height) => {
  const maxWidth = toInteger(width)
  const maxHeight = toInteger(height)
  if (!rect || !maxWidth || !maxHeight) return null
  const x = Math.max(0, toInteger(rect.x))
  const y = Math.max(0, toInteger(rect.y))
  const w = toInteger(rect.w)
  const h = toInteger(rect.h)
  if (!w || !h) return null
  if (x >= maxWidth || y >= maxHeight) return null
  return { x, y, w: Math.min(w, maxWidth - x), h: Math.min(h, maxHeight - y) }
}

export const rectEdgeColors = (data, width, rect) => {
  if (!rect) return []
  const corners = [
    [rect.x, rect.y],
    [rect.x + rect.w - 1, rect.y],
    [rect.x, rect.y + rect.h - 1],
    [rect.x + rect.w - 1, rect.y + rect.h - 1]
  ]
  const colors = []
  for (const [x, y] of corners) {
    const index = (y * width + x) * 4
    if (data[index + 3] < 16) continue
    colors.push([data[index], data[index + 1], data[index + 2]])
  }
  return colors
}

export const restoreRectBackground = (data, before, opacity = 0) => {
  const scale = Math.max(0, Math.min(1, Number(opacity) || 0))
  for (let index = 0; index < data.length; index += 4) {
    if (before[index + 3] > 8 && data[index + 3] < 8) data[index + 3] = Math.round(before[index + 3] * scale)
  }
}

export const removeRectEdgeBackground = (data, width, height, rect, tolerance, protectMask = null, targetColors = null) => {
  if (!rect) return 0
  const colors = targetColors && targetColors.length ? targetColors : rectEdgeColors(data, width, rect)
  if (!colors.length) return 0
  const near = index => {
    const source = index * 4
    if (data[source + 3] < 16) return false
    for (const color of colors) {
      if (Math.abs(data[source] - color[0]) <= tolerance
        && Math.abs(data[source + 1] - color[1]) <= tolerance
        && Math.abs(data[source + 2] - color[2]) <= tolerance) return true
    }
    return false
  }
  const seen = new Uint8Array(width * height)
  const queue = []
  const push = (x, y) => {
    if (x < rect.x || y < rect.y || x >= rect.x + rect.w || y >= rect.y + rect.h) return
    const index = y * width + x
    if (protectMask?.[index]) return
    if (seen[index] || !near(index)) return
    seen[index] = 1
    queue.push(index)
  }
  for (let x = rect.x; x < rect.x + rect.w; x += 1) {
    push(x, rect.y)
    push(x, rect.y + rect.h - 1)
  }
  for (let y = rect.y; y < rect.y + rect.h; y += 1) {
    push(rect.x, y)
    push(rect.x + rect.w - 1, y)
  }
  let removed = 0
  for (let head = 0; head < queue.length; head += 1) {
    const index = queue[head]
    if (data[index * 4 + 3]) {
      data[index * 4 + 3] = 0
      removed += 1
    }
    const x = index % width
    const y = Math.floor(index / width)
    push(x - 1, y)
    push(x + 1, y)
    push(x, y - 1)
    push(x, y + 1)
  }
  return removed
}

export const splitRectComponents = (data, width, height, rect, connectivity = 8) => {
  if (!rect) return []
  if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > width || rect.y + rect.h > height) return []
  const steps = connectivity === 8
    ? [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]
    : [[-1, 0], [1, 0], [0, -1], [0, 1]]
  const seen = new Uint8Array(width * height)
  const components = []
  for (let startY = rect.y; startY < rect.y + rect.h; startY += 1) {
    for (let startX = rect.x; startX < rect.x + rect.w; startX += 1) {
      const start = startY * width + startX
      if (seen[start] || data[start * 4 + 3] < 16) continue
      const queue = [start]
      const pixels = []
      seen[start] = 1
      let minX = width
      let minY = height
      let maxX = 0
      let maxY = 0
      for (let head = 0; head < queue.length; head += 1) {
        const pixel = queue[head]
        const x = pixel % width
        const y = Math.floor(pixel / width)
        pixels.push(pixel)
        minX = Math.min(minX, x)
        minY = Math.min(minY, y)
        maxX = Math.max(maxX, x)
        maxY = Math.max(maxY, y)
        for (const [dx, dy] of steps) {
          const nx = x + dx
          const ny = y + dy
          if (nx < rect.x || ny < rect.y || nx >= rect.x + rect.w || ny >= rect.y + rect.h) continue
          const next = ny * width + nx
          if (seen[next] || data[next * 4 + 3] < 16) continue
          seen[next] = 1
          queue.push(next)
        }
      }
      components.push({ pixels, minX, minY, maxX, maxY, area: pixels.length })
    }
  }
  return components
}

export const detectContentRect = (data, width, height, threshold = 8) => {
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] <= threshold) continue
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (maxX < 0) return null
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

export const rectBorderBackground = (data, width, rect, tolerance = 32) => {
  if (!rect) return null
  const samples = []
  const collect = pixel => {
    const index = pixel * 4
    if (data[index + 3] > 16) samples.push([data[index], data[index + 1], data[index + 2]])
  }
  for (let x = rect.x; x < rect.x + rect.w; x += 1) {
    collect(rect.y * width + x)
    collect((rect.y + rect.h - 1) * width + x)
  }
  for (let y = rect.y; y < rect.y + rect.h; y += 1) {
    collect(y * width + rect.x)
    collect(y * width + rect.x + rect.w - 1)
  }
  if (!samples.length) return null
  let best = null
  let bestCount = 0
  for (const sample of samples) {
    let count = 0
    for (const other of samples) {
      if (Math.abs(other[0] - sample[0]) <= tolerance
        && Math.abs(other[1] - sample[1]) <= tolerance
        && Math.abs(other[2] - sample[2]) <= tolerance) count += 1
    }
    if (count > bestCount) {
      bestCount = count
      best = sample
    }
  }
  return bestCount >= samples.length * .6 ? best : null
}

export const wholeRectComponent = (data, width, rect) => {
  if (!rect) return []
  const pixels = []
  let minX = width
  let minY = Number.MAX_SAFE_INTEGER
  let maxX = -1
  let maxY = -1
  for (let y = rect.y; y < rect.y + rect.h; y += 1) {
    for (let x = rect.x; x < rect.x + rect.w; x += 1) {
      const index = y * width + x
      if (data[index * 4 + 3] < 16) continue
      pixels.push(index)
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  return pixels.length ? [{ pixels, minX, minY, maxX, maxY, area: pixels.length }] : []
}
