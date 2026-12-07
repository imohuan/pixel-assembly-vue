import { clamp, decodeDataUrl } from './useImageUtils.js'

const MAX_ASPECT_RATIO = 1.5
const MIN_BLOCK_SIZE = 2
const MIN_PEAK_INTERVAL = 2

const number = (value, fallback = 0) => {
  const result = Number(value)
  return Number.isFinite(result) ? result : fallback
}

const rgbToGray = (data, width, height) => {
  const gray = new Float32Array(width * height)
  for (let pixel = 0; pixel < gray.length; pixel += 1) {
    const offset = pixel * 4
    if (data[offset + 3] < 8) continue
    gray[pixel] = data[offset] * .299 + data[offset + 1] * .587 + data[offset + 2] * .114
  }
  return gray
}

const reflect = (value, length) => {
  if (length === 1) return 0
  let result = value
  while (result < 0 || result >= length) {
    if (result < 0) result = -result - 1
    else result = length - 1 - (result - length) - 1
  }
  return result
}

const convolveReflect = (image, width, height, kernel) => {
  const size = kernel.length
  const half = size >> 1
  const output = new Float32Array(width * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0
      for (let kernelY = 0; kernelY < size; kernelY += 1) {
        const sourceY = reflect(y + kernelY - half, height)
        for (let kernelX = 0; kernelX < size; kernelX += 1) {
          const weight = kernel[kernelY][kernelX]
          if (!weight) continue
          sum += weight * image[sourceY * width + reflect(x + kernelX - half, width)]
        }
      }
      output[y * width + x] = sum
    }
  }
  return output
}

const sobel = (gray, width, height) => {
  const kernelX = [
    [-1, 0, 1],
    [-2, 0, 2],
    [-1, 0, 1]
  ]
  const kernelY = [
    [-1, -2, -1],
    [0, 0, 0],
    [1, 2, 1]
  ]
  return [
    convolveReflect(gray, width, height, kernelX),
    convolveReflect(gray, width, height, kernelY)
  ]
}

const peakPositions = (profile, threshold) => {
  const peaks = []
  for (let index = 1; index < profile.length - 1; index += 1) {
    if (profile[index] <= profile[index - 1] || profile[index] <= profile[index + 1] || profile[index] < threshold) continue
    const previous = peaks[peaks.length - 1]
    if (previous !== undefined && index - previous < MIN_PEAK_INTERVAL) {
      if (profile[index] > profile[previous]) peaks[peaks.length - 1] = index
      continue
    }
    peaks.push(index)
  }
  return peaks
}

const intervals = positions => positions.slice(1).map((value, index) => value - positions[index])

const median = values => {
  if (!values.length) return 0
  const sorted = [...values].sort((left, right) => left - right)
  const center = sorted.length >> 1
  return sorted.length % 2 ? sorted[center] : (sorted[center - 1] + sorted[center]) / 2
}

const axisProfiles = (data, width, height) => {
  const gray = rgbToGray(data, width, height)
  const [gradientX, gradientY] = sobel(gray, width, height)
  const columnProfile = new Float32Array(width)
  const rowProfile = new Float32Array(height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = y * width + x
      columnProfile[x] += Math.abs(gradientX[offset])
      rowProfile[y] += Math.abs(gradientY[offset])
    }
  }
  return { columnProfile, rowProfile }
}

const detectGridScale = (data, width, height) => {
  const { columnProfile, rowProfile } = axisProfiles(data, width, height)
  const columnPeaks = peakPositions(columnProfile, Math.max(...columnProfile) * .2)
  const rowPeaks = peakPositions(rowProfile, Math.max(...rowProfile) * .2)
  const columnIntervals = intervals(columnPeaks)
  const rowIntervals = intervals(rowPeaks)
  if (columnIntervals.length < 4 || rowIntervals.length < 4) return null
  const blockWidth = median(columnIntervals)
  const blockHeight = median(rowIntervals)
  if (blockWidth < MIN_BLOCK_SIZE || blockHeight < MIN_BLOCK_SIZE) return null
  if (blockWidth / blockHeight > MAX_ASPECT_RATIO || blockHeight / blockWidth > MAX_ASPECT_RATIO) return null
  const adaptive = detectAdaptiveGrid(data, width, height, Math.max(blockWidth, blockHeight))
  if (adaptive) return adaptive
  return {
    gridWidth: Math.max(1, Math.round(width / blockWidth)),
    gridHeight: Math.max(1, Math.round(height / blockHeight))
  }
}

