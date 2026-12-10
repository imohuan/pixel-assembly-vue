import { clamp, decodeDataUrl } from './useImageUtils'
import { perfectPixelFromImageData } from './usePerfectPixel'
import { perfectPixelPythonFromImageData } from './usePerfectPixelPython'
import { padToFullFrame, previewCanvasSize } from './fullFrame.js'
import {
  normalizeRect,
  rectEdgeColors,
  removeRectEdgeBackground,
  restoreRectBackground,
  splitRectComponents,
  detectContentRect,
  rectBorderBackground,
  wholeRectComponent
} from './islandRect.js'

const MAX_SIDE_LIMIT = 4096
const ISLAND_TINTS = [
  [255, 118, 92],
  [95, 172, 255],
  [188, 255, 92],
  [255, 198, 74],
  [197, 130, 255],
  [82, 226, 190]
]

export const PIXEL_DEFAULTS = Object.freeze({
  algorithm: 'perfectPython',
  width: 160,
  height: 0,
  maxSide: 2048,
  aspect: 0,
  downsample: 'nearest',
  upsample: 'nearest',
  colors: 256,
  palette: 'adaptive',
  levels: 32,
  quantize: 1,
  saturation: 100,
  contrast: 100,
  brightness: 100,
  gamma: 1,
  alphaKeep: 1,
  alphaCut: 128,
  despeckle: 0,
  logoX: 0,
  logoY: 0,
  keepAlphaColor: true,
  dither: false,
  previewScale: 4
})

export const PERFECT_PIXEL_DEFAULTS = Object.freeze({
  perfectSampleMethod: 'center',
  perfectGridWidth: 0,
  perfectGridHeight: 0,
  perfectRefineIntensity: .25,
  perfectFixSquare: true
})

export const PERFECT_PIXEL_PYTHON_DEFAULTS = Object.freeze({
  perfectSampleMethod: 'center',
  perfectOutputWidth: 0,
  perfectGridWidth: 0,
  perfectGridHeight: 0,
  perfectRefineIntensity: .25,
  perfectFixSquare: true
})

export const SPLIT_DEFAULTS = Object.freeze({
  removeBg: 'auto',
  tolerance: 32,
  connectivity: 8,
  splitIslands: true,
  minArea: 0
})

const number = (value, fallback = 0) => {
  const result = Number(value)
  return Number.isFinite(result) ? result : fallback
}

const clampNumber = (value, min, max, fallback = 0) => clamp(number(value, fallback), min, max)

export const normalizePixelConfig = (config = {}) => ({
  algorithm: ['none', 'standard', 'perfect', 'perfectPython'].includes(config.algorithm) ? config.algorithm : PIXEL_DEFAULTS.algorithm,
  width: clamp(Math.round(number(config.width, PIXEL_DEFAULTS.width)), 1, 2048),
  height: clamp(Math.round(number(config.height, PIXEL_DEFAULTS.height)), 0, 2048),
  maxSide: clamp(Math.round(number(config.maxSide, PIXEL_DEFAULTS.maxSide)), 1, MAX_SIDE_LIMIT),
  aspect: clampNumber(config.aspect, 0, 10, PIXEL_DEFAULTS.aspect),
  downsample: ['nearest', 'area', 'bilinear', 'bicubic'].includes(config.downsample) ? config.downsample : PIXEL_DEFAULTS.downsample,
  upsample: ['nearest', 'bilinear'].includes(config.upsample) ? config.upsample : PIXEL_DEFAULTS.upsample,
  colors: clamp(Math.round(number(config.colors, PIXEL_DEFAULTS.colors)), 0, 4096),
  palette: ['adaptive', 'fixed', 'grayscale'].includes(config.palette) ? config.palette : PIXEL_DEFAULTS.palette,
  levels: clamp(Math.round(number(config.levels, PIXEL_DEFAULTS.levels)), 2, 64),
  quantize: clampNumber(config.quantize, 0, 1, PIXEL_DEFAULTS.quantize),
  saturation: clamp(number(config.saturation, PIXEL_DEFAULTS.saturation), 0, 300),
  contrast: clamp(number(config.contrast, PIXEL_DEFAULTS.contrast), 0, 300),
  brightness: clamp(number(config.brightness, PIXEL_DEFAULTS.brightness), 0, 300),
  gamma: clampNumber(config.gamma, .2, 3, PIXEL_DEFAULTS.gamma),
  alphaKeep: clamp(Math.round(number(config.alphaKeep, PIXEL_DEFAULTS.alphaKeep)), 0, 255),
  alphaCut: clamp(Math.round(number(config.alphaCut, PIXEL_DEFAULTS.alphaCut)), 0, 255),
  despeckle: clamp(Math.round(number(config.despeckle, PIXEL_DEFAULTS.despeckle)), 0, 8),
  logoX: clamp(number(config.logoX, PIXEL_DEFAULTS.logoX), 0, 100),
  logoY: clamp(number(config.logoY, PIXEL_DEFAULTS.logoY), 0, 100),
  keepAlphaColor: config.keepAlphaColor !== false,
  dither: config.dither === true,
  previewScale: clamp(Math.round(number(config.previewScale, PIXEL_DEFAULTS.previewScale)), 1, 16),
  perfectSampleMethod: ['center', 'median', 'majority'].includes(config.perfectSampleMethod) ? config.perfectSampleMethod : 'center',
  perfectOutputWidth: clamp(Math.round(number(config.perfectOutputWidth, 0)), 0, 4096),
  perfectGridWidth: clamp(Math.round(number(config.perfectGridWidth, 0)), 0, 4096),
  perfectGridHeight: clamp(Math.round(number(config.perfectGridHeight, 0)), 0, 4096),
  perfectRefineIntensity: clampNumber(config.perfectRefineIntensity, 0, .5, .25),
  perfectFixSquare: config.perfectFixSquare !== false
})

