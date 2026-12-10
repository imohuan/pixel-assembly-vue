export const MAX_SIDE = 4080

const toInteger = value => {
  const number = Math.round(Number(value))
  return Number.isFinite(number) ? number : 0
}

export const defaultCreateCanvas = (width, height) => {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, toInteger(width) || 1)
  canvas.height = Math.max(1, toInteger(height) || 1)
  return canvas
}

export const clampSide = value => Math.max(1, Math.min(MAX_SIDE, toInteger(value) || 1))

export const scaleSize = (width, height, multiplier) => {
  const sourceWidth = toInteger(width)
  const sourceHeight = toInteger(height)
  const times = toInteger(multiplier)
  if (!sourceWidth || !sourceHeight || !times) return { width: 0, height: 0, valid: false }
  const nextWidth = sourceWidth * times
  const nextHeight = sourceHeight * times
  return {
    width: nextWidth <= MAX_SIDE ? nextWidth : 0,
    height: nextHeight <= MAX_SIDE ? nextHeight : 0,
    valid: Math.max(nextWidth, nextHeight) <= MAX_SIDE
  }
}

export const fitSize = (width, height, value, side) => {
  const sourceWidth = toInteger(width)
  const sourceHeight = toInteger(height)
  if (!sourceWidth || !sourceHeight) return { width: 0, height: 0 }
  const ratio = sourceWidth / sourceHeight
  const limit = Number.isFinite(value) && value > 0 ? value : 1
  let nextWidth
  let nextHeight
  if (side === 'height') {
    nextHeight = clampSide(limit)
    nextWidth = clampSide(nextHeight * ratio)
    if (Math.max(nextWidth, nextHeight) > MAX_SIDE) {
      nextWidth = MAX_SIDE
      nextHeight = clampSide(nextWidth / ratio)
    }
  } else {
    nextWidth = clampSide(limit)
    nextHeight = clampSide(nextWidth / ratio)
    if (Math.max(nextWidth, nextHeight) > MAX_SIDE) {
      nextHeight = MAX_SIDE
      nextWidth = clampSide(nextHeight * ratio)
    }
  }
  return { width: nextWidth, height: nextHeight }
}

export const findContentBounds = (data, width, height) => {
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] <= 0) continue
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (maxX < 0) return { x: 0, y: 0, w: 0, h: 0 }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

const readPixels = (source, makeCanvas) => {
  const width = source.width || source.naturalWidth || 0
  const height = source.height || source.naturalHeight || 0
  if (!width || !height) return null
  const canvas = makeCanvas(width, height)
  const context = canvas.getContext('2d')
  context.imageSmoothingEnabled = false
  context.clearRect(0, 0, width, height)
  context.drawImage(source, 0, 0, width, height)
  return { canvas, context, width, height }
}

export const cropToContent = (source, options = {}) => {
  const createCanvas = options.createCanvas || defaultCreateCanvas
  let bounds = options.bounds || null
  if (!bounds) {
    const pixels = options.pixels || readPixels(source, createCanvas)
    if (!pixels) return null
    const { context, width, height } = pixels
    bounds = findContentBounds(context.getImageData(0, 0, width, height).data, width, height)
  }
  const x = Math.max(0, Math.round(Number(bounds.x) || 0))
  const y = Math.max(0, Math.round(Number(bounds.y) || 0))
  const w = Math.round(Number(bounds.w) || 0)
  const h = Math.round(Number(bounds.h) || 0)
  bounds = { x, y, w, h }
  if (!bounds.w || !bounds.h) return createCanvas(1, 1)
  const canvas = createCanvas(bounds.w, bounds.h)
  const target = canvas.getContext('2d')
  target.imageSmoothingEnabled = false
  target.clearRect(0, 0, canvas.width, canvas.height)
  target.drawImage(source, bounds.x, bounds.y, bounds.w, bounds.h, 0, 0, bounds.w, bounds.h)
  return canvas
}

export const renderExport = (source, options, createCanvas) => {
  const makeCanvas = createCanvas || defaultCreateCanvas
  const width = Math.max(1, toInteger(options?.width) || source.width || 1)
  const height = Math.max(1, toInteger(options?.height) || source.height || 1)
  const background = options?.background || null
  const canvas = makeCanvas(width, height)
  const context = canvas.getContext('2d')
  context.imageSmoothingEnabled = false
  context.clearRect(0, 0, width, height)
  if (background) {
    context.fillStyle = background
    context.fillRect(0, 0, width, height)
  }
  context.drawImage(source, 0, 0, width, height)
  return canvas
}

export const dataUrlByteSize = value => {
  if (!value?.startsWith('data:')) return 0
  const encoded = value.split(',', 2)[1] || ''
  const padding = (encoded.match(/=*$/) || [''])[0].length
  return Math.max(0, Math.floor(encoded.length * 3 / 4) - padding)
}

export const formatBytes = value => {
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / 1024 / 1024).toFixed(2)} MB`
}