const detectModeGrid = (data, width, height) => {
  const candidates = []
  for (let block = MIN_BLOCK_SIZE; block <= 64; block += 1) {
    if (width % block || height % block) continue
    let modeSum = 0
    let blocks = 0
    for (let y = 0; y < height; y += block) {
      for (let x = 0; x < width; x += block) {
        const colors = new Map()
        for (let offsetY = 0; offsetY < block; offsetY += 1) {
          const row = (y + offsetY) * width
          for (let offsetX = 0; offsetX < block; offsetX += 1) {
            const offset = (row + x + offsetX) * 4
            const key = data[offset] << 16 | data[offset + 1] << 8 | data[offset + 2]
            colors.set(key, (colors.get(key) || 0) + 1)
          }
        }
        modeSum += Math.max(...colors.values()) / (block * block)
        blocks += 1
      }
    }
    if (blocks) candidates.push({ block, score: modeSum / blocks })
  }
  if (!candidates.length) return null
  const best = candidates.reduce((left, right) => (right.score > left.score ? right : left))
  if (best.block < MIN_BLOCK_SIZE || best.score < .16) return null
  return {
    gridWidth: Math.max(1, Math.floor(width / best.block)),
    gridHeight: Math.max(1, Math.floor(height / best.block))
  }
}

const detectAdaptiveGrid = (data, width, height, expectedBlock) => {
  const blocks = []
  const minimum = Math.max(2, Math.floor(expectedBlock / 2))
  const maximum = Math.max(2, Math.ceil(expectedBlock * 2))
  for (let block = minimum; block <= maximum; block += 1) {
    if (width % block || height % block) continue
    let changes = 0
    let samples = 0
    for (let y = 0; y < height; y += block) {
      for (let x = 0; x < width; x += block) {
        const offset = (y * width + x) * 4
        if (data[offset + 3] < 8) continue
        const right = x + block < width ? offset + block * 4 : offset
        const bottom = y + block < height ? offset + block * width * 4 : offset
        changes += data[offset] !== data[right] || data[offset + 1] !== data[right + 1] || data[offset + 2] !== data[right + 2] ? 1 : 0
        changes += data[offset] !== data[bottom] || data[offset + 1] !== data[bottom + 1] || data[offset + 2] !== data[bottom + 2] ? 1 : 0
        samples += 2
      }
    }
    if (samples && changes / samples > .04) blocks.push(block)
  }
  if (!blocks.length) return null
  const best = blocks[blocks.length - 1]
  return { gridWidth: Math.max(1, Math.floor(width / best)), gridHeight: Math.max(1, Math.floor(height / best)) }
}

const findBestGrid = (origin, range, profile, threshold) => {
  const center = Math.round(origin)
  const low = Math.round(origin - Math.max(0, range))
  const high = Math.round(origin + Math.max(0, range))
  let best = null
  for (let candidate = low; candidate <= high; candidate += 1) {
    if (candidate <= 0 || candidate >= profile.length - 1) continue
    if (profile[candidate] <= profile[candidate - 1] || profile[candidate] <= profile[candidate + 1] || profile[candidate] < threshold) continue
    if (best === null || profile[candidate] > profile[best]) best = candidate
  }
  return best === null ? center : best
}

const refinedCoords = (profile, length, gridSize, intensity) => {
  const cellSize = length / gridSize
  const searchRange = Math.max(0, cellSize * intensity)
  const threshold = Math.max(...profile) * .02
  const forward = []
  let cursor = findBestGrid(length / 2, cellSize, profile, threshold)
  for (let guard = 0; guard < gridSize + 8 && cursor < length + cellSize / 2; guard += 1) {
    forward.push(cursor)
    cursor = findBestGrid(cursor + cellSize, searchRange, profile, threshold)
  }
  const backward = []
  cursor = findBestGrid(length / 2, cellSize, profile, threshold) - cellSize
  for (let guard = 0; guard < gridSize + 8 && cursor > -cellSize / 2; guard += 1) {
    backward.push(cursor)
    cursor = findBestGrid(cursor - cellSize, searchRange, profile, threshold)
  }
  return [...new Set([...forward, ...backward])]
    .filter(value => value > -cellSize / 2 && value < length + cellSize / 2)
    .sort((left, right) => left - right)
}