export const normalizeSplitConfig = (config = {}) => ({
  removeBg: ['auto', 'edge', 'smart', 'none'].includes(config.removeBg) ? config.removeBg : SPLIT_DEFAULTS.removeBg,
  tolerance: clamp(Math.round(number(config.tolerance, SPLIT_DEFAULTS.tolerance)), 0, 255),
  connectivity: Number(config.connectivity) === 8 ? 8 : 4,
  splitIslands: config.splitIslands !== false,
  minArea: clamp(Math.round(number(config.minArea, SPLIT_DEFAULTS.minArea)), 0, 100000),
  seed: clamp(Math.round(number(config.seed, 1)), 1, 999999999),
  opacity: config.opacity == null ? null : clampNumber(config.opacity, 0, 1, .32),
  bgOpacity: config.bgOpacity == null ? 0 : clampNumber(config.bgOpacity, 0, 1, 0)
})

const applySmoothing = (context, mode) => {
  if (mode === 'nearest') {
    context.imageSmoothingEnabled = false
    return
  }
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = mode === 'area' || mode === 'bicubic' ? 'high' : 'medium'
}

const outputSize = (sourceWidth, sourceHeight, config) => {
  const ratio = config.aspect > 0 ? config.aspect : sourceWidth / sourceHeight
  let width = config.width
  let height = config.height || Math.max(1, Math.round(width / ratio))
  if (!config.height) width = Math.max(1, Math.round(height * ratio))
  const longest = Math.max(width, height)
  if (longest > config.maxSide) {
    const scale = config.maxSide / longest
    width = Math.max(1, Math.round(width * scale))
    height = Math.max(1, Math.round(height * scale))
  }
  return { width, height }
}

const applyColorAdjustments = (data, config) => {
  const saturation = config.saturation / 100
  const contrast = config.contrast / 100
  const brightness = config.brightness / 100
  const gamma = config.gamma === 1 ? null : 1 / config.gamma
  const matrix = [
    .213 + .787 * saturation, .715 - .715 * saturation, .072 - .072 * saturation,
    .213 - .213 * saturation, .715 + .285 * saturation, .072 - .072 * saturation,
    .213 - .213 * saturation, .715 - .715 * saturation, .072 + .928 * saturation
  ]
  for (let index = 0; index < data.length; index += 4) {
    let red = data[index] / 255
    let green = data[index + 1] / 255
    let blue = data[index + 2] / 255
    const nextRed = matrix[0] * red + matrix[1] * green + matrix[2] * blue
    const nextGreen = matrix[3] * red + matrix[4] * green + matrix[5] * blue
    const nextBlue = matrix[6] * red + matrix[7] * green + matrix[8] * blue
    red = nextRed
    green = nextGreen
    blue = nextBlue
    if (gamma) {
      red = Math.pow(clamp(red, 0, 1), gamma)
      green = Math.pow(clamp(green, 0, 1), gamma)
      blue = Math.pow(clamp(blue, 0, 1), gamma)
    }
    red = (red - .5) * contrast + .5
    green = (green - .5) * contrast + .5
    blue = (blue - .5) * contrast + .5
    red *= brightness
    green *= brightness
    blue *= brightness
    data[index] = clamp(Math.round(red * 255), 0, 255)
    data[index + 1] = clamp(Math.round(green * 255), 0, 255)
    data[index + 2] = clamp(Math.round(blue * 255), 0, 255)
  }
}

const quantizeFixed = (data, config) => {
  const step = 255 / Math.max(1, config.levels - 1)
  for (let index = 0; index < data.length; index += 4) {
    data[index] = Math.round(data[index] / step) * step
    data[index + 1] = Math.round(data[index + 1] / step) * step
    data[index + 2] = Math.round(data[index + 2] / step) * step
  }
}

const quantizeGrayscale = data => {
  for (let index = 0; index < data.length; index += 4) {
    const gray = Math.round(data[index] * .2126 + data[index + 1] * .7152 + data[index + 2] * .0722)
    data[index] = gray
    data[index + 1] = gray
    data[index + 2] = gray
  }
}

const buildAdaptivePalette = (data, config) => {
  const count = config.colors
  if (!count) return []
  const pixels = []
  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3] < config.alphaKeep) continue
    pixels.push([data[index], data[index + 1], data[index + 2]])
  }
  if (!pixels.length) return []
  if (pixels.length <= count) {
    const unique = new Map()
    for (const pixel of pixels) {
      const key = pixel.join(',')
      if (!unique.has(key)) unique.set(key, pixel)
    }
    return [...unique.values()].slice(0, count)
  }
  const buckets = new Map()
  const shift = Math.max(1, Math.ceil(Math.log2(pixels.length / count) / 3))
  for (const pixel of pixels) {
    const key = `${pixel[0] >> shift},${pixel[1] >> shift},${pixel[2] >> shift}`
    const bucket = buckets.get(key) || { total: [0, 0, 0], count: 0 }
    bucket.total[0] += pixel[0]
    bucket.total[1] += pixel[1]
    bucket.total[2] += pixel[2]
    bucket.count += 1
    buckets.set(key, bucket)
  }
  return [...buckets.values()]
    .sort((left, right) => right.count - left.count)
    .slice(0, count)
    .map(bucket => bucket.total.map(value => Math.round(value / bucket.count)))
}

const quantizeAdaptive = (data, width, config) => {
  const palette = buildAdaptivePalette(data, config)
  if (!palette.length) return
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
  const strength = config.dither ? config.quantize : 0
  for (let pixelIndex = 0, index = 0; index < data.length; index += 4, pixelIndex += 1) {
    if (data[index + 3] < config.alphaKeep) continue
    const x = pixelIndex % width
    const y = Math.floor(pixelIndex / width)
    const bias = strength ? (bayer[(y % 4) * 4 + (x % 4)] / 15 - .5) * strength * 8 : 0
    const source = [data[index] + bias, data[index + 1] + bias, data[index + 2] + bias]
    let best = palette[0]
    let bestDistance = Infinity
    for (const color of palette) {
      const distance = (source[0] - color[0]) ** 2 + (source[1] - color[1]) ** 2 + (source[2] - color[2]) ** 2
      if (distance < bestDistance) {
        bestDistance = distance
        best = color
      }
    }
    data[index] = best[0]
    data[index + 1] = best[1]
    data[index + 2] = best[2]
  }
}

const despeckle = (imageData, radius) => {
  if (!radius) return
  const source = new Uint8ClampedArray(imageData.data)
  const { width, height } = imageData
  const offsets = []
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (dx || dy) offsets.push([dx, dy])
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4
      if (source[index + 3] >= 128) continue
      let total = 0
      let count = 0
      for (const [dx, dy] of offsets) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const neighbor = (ny * width + nx) * 4
        if (source[neighbor + 3] < 128) continue
        total += source[neighbor + 3]
        count += 1
      }
      if (count && total / count >= 96) imageData.data[index + 3] = Math.round(total / count)
    }
  }
}

const colorHex = (red, green, blue) => `#${[red, green, blue].map(value => value.toString(16).padStart(2, '0')).join('')}`