const alignCoords = (coords, length, gridSize) => {
  const cellSize = length / gridSize
  return Array.from({ length: gridSize + 1 }, (_, index) => {
    const target = index * cellSize
    let best = coords[0] ?? target
    for (const value of coords) {
      if (Math.abs(value - target) < Math.abs(best - target)) best = value
    }
    return clamp(Math.round(best), 0, length)
  })
}

const sampleCenter = (data, width, height, coordsX, coordsY) => {
  const outputWidth = coordsX.length - 1
  const outputHeight = coordsY.length - 1
  const output = new Uint8ClampedArray(outputWidth * outputHeight * 4)
  for (let y = 0; y < outputHeight; y += 1) {
    const sourceY = Math.min(height - 1, Math.max(0, Math.floor((coordsY[y] + coordsY[y + 1]) / 2)))
    for (let x = 0; x < outputWidth; x += 1) {
      const sourceX = Math.min(width - 1, Math.max(0, Math.floor((coordsX[x] + coordsX[x + 1]) / 2)))
      const sourceOffset = (sourceY * width + sourceX) * 4
      const outputOffset = (y * outputWidth + x) * 4
      for (let channel = 0; channel < 4; channel += 1) output[outputOffset + channel] = data[sourceOffset + channel]
    }
  }
  return { width: outputWidth, height: outputHeight, data: output }
}

const averageSample = (data, samples, centers) => {
  const result = [0, 0, 0, 0]
  for (const offset of samples) {
    for (let channel = 0; channel < 4; channel += 1) result[channel] += data[offset + channel]
  }
  return result.map(value => value / samples.length)
}

const sampleCell = (data, width, height, left, top, right, bottom, method) => {
  const samples = []
  const startX = Math.max(0, Math.ceil(left))
  const startY = Math.max(0, Math.ceil(top))
  const endX = Math.min(width, Math.ceil(right))
  const endY = Math.min(height, Math.ceil(bottom))
  const total = Math.max(1, (endX - startX) * (endY - startY))
  const stride = Math.max(1, Math.floor(total / 128))
  for (let y = startY; y < endY; y += 1) {
    for (let x = startX; x < endX; x += 1) {
      const offset = (y * width + x) * 4
      if ((x + y * width) % stride === 0) samples.push(offset)
    }
  }
  if (!samples.length) return null
  if (method === 'median') {
    return [0, 1, 2, 3].map(channel => median(samples.map(offset => data[offset + channel])))
  }
  if (method === 'majority') {
    const first = samples[0]
    let second = first
    let secondDistance = -1
    for (const offset of samples) {
      const distance = [0, 1, 2, 3].reduce((sum, channel) => sum + (data[offset + channel] - data[first + channel]) ** 2, 0)
      if (distance > secondDistance) {
        secondDistance = distance
        second = offset
      }
    }
    let center0 = [0, 1, 2, 3].map(channel => data[first + channel])
    let center1 = [0, 1, 2, 3].map(channel => data[second + channel])
    let counts = [samples.length, 0]
    for (let iteration = 0; iteration < 6; iteration += 1) {
      const group0 = []
      const group1 = []
      for (const offset of samples) {
        const distance0 = [0, 1, 2, 3].reduce((sum, channel) => sum + (data[offset + channel] - center0[channel]) ** 2, 0)
        const distance1 = [0, 1, 2, 3].reduce((sum, channel) => sum + (data[offset + channel] - center1[channel]) ** 2, 0)
        if (distance1 < distance0) group1.push(offset)
        else group0.push(offset)
      }
      if (group0.length) center0 = averageSample(data, group0)
      if (group1.length) center1 = averageSample(data, group1)
      counts = [group0.length, group1.length]
    }
    return counts[1] >= counts[0] ? center1 : center0
  }
  const offset = samples[Math.floor(samples.length / 2)]
  return [0, 1, 2, 3].map(channel => data[offset + channel])
}

const sampleGrid = (data, width, height, coordsX, coordsY, method) => {
  const outputWidth = coordsX.length - 1
  const outputHeight = coordsY.length - 1
  const output = new Uint8ClampedArray(outputWidth * outputHeight * 4)
  for (let y = 0; y < outputHeight; y += 1) {
    for (let x = 0; x < outputWidth; x += 1) {
      const sampled = sampleCell(data, width, height, coordsX[x], coordsY[y], coordsX[x + 1], coordsY[y + 1], method)
      if (!sampled) continue
      const offset = (y * outputWidth + x) * 4
      for (let channel = 0; channel < 4; channel += 1) output[offset + channel] = sampled[channel]
    }
  }
  return { width: outputWidth, height: outputHeight, data: output }
}