export const convertPixels = async (dataUrl, input = {}) => {
  const config = normalizePixelConfig(input)
  const { image: source, sourceWidth, sourceHeight, fullWidth, fullHeight, bounds } = await cropImageSource(dataUrl)
  const frame = { fullWidth, fullHeight, bounds }
  try {
    if (!sourceWidth || !sourceHeight) throw new Error('图片尺寸为空')
    if (config.algorithm === 'none') {
      const canvas = document.createElement('canvas')
      canvas.width = sourceWidth
      canvas.height = sourceHeight
      const context = canvas.getContext('2d', { willReadFrequently: true })
      context.imageSmoothingEnabled = false
      context.clearRect(0, 0, sourceWidth, sourceHeight)
      context.drawImage(source, 0, 0, sourceWidth, sourceHeight)
      const imageData = padToFullFrame(context.getImageData(0, 0, sourceWidth, sourceHeight), frame)
      canvas.width = imageData.width
      canvas.height = imageData.height
      context.putImageData(imageData, 0, 0)
      const colors = new Map()
      let visiblePixels = 0
      for (let index = 0; index < imageData.data.length; index += 4) {
        if (imageData.data[index + 3] < 128) continue
        visiblePixels += 1
        const hex = colorHex(imageData.data[index], imageData.data[index + 1], imageData.data[index + 2])
        colors.set(hex, (colors.get(hex) || 0) + 1)
      }
      const palette = [...colors.entries()].map(([color, count]) => ({ color, count })).sort((left, right) => right.count - left.count)
      const dataUrl = canvas.toDataURL('image/png')
      return {
        sourceWidth: fullWidth,
        sourceHeight: fullHeight,
        width: imageData.width,
        height: imageData.height,
        dataUrl,
        previewUrl: dataUrl,
        exportWidth: imageData.width,
        exportHeight: imageData.height,
        colorCount: colors.size,
        visiblePixels,
        palette: palette.slice(0, 256),
        config
      }
    }
    if (config.algorithm === 'perfect') {
      const workCanvas = document.createElement('canvas')
      workCanvas.width = sourceWidth
      workCanvas.height = sourceHeight
      const workContext = workCanvas.getContext('2d', { willReadFrequently: true })
      workContext.drawImage(source, 0, 0, sourceWidth, sourceHeight)
        let imageData = perfectPixelFromImageData(workContext.getImageData(0, 0, sourceWidth, sourceHeight), {
          sampleMethod: config.perfectSampleMethod,
          gridWidth: config.perfectGridWidth,
          gridHeight: config.perfectGridHeight,
          refineIntensity: config.perfectRefineIntensity,
          fixSquare: config.perfectFixSquare
        })
      imageData = padToFullFrame(imageData, frame)
      workCanvas.width = imageData.width
      workCanvas.height = imageData.height
      workContext.putImageData(imageData, 0, 0)
      const colors = new Map()
      let visiblePixels = 0
      for (let index = 0; index < imageData.data.length; index += 4) {
        if (imageData.data[index + 3] < 128) continue
        visiblePixels += 1
        const hex = colorHex(imageData.data[index], imageData.data[index + 1], imageData.data[index + 2])
        colors.set(hex, (colors.get(hex) || 0) + 1)
      }
      const palette = [...colors.entries()].map(([color, count]) => ({ color, count })).sort((left, right) => right.count - left.count)
      const previewSize = previewCanvasSize(imageData, frame)
      const exportCanvas = document.createElement('canvas')
      exportCanvas.width = previewSize?.width || imageData.width
      exportCanvas.height = previewSize?.height || imageData.height
      const exportContext = exportCanvas.getContext('2d')
      applySmoothing(exportContext, 'nearest')
      exportContext.drawImage(workCanvas, 0, 0, exportCanvas.width, exportCanvas.height)
      return {
        sourceWidth: fullWidth,
        sourceHeight: fullHeight,
        width: imageData.width,
        height: imageData.height,
        dataUrl: workCanvas.toDataURL('image/png'),
        previewUrl: exportCanvas.toDataURL('image/png'),
        exportWidth: exportCanvas.width,
        exportHeight: exportCanvas.height,
        colorCount: colors.size,
        visiblePixels,
        palette: palette.slice(0, 256),
        config
      }
    }

    if (config.algorithm === 'perfectPython') {
      const workCanvas = document.createElement('canvas')
      workCanvas.width = sourceWidth
      workCanvas.height = sourceHeight
      const workContext = workCanvas.getContext('2d', { willReadFrequently: true })
      workContext.drawImage(source, 0, 0, sourceWidth, sourceHeight)
      let imageData = await perfectPixelPythonFromImageData(workContext.getImageData(0, 0, sourceWidth, sourceHeight), {
        sampleMethod: config.perfectSampleMethod,
        outputWidth: config.perfectOutputWidth,
        gridWidth: config.perfectGridWidth,
        gridHeight: config.perfectGridHeight,
        refineIntensity: config.perfectRefineIntensity,
        fixSquare: config.perfectFixSquare
      })
      imageData = padToFullFrame(imageData, frame)
      workCanvas.width = imageData.width
      workCanvas.height = imageData.height
      workContext.putImageData(imageData, 0, 0)
      const colors = new Map()
      let visiblePixels = 0
      for (let index = 0; index < imageData.data.length; index += 4) {
        if (imageData.data[index + 3] < 128) continue
        visiblePixels += 1
        const hex = colorHex(imageData.data[index], imageData.data[index + 1], imageData.data[index + 2])
        colors.set(hex, (colors.get(hex) || 0) + 1)
      }
      const palette = [...colors.entries()].map(([color, count]) => ({ color, count })).sort((left, right) => right.count - left.count)
      const previewSize = previewCanvasSize(imageData, frame)
      const exportCanvas = document.createElement('canvas')
      exportCanvas.width = previewSize?.width || imageData.width
      exportCanvas.height = previewSize?.height || imageData.height
      const exportContext = exportCanvas.getContext('2d')
      applySmoothing(exportContext, 'nearest')
      exportContext.drawImage(workCanvas, 0, 0, exportCanvas.width, exportCanvas.height)
      return {
        sourceWidth: fullWidth,
        sourceHeight: fullHeight,
        width: imageData.width,
        height: imageData.height,
        dataUrl: workCanvas.toDataURL('image/png'),
        previewUrl: exportCanvas.toDataURL('image/png'),
        exportWidth: exportCanvas.width,
        exportHeight: exportCanvas.height,
        colorCount: colors.size,
        visiblePixels,
        palette: palette.slice(0, 256),
        config
      }
    }

    const size = outputSize(sourceWidth, sourceHeight, config)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    const downscaling = size.width < sourceWidth || size.height < sourceHeight
    applySmoothing(context, downscaling ? config.downsample : config.upsample)
    context.clearRect(0, 0, size.width, size.height)
    context.drawImage(source, 0, 0, size.width, size.height)

    let imageData = context.getImageData(0, 0, size.width, size.height)
    const logoX = Math.floor(imageData.width * config.logoX / 100)
    const logoY = Math.floor(imageData.height * config.logoY / 100)
    if (logoX || logoY) {
      for (let y = logoY; y < imageData.height; y += 1) {
        for (let x = logoX; x < imageData.width; x += 1) {
          const index = (y * imageData.width + x) * 4
          imageData.data[index + 3] = 0
          if (!config.keepAlphaColor) {
            imageData.data[index] = 0
            imageData.data[index + 1] = 0
            imageData.data[index + 2] = 0
          }
        }
      }
    }

    applyColorAdjustments(imageData.data, config)
    if (config.palette === 'fixed') quantizeFixed(imageData.data, config)
    else if (config.palette === 'adaptive') quantizeAdaptive(imageData.data, imageData.width, config)
    else if (config.palette === 'grayscale') quantizeGrayscale(imageData.data)

    for (let index = 3; index < imageData.data.length; index += 4) {
      const alpha = imageData.data[index]
      imageData.data[index] = alpha < config.alphaCut ? 0 : 255
      if (!imageData.data[index] && !config.keepAlphaColor) {
        imageData.data[index - 3] = 0
        imageData.data[index - 2] = 0
        imageData.data[index - 1] = 0
      }
    }
    despeckle(imageData, config.despeckle)

    imageData = padToFullFrame(imageData, frame)

    canvas.width = imageData.width
    canvas.height = imageData.height
    context.putImageData(imageData, 0, 0)

    const colors = new Map()
    let visiblePixels = 0
    for (let index = 0; index < imageData.data.length; index += 4) {
      if (imageData.data[index + 3] < 128) continue
      visiblePixels += 1
      const hex = colorHex(imageData.data[index], imageData.data[index + 1], imageData.data[index + 2])
      colors.set(hex, (colors.get(hex) || 0) + 1)
    }
    const palette = [...colors.entries()]
      .map(([color, count]) => ({ color, count }))
      .sort((left, right) => right.count - left.count)

    const exportCanvas = document.createElement('canvas')
    const previewSize = previewCanvasSize(imageData, frame)
    exportCanvas.width = previewSize?.width || canvas.width
    exportCanvas.height = previewSize?.height || canvas.height
    const exportContext = exportCanvas.getContext('2d')
    applySmoothing(exportContext, 'nearest')
    exportContext.clearRect(0, 0, exportCanvas.width, exportCanvas.height)
    exportContext.drawImage(canvas, 0, 0, exportCanvas.width, exportCanvas.height)

    return {
      sourceWidth: fullWidth,
      sourceHeight: fullHeight,
      width: canvas.width,
      height: canvas.height,
      dataUrl: canvas.toDataURL('image/png'),
      previewUrl: exportCanvas.toDataURL('image/png'),
      exportWidth: exportCanvas.width,
      exportHeight: exportCanvas.height,
      colorCount: colors.size,
      visiblePixels,
      palette: palette.slice(0, 256),
      config
    }
  } finally {
    source.close?.()
  }
}

const removeEdgeBackground = (data, width, height, tolerance, protectMask = null) => {
  const samples = [
    data[0], data[1], data[2],
    data[(width - 1) * 4], data[(width - 1) * 4 + 1], data[(width - 1) * 4 + 2],
    data[(height - 1) * width * 4], data[(height - 1) * width * 4 + 1], data[(height - 1) * width * 4 + 2],
    data[(height * width - 1) * 4 - 3], data[(height * width - 1) * 4 - 2], data[(height * width - 1) * 4 - 1]
  ]
  const stack = []
  const seen = new Uint8Array(width * height)
  for (let x = 0; x < width; x += 1) {
    stack.push(x, (height - 1) * width + x)
  }
  for (let y = 0; y < height; y += 1) {
    stack.push(y * width, y * width + width - 1)
  }
  const near = index => {
    const source = index * 4
    for (let sample = 0; sample < samples.length; sample += 3) {
      if (Math.abs(data[source] - samples[sample]) <= tolerance
        && Math.abs(data[source + 1] - samples[sample + 1]) <= tolerance
        && Math.abs(data[source + 2] - samples[sample + 2]) <= tolerance) return true
    }
    return false
  }
  while (stack.length) {
    const pixel = stack.pop()
    if (protectMask?.[pixel]) {
      seen[pixel] = 1
      continue
    }
    if (seen[pixel] || !near(pixel)) continue
    seen[pixel] = 1
    data[pixel * 4 + 3] = 0
    const x = pixel % width
    const y = Math.floor(pixel / width)
    if (x > 0) stack.push(pixel - 1)
    if (x < width - 1) stack.push(pixel + 1)
    if (y > 0) stack.push(pixel - width)
    if (y < height - 1) stack.push(pixel + width)
  }
}