const cropImage = (image, width, height) => {
  const output = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    const sourceOffset = y * image.width * 4
    const outputOffset = y * width * 4
    output.set(image.data.subarray(sourceOffset, sourceOffset + width * 4), outputOffset)
  }
  return { width, height, data: output }
}

const insertRow = image => {
  const output = new Uint8ClampedArray(image.width * (image.height + 1) * 4)
  output.set(image.data.subarray(0, image.width * 4))
  output.set(image.data, image.width * 4)
  return { width: image.width, height: image.height + 1, data: output }
}

const insertColumn = image => {
  const width = image.width + 1
  const output = new Uint8ClampedArray(width * image.height * 4)
  for (let y = 0; y < image.height; y += 1) {
    const sourceOffset = y * image.width * 4
    const outputOffset = y * width * 4
    output[outputOffset] = image.data[sourceOffset]
    output[outputOffset + 1] = image.data[sourceOffset + 1]
    output[outputOffset + 2] = image.data[sourceOffset + 2]
    output[outputOffset + 3] = image.data[sourceOffset + 3]
    output.set(image.data.subarray(sourceOffset, sourceOffset + image.width * 4), outputOffset)
  }
  return { width, height: image.height, data: output }
}

const fixSquare = image => {
  if (Math.abs(image.width - image.height) !== 1) return image
  if (image.width > image.height) {
    return image.width % 2 ? cropImage(image, image.width - 1, image.height) : insertRow(image)
  }
  return image.height % 2 ? cropImage(image, image.width, image.height - 1) : insertColumn(image)
}

export const perfectPixelFromImageData = (imageData, options = {}) => {
  const sampleMethod = ['center', 'median', 'majority'].includes(options.sampleMethod) ? options.sampleMethod : 'center'
  const manualWidth = Math.max(0, Math.round(number(options.gridWidth, 0)))
  const manualHeight = Math.max(0, Math.round(number(options.gridHeight, 0)))
  const refineIntensity = clamp(number(options.refineIntensity, .25), 0, .5)
  const grid = manualWidth > 0 && manualHeight > 0
    ? { gridWidth: manualWidth, gridHeight: manualHeight }
    : detectGridScale(imageData.data, imageData.width, imageData.height)
      || detectModeGrid(imageData.data, imageData.width, imageData.height)
  if (!grid) throw new Error('Perfect Pixel 未识别到有效网格，请检查图片或手动设置网格数')
  if (grid.gridWidth < 1 || grid.gridHeight < 1 || grid.gridWidth > imageData.width || grid.gridHeight > imageData.height) {
    throw new Error('Perfect Pixel 网格尺寸无效')
  }
  const { columnProfile, rowProfile } = axisProfiles(imageData.data, imageData.width, imageData.height)
  const coordsX = refinedCoords(columnProfile, imageData.width, grid.gridWidth, refineIntensity)
  const coordsY = refinedCoords(rowProfile, imageData.height, grid.gridHeight, refineIntensity)
  if (!coordsX.length || !coordsY.length) throw new Error('Perfect Pixel 网格线精修失败')
  const alignedX = alignCoords(coordsX, imageData.width, grid.gridWidth)
  const alignedY = alignCoords(coordsY, imageData.height, grid.gridHeight)
  let image = sampleMethod === 'center'
    ? sampleCenter(imageData.data, imageData.width, imageData.height, alignedX, alignedY)
    : sampleGrid(imageData.data, imageData.width, imageData.height, alignedX, alignedY, sampleMethod)
  if (options.fixSquare !== false) image = fixSquare(image)
  return new ImageData(image.data, image.width, image.height)
}

export const perfectPixelFromDataUrl = async (dataUrl, options = {}) => {
  const source = await decodeDataUrl(dataUrl)
  const width = source.width || source.naturalWidth
  const height = source.height || source.naturalHeight
  if (!width || !height) throw new Error('图片尺寸为空')
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.drawImage(source, 0, 0, width, height)
  return perfectPixelFromImageData(context.getImageData(0, 0, width, height), options)
}