const removeEdgeBackgroundSmart = (data, width, height, tolerance, protectMask = null) => {
  const total = width * height
  const samples = [
    data[0], data[1], data[2],
    data[(width - 1) * 4], data[(width - 1) * 4 + 1], data[(width - 1) * 4 + 2],
    data[(height - 1) * width * 4], data[(height - 1) * width * 4 + 1], data[(height - 1) * width * 4 + 2],
    data[(total - 1) * 4], data[(total - 1) * 4 + 1], data[(total - 1) * 4 + 2]
  ]
  const strictTolerance = Math.max(2, Math.round(tolerance * .35))
  const strict = new Uint8Array(total)
  const broad = new Uint8Array(total)
  const protect = new Uint8Array(total)
  const closeToSample = (offset, limit) => {
    for (let sample = 0; sample < samples.length; sample += 3) {
      if (Math.abs(data[offset] - samples[sample]) <= limit
        && Math.abs(data[offset + 1] - samples[sample + 1]) <= limit
        && Math.abs(data[offset + 2] - samples[sample + 2]) <= limit) return true
    }
    return false
  }
  for (let index = 0; index < total; index += 1) {
    const offset = index * 4
    if (data[offset + 3] < 16) {
      strict[index] = 1
      broad[index] = 1
      continue
    }
    broad[index] = closeToSample(offset, tolerance) ? 1 : 0
    strict[index] = closeToSample(offset, strictTolerance) ? 1 : 0
  }
  if (protectMask) {
    for (let index = 0; index < total; index += 1) {
      if (protectMask[index]) protect[index] = 1
    }
  }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      if (!broad[index]) continue
      const colors = new Set()
      for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
        const ny = y + offsetY
        if (ny < 0 || ny >= height) continue
        for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
          const nx = x + offsetX
          if (nx < 0 || nx >= width) continue
          const at = (ny * width + nx) * 4
          if (data[at + 3] < 16) continue
          colors.add((data[at] >> 4) << 8 | (data[at + 1] >> 4) << 4 | (data[at + 2] >> 4))
          if (colors.size >= 6) break
        }
        if (colors.size >= 6) break
      }
      if (colors.size >= 6) protect[index] = 1
    }
  }

  const sealed = new Uint8Array(total)
  for (let index = 0; index < total; index += 1) {
    if (broad[index] && !protect[index]) continue
    const x = index % width
    const y = Math.floor(index / width)
    for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
      const ny = y + offsetY
      if (ny < 0 || ny >= height) continue
      for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
        const nx = x + offsetX
        if (nx < 0 || nx >= width) continue
        sealed[ny * width + nx] = 1
      }
    }
  }

  const safe = new Uint8Array(total)
  const queue = new Int32Array(total)
  let head = 0
  let tail = 0
  const push = index => {
    if (safe[index] || !strict[index] || protect[index] || sealed[index]) return
    safe[index] = 1
    queue[tail++] = index
  }
  for (let x = 0; x < width; x += 1) {
    push(x)
    push((height - 1) * width + x)
  }
  for (let y = 0; y < height; y += 1) {
    push(y * width)
    push(y * width + width - 1)
  }
  while (head < tail) {
    const index = queue[head++]
    const x = index % width
    const y = Math.floor(index / width)
    if (x > 0) push(index - 1)
    if (x < width - 1) push(index + 1)
    if (y > 0) push(index - width)
    if (y < height - 1) push(index + width)
  }

  const remove = new Uint8Array(total)
  remove.set(safe)
  for (let index = 0; index < total; index += 1) {
    if (!safe[index]) continue
    const x = index % width
    const y = Math.floor(index / width)
    for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
      const ny = y + offsetY
      if (ny < 0 || ny >= height) continue
      for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
        const nx = x + offsetX
        if (nx < 0 || nx >= width) continue
        const next = ny * width + nx
        if (broad[next] && !protect[next]) remove[next] = 1
      }
    }
  }
  for (let index = 0; index < total; index += 1) {
    if (remove[index]) data[index * 4 + 3] = 0
  }
}

const removeBackgroundWithOpacity = (data, width, height, apply, opacity) => {
  const total = width * height
  const original = new Uint8ClampedArray(total)
  for (let index = 0; index < total; index += 1) original[index] = data[index * 4 + 3]
  apply()
  const removed = new Uint8Array(total)
  for (let index = 0; index < total; index += 1) {
    if (original[index] > 8 && data[index * 4 + 3] < 8) removed[index] = 1
  }
  return { original, removed }
}

const restoreRemovedBackground = (data, original, removed, opacity) => {
  const scale = clamp(Number(opacity), 0, 1)
  for (let index = 0; index < removed.length; index += 1) {
    if (!removed[index]) continue
    data[index * 4 + 3] = Math.round(original[index] * scale)
  }
}

const sortComponentsByLayout = components => {
  if (components.length < 2) return components
  const heights = components.map(component => component.maxY - component.minY + 1).sort((a, b) => a - b)
  const medianHeight = heights[Math.floor(heights.length / 2)] || 1
  const tolerance = Math.max(2, medianHeight * .5)
  const rows = []
  const byCenterY = [...components].sort((a, b) => (a.minY + a.maxY) - (b.minY + b.maxY))
  for (const component of byCenterY) {
    const centerY = (component.minY + component.maxY) / 2
    const row = rows.find(item => Math.abs(item.anchorY - centerY) <= tolerance)
    if (row) {
      row.items.push(component)
    } else {
      rows.push({ anchorY: centerY, items: [component] })
    }
  }
  rows.sort((a, b) => a.anchorY - b.anchorY)
  const ordered = []
  for (const row of rows) {
    row.items.sort((a, b) => a.minX - b.minX)
    ordered.push(...row.items)
  }
  return ordered
}

const splitComponents = (data, width, height, connectivity) => {
  const mask = new Uint8Array(width * height)
  for (let index = 0; index < mask.length; index += 1) {
    mask[index] = data[index * 4 + 3] >= 16 ? 1 : 0
  }
  const seen = new Uint8Array(width * height)
  const components = []
  const steps = connectivity === 8
    ? [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]
    : [[-1, 0], [1, 0], [0, -1], [0, 1]]
  for (let start = 0; start < width * height; start += 1) {
    if (!mask[start] || seen[start]) continue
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
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const next = ny * width + nx
        if (mask[next] && !seen[next]) {
          seen[next] = 1
          queue.push(next)
        }
      }
    }
    components.push({ pixels, minX, minY, maxX, maxY, area: pixels.length })
  }
  return sortComponentsByLayout(components)
}

const wholeComponent = (data, width, height) => {
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  const pixels = []
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    if (data[pixel * 4 + 3] < 16) continue
    pixels.push(pixel)
    const x = pixel % width
    const y = Math.floor(pixel / width)
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  return pixels.length ? [{ pixels, minX, minY, maxX, maxY, area: pixels.length }] : []
}

const cropImageSource = async dataUrl => {
  const source = await decodeDataUrl(dataUrl)
  const width = source.width || source.naturalWidth || 0
  const height = source.height || source.naturalHeight || 0
  const full = { fullWidth: width, fullHeight: height, bounds: { x: 0, y: 0, width, height } }
  if (!width || !height) return { image: source, sourceWidth: width, sourceHeight: height, ...full }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.clearRect(0, 0, width, height)
  context.drawImage(source, 0, 0, width, height)
  const imageData = context.getImageData(0, 0, width, height)
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4
      if (imageData.data[index + 3] < 1) continue
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
  }
  if (maxX < 0 || (minX === 0 && minY === 0 && maxX === width - 1 && maxY === height - 1)) {
    return { image: source, sourceWidth: width, sourceHeight: height, ...full }
  }
  const cropWidth = maxX - minX + 1
  const cropHeight = maxY - minY + 1
  const cropCanvas = document.createElement('canvas')
  cropCanvas.width = cropWidth
  cropCanvas.height = cropHeight
  const cropContext = cropCanvas.getContext('2d', { willReadFrequently: true })
  cropContext.clearRect(0, 0, cropWidth, cropHeight)
  cropContext.drawImage(source, minX, minY, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight)
  return {
    image: cropCanvas,
    sourceWidth: cropWidth,
    sourceHeight: cropHeight,
    fullWidth: width,
    fullHeight: height,
    bounds: { x: minX, y: minY, width: cropWidth, height: cropHeight }
  }
}

const componentCanvas = (data, width, component) => {
  const outputWidth = component.maxX - component.minX + 1
  const outputHeight = component.maxY - component.minY + 1
  const canvas = document.createElement('canvas')
  canvas.width = outputWidth
  canvas.height = outputHeight
  const context = canvas.getContext('2d')
  const image = context.createImageData(outputWidth, outputHeight)
  for (const pixel of component.pixels) {
    const x = pixel % width - component.minX
    const y = Math.floor(pixel / width) - component.minY
    const source = pixel * 4
    const target = (y * outputWidth + x) * 4
    image.data[target] = data[source]
    image.data[target + 1] = data[source + 1]
    image.data[target + 2] = data[source + 2]
    image.data[target + 3] = data[source + 3]
  }
  context.putImageData(image, 0, 0)
  return canvas
}

const tintedCanvas = (data, width, height, components, seed = 1, opacity = null) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  const image = new ImageData(new Uint8ClampedArray(data), width, height)
  const count = Math.max(1, components.length)
  let random = Math.max(1, Math.floor(Number(seed) || 1)) * 9301 + 49297
  const nextRandom = () => {
    random = random * 16807 % 2147483647
    return Math.floor(random / 2147483647 * count)
  }
  const indices = Array.from({ length: count }, (_, index) => index)
  for (let index = indices.length - 1; index > 0; index -= 1) {
    const swap = nextRandom()
    const temp = indices[index]
    indices[index] = indices[swap]
    indices[swap] = temp
  }
  const mix = opacity == null
    ? (components.length > 1 ? .32 : .16)
    : Math.max(0, Math.min(1, Number(opacity)))
  components.forEach((component, index) => {
    const tint = ISLAND_TINTS[indices[index] % ISLAND_TINTS.length]
    for (const pixel of component.pixels) {
      const offset = pixel * 4
      if (!image.data[offset + 3]) continue
      image.data[offset] = Math.round(image.data[offset] * (1 - mix) + tint[0] * mix)
      image.data[offset + 1] = Math.round(image.data[offset + 1] * (1 - mix) + tint[1] * mix)
      image.data[offset + 2] = Math.round(image.data[offset + 2] * (1 - mix) + tint[2] * mix)
    }
  })
  context.putImageData(image, 0, 0)
  return canvas
}

export const tintedDataUrl = async (dataUrl, input = {}) => {
  const config = normalizeSplitConfig(input)
  const protectMask = input.protectMask instanceof Uint8Array ? input.protectMask : null
  const source = await decodeDataUrl(dataUrl)
  try {
    const width = source.width || source.naturalWidth || 0
    const height = source.height || source.naturalHeight || 0
    if (!width || !height) throw new Error('像素图尺寸为空')
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.clearRect(0, 0, width, height)
    context.drawImage(source, 0, 0)
    const imageData = context.getImageData(0, 0, width, height)
    const data = imageData.data
    const activeRect = normalizeRect(input.rect, width, height)
    if (activeRect) {
      const removeBg = config.removeBg === 'none' ? null : config.removeBg
      const before = new Uint8ClampedArray(data)
      if (removeBg === 'edge' || removeBg === 'smart') {
        removeRectEdgeBackground(data, width, height, activeRect, config.tolerance, protectMask)
      } else if (removeBg === 'auto') {
        const colors = rectEdgeColors(data, width, activeRect)
        if (colors.length) removeRectEdgeBackground(data, width, height, activeRect, config.tolerance, protectMask)
      }
      const components = splitRectComponents(data, width, height, activeRect, config.connectivity)
        .filter(component => component.pixels.length >= config.minArea)
      restoreRectBackground(data, before, config.bgOpacity)
      return tintedCanvas(data, width, height, components, config.seed, config.opacity).toDataURL('image/png')
    }
    let transparent = 0
    for (let index = 3; index < data.length; index += 4) if (data[index] < 250) transparent += 1
    const smartEdge = config.removeBg === 'smart'
    const autoEdge = config.removeBg === 'edge' || (config.removeBg === 'auto' && transparent / (width * height) < .01)
    let background = null
    if (smartEdge) background = removeBackgroundWithOpacity(data, width, height, () => removeEdgeBackgroundSmart(data, width, height, config.tolerance, protectMask), config.bgOpacity)
    else if (autoEdge) background = removeBackgroundWithOpacity(data, width, height, () => removeEdgeBackground(data, width, height, config.tolerance, protectMask), config.bgOpacity)
    const components = splitComponents(data, width, height, config.connectivity)
      .filter(component => component.pixels.length >= config.minArea)
    if (background) restoreRemovedBackground(data, background.original, background.removed, config.bgOpacity)
    return tintedCanvas(data, width, height, components, config.seed, config.opacity).toDataURL('image/png')
  } finally {
    source.close?.()
  }
}

export const splitPixels = async (dataUrl, input = {}) => {
  const config = normalizeSplitConfig(input)
  const protectMask = input.protectMask instanceof Uint8Array ? input.protectMask : null
  const source = await decodeDataUrl(dataUrl)
  try {
    const width = source.width || source.naturalWidth || 0
    const height = source.height || source.naturalHeight || 0
    if (!width || !height) throw new Error('像素图尺寸为空')
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.clearRect(0, 0, width, height)
    context.drawImage(source, 0, 0)
    const imageData = context.getImageData(0, 0, width, height)
    const data = imageData.data

    const activeRect = normalizeRect(input.rect, width, height)
      || (input.autoRect ? detectContentRect(data, width, height) : null)
    if (activeRect) {
      const before = new Uint8ClampedArray(data)
      const background = input.autoRect ? rectBorderBackground(data, width, activeRect, config.tolerance) : null
      const colors = rectEdgeColors(data, width, activeRect)
      const shouldRemove = config.removeBg === 'edge' || config.removeBg === 'smart'
        || (config.removeBg === 'auto' && (input.autoRect ? Boolean(background) : colors.length > 0))
      if (shouldRemove) {
        removeRectEdgeBackground(data, width, height, activeRect, config.tolerance, protectMask, input.autoRect && background ? [background] : null)
      }
      let components = config.splitIslands
        ? splitRectComponents(data, width, height, activeRect, config.connectivity)
        : wholeRectComponent(data, width, activeRect)
      if (config.minArea > 0) components = components.filter(component => component.area >= config.minArea)
      if (!components.length) throw new Error('没有找到可见像素，请降低最小部件面积或关闭背景移除')
      restoreRectBackground(data, before, config.bgOpacity)
      context.putImageData(imageData, 0, 0)
      const previewUrl = tintedCanvas(data, width, height, components, config.seed, config.opacity).toDataURL('image/png')
      const parts = components.map((component, index) => {
        const part = componentCanvas(data, width, component)
        return {
          id: `part-${index + 1}`,
          index,
          x: component.minX,
          y: component.minY,
          width: part.width,
          height: part.height,
          area: component.area,
          dataUrl: part.toDataURL('image/png')
        }
      })
      return {
        width,
        height,
        previewScale: 1,
        previewUrl,
        dataUrl: canvas.toDataURL('image/png'),
        parts,
        componentCount: parts.length,
        autoEdge: shouldRemove
      }
    }

    let transparent = 0
    for (let index = 3; index < data.length; index += 4) {
      if (data[index] < 250) transparent += 1
    }
    const smartEdge = config.removeBg === 'smart'
    const autoEdge = config.removeBg === 'edge' || (config.removeBg === 'auto' && transparent / (width * height) < .01)
    let background = null
    if (smartEdge) background = removeBackgroundWithOpacity(data, width, height, () => removeEdgeBackgroundSmart(data, width, height, config.tolerance, protectMask), config.bgOpacity)
    else if (autoEdge) background = removeBackgroundWithOpacity(data, width, height, () => removeEdgeBackground(data, width, height, config.tolerance, protectMask), config.bgOpacity)

    let components = config.splitIslands
      ? splitComponents(data, width, height, config.connectivity)
      : wholeComponent(data, width, height)
    if (config.minArea > 0) components = components.filter(component => component.area >= config.minArea)
    if (!components.length) throw new Error('没有找到可见像素，请降低最小部件面积或关闭背景移除')

    if (background) restoreRemovedBackground(data, background.original, background.removed, config.bgOpacity)
    context.putImageData(imageData, 0, 0)
    const previewUrl = tintedCanvas(data, width, height, components, config.seed, config.opacity).toDataURL('image/png')
    const parts = components.map((component, index) => {
      const part = componentCanvas(data, width, component)
      return {
        id: `part-${index + 1}`,
        index,
        x: component.minX,
        y: component.minY,
        width: part.width,
        height: part.height,
        area: component.area,
        dataUrl: part.toDataURL('image/png')
      }
    })
    return {
      width,
      height,
      previewScale: 1,
      previewUrl,
      dataUrl: canvas.toDataURL('image/png'),
      parts,
      componentCount: parts.length,
      autoEdge: autoEdge || smartEdge
    }
  } finally {
    source.close?.()
  }
}

export const buildPixelResult = async (dataUrl, pixelInput = {}, splitInput = {}) => {
  const pixel = await convertPixels(dataUrl, pixelInput)
  const split = await splitPixels(pixel.dataUrl, splitInput)
  return { ...pixel, ...split, pixel, split }
}
