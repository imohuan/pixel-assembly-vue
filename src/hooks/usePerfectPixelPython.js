import { decodeDataUrl } from './useImageUtils.js'

const MAX_ASPECT_RATIO = 1.5
const MIN_GRID_SIZE = 4
const MAX_GRID_SIZE = 20

const rgbToGray = (data, width, height) => {
  const gray = new Float32Array(width * height)
  for (let pixel = 0; pixel < gray.length; pixel += 1) {
    const offset = pixel * 4
    gray[pixel] = data[offset] * .299 + data[offset + 1] * .587 + data[offset + 2] * .114
  }
  return gray
}

const reflectIndex = (value, length) => {
  if (length === 1) return 0
  let result = value
  while (result < 0 || result >= length) {
    if (result < 0) result = -result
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
        const sourceY = reflectIndex(y + kernelY - half, height)
        for (let kernelX = 0; kernelX < size; kernelX += 1) {
          const weight = kernel[kernelY][kernelX]
          if (!weight) continue
          sum += weight * image[sourceY * width + reflectIndex(x + kernelX - half, width)]
        }
      }
      output[y * width + x] = sum
    }
  }
  return output
}

const sobel = (gray, width, height) => {
  const kernelX = [[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]]
  const kernelY = [[-1, -2, -1], [0, 0, 0], [1, 2, 1]]
  return [
    convolveReflect(gray, width, height, kernelX),
    convolveReflect(gray, width, height, kernelY)
  ]
}

const axisProfiles = (data, width, height) => {
  const gray = rgbToGray(data, width, height)
  const [gradientX, gradientY] = sobel(gray, width, height)
  const column = new Float32Array(width)
  const row = new Float32Array(height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = y * width + x
      column[x] += Math.abs(gradientX[offset])
      row[y] += Math.abs(gradientY[offset])
    }
  }
  return { column, row }
}

const estimateGradient = (data, width, height) => {
  const { column, row } = axisProfiles(data, width, height)
  const collect = (profile, length) => {
    const peaks = []
    const threshold = Math.max(...profile) * .2
    for (let index = 1; index < length - 1; index += 1) {
      if (profile[index] <= profile[index - 1] || profile[index] <= profile[index + 1] || profile[index] < threshold) continue
      if (!peaks.length || index - peaks[peaks.length - 1] >= 4) peaks.push(index)
    }
    if (peaks.length < 4) return null
    const intervals = peaks.slice(1).map((value, index) => value - peaks[index])
    intervals.sort((left, right) => left - right)
    const medianInterval = intervals.length % 2
      ? intervals[(intervals.length - 1) / 2]
      : (intervals[intervals.length / 2 - 1] + intervals[intervals.length / 2]) / 2
    return Math.round(length / medianInterval)
  }
  const gridWidth = collect(column, width)
  const gridHeight = collect(row, height)
  if (!gridWidth || !gridHeight) return null
  return { gridWidth, gridHeight }
}

const estimateGradientScales = (data, width, height) => {
  const { column, row } = axisProfiles(data, width, height)
  const collectScale = (profile, length) => {
    const peaks = []
    const threshold = Math.max(...profile) * .2
    for (let index = 1; index < length - 1; index += 1) {
      if (profile[index] <= profile[index - 1] || profile[index] <= profile[index + 1] || profile[index] < threshold) continue
      if (!peaks.length || index - peaks[peaks.length - 1] >= 4) peaks.push(index)
    }
    if (peaks.length < 4) return null
    const intervals = peaks.slice(1).map((value, index) => value - peaks[index])
    intervals.sort((left, right) => left - right)
    const medianInterval = intervals.length % 2
      ? intervals[(intervals.length - 1) / 2]
      : (intervals[intervals.length / 2 - 1] + intervals[intervals.length / 2]) / 2
    return length / medianInterval
  }
  const scaleX = collectScale(column, width)
  const scaleY = collectScale(row, height)
  if (!scaleX || !scaleY) return null
  const pixelWidth = width / Math.round(scaleX)
  const pixelHeight = height / Math.round(scaleY)
  const ratio = pixelWidth / pixelHeight > pixelHeight / pixelWidth ? pixelWidth / pixelHeight : pixelHeight / pixelWidth
  const pixelSize = ratio > MAX_ASPECT_RATIO
    ? Math.min(pixelWidth, pixelHeight)
    : (pixelWidth + pixelHeight) / 2
  return {
    gridWidth: Math.round(width / pixelSize),
    gridHeight: Math.round(height / pixelSize)
  }
}

const roundHalfEven = value => {
  return Math.round(value)
}

const fft1d = input => {
  const size = input.length
  if (size <= 1) {
    const output = new Float64Array(2)
    output[0] = input[0] || 0
    return output
  }
  const output = new Float64Array(size * 2)
  for (let frequency = 0; frequency < size; frequency += 1) {
    let real = 0
    let imaginary = 0
    for (let sample = 0; sample < size; sample += 1) {
      const angle = -2 * Math.PI * frequency * sample / size
      const value = input[sample]
      real += value * Math.cos(angle)
      imaginary += value * Math.sin(angle)
    }
    output[frequency * 2] = real
    output[frequency * 2 + 1] = imaginary
  }
  return output
}

const fft1dRadix2 = input => {
  const size = input.length >> 1
  if (size <= 1 || (size & (size - 1))) return fft1d(input)
  const output = Float64Array.from(input)
  const indices = new Uint32Array(size)
  for (let index = 0; index < size; index += 1) {
    let reversed = 0
    for (let bit = 1; bit < size; bit <<= 1) {
      reversed <<= 1
      if (index & bit) reversed |= 1
    }
    indices[index] = reversed
  }
  for (let index = 0; index < size; index += 1) {
    const target = indices[index]
    if (target <= index) continue
    const sourceIndex = target * 2
    const targetIndex = index * 2
    const real = output[sourceIndex]
    const imaginary = output[sourceIndex + 1]
    output[sourceIndex] = output[targetIndex]
    output[sourceIndex + 1] = output[targetIndex + 1]
    output[targetIndex] = real
    output[targetIndex + 1] = imaginary
  }
  for (let length = 2; length <= size; length <<= 1) {
    const half = length >> 1
    const angle = -Math.PI / half
    const cosine = Math.cos(angle)
    const sine = Math.sin(angle)
    for (let start = 0; start < size; start += length) {
      let weightReal = 1
      let weightImaginary = 0
      for (let offset = 0; offset < half; offset += 1) {
        const leftIndex = (start + offset) * 2
        const rightIndex = (start + offset + half) * 2
        const rightReal = output[rightIndex] * weightReal - output[rightIndex + 1] * weightImaginary
        const rightImaginary = output[rightIndex] * weightImaginary + output[rightIndex + 1] * weightReal
        const leftReal = output[leftIndex]
        const leftImaginary = output[leftIndex + 1]
        output[leftIndex] = leftReal + rightReal
        output[leftIndex + 1] = leftImaginary + rightImaginary
        output[rightIndex] = leftReal - rightReal
        output[rightIndex + 1] = leftImaginary - rightImaginary
        const nextWeightReal = weightReal * cosine - weightImaginary * sine
        weightImaginary = weightReal * sine + weightImaginary * cosine
        weightReal = nextWeightReal
      }
    }
  }
  return output
}

const nextPowerOfTwo = value => {
  let result = 1
  while (result < value) result <<= 1
  return result
}

const fft1dBluestein = input => {
  const size = input.length >> 1
  const paddedSize = nextPowerOfTwo(size * 2 - 1)
  const chirp = new Float64Array(size * 2)
  for (let index = 0; index < size; index += 1) {
    const angle = -Math.PI * (index * index % (size * 2)) / size
    const cosine = Math.cos(angle)
    const sine = Math.sin(angle)
    chirp[index * 2] = input[index * 2] * cosine - input[index * 2 + 1] * sine
    chirp[index * 2 + 1] = input[index * 2] * sine + input[index * 2 + 1] * cosine
  }
  const kernel = new Float64Array(paddedSize * 2)
  for (let index = 0; index < size; index += 1) {
    const angle = Math.PI * (index * index % (size * 2)) / size
    kernel[index * 2] = Math.cos(angle)
    kernel[index * 2 + 1] = Math.sin(angle)
    if (index) {
      kernel[(paddedSize - index) * 2] = kernel[index * 2]
      kernel[(paddedSize - index) * 2 + 1] = kernel[index * 2 + 1]
    }
  }
  const chirpPadded = new Float64Array(paddedSize * 2)
  chirpPadded.set(chirp)
  const transformedSignal = fft1dRadix2(chirpPadded)
  const transformedKernel = fft1dRadix2(kernel)
  const product = new Float64Array(paddedSize * 2)
  for (let index = 0; index < paddedSize; index += 1) {
    const left = index * 2
    const right = left + 1
    product[left] = transformedSignal[left] * transformedKernel[left] - transformedSignal[right] * transformedKernel[right]
    product[right] = transformedSignal[left] * transformedKernel[right] + transformedSignal[right] * transformedKernel[left]
  }
  const conjugateProduct = new Float64Array(paddedSize * 2)
  for (let index = 0; index < paddedSize; index += 1) {
    conjugateProduct[index * 2] = product[index * 2]
    conjugateProduct[index * 2 + 1] = -product[index * 2 + 1]
  }
  const inverseTransform = fft1dRadix2(conjugateProduct)
  const convolution = new Float64Array(paddedSize * 2)
  for (let index = 0; index < paddedSize; index += 1) {
    const left = index * 2
    const right = left + 1
    convolution[left] = inverseTransform[left] / paddedSize
    convolution[right] = -inverseTransform[right] / paddedSize
  }
  const output = new Float64Array(size * 2)
  for (let index = 0; index < size; index += 1) {
    const angle = -Math.PI * (index * index % (size * 2)) / size
    const cosine = Math.cos(angle)
    const sine = Math.sin(angle)
    output[index * 2] = convolution[index * 2] * cosine - convolution[index * 2 + 1] * sine
    output[index * 2 + 1] = convolution[index * 2] * sine + convolution[index * 2 + 1] * cosine
  }
  return output
}

const fft1dAny = input => {
  const size = input.length >> 1
  if (size <= 1 || (size & (size - 1)) === 0) return fft1dRadix2(input)
  return fft1dBluestein(input)
}

const fft2 = (input, width, height) => {
  const rowTransformed = new Float64Array(width * height * 2)
  for (let y = 0; y < height; y += 1) {
    rowTransformed.set(fft1dAny(input.slice(y * width, y * width + width)), y * width * 2)
  }
  const columnInput = new Float64Array(width * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) columnInput[y * width + x] = rowTransformed[(y * width + x) * 2]
  }
  const output = new Float64Array(width * height)
  for (let x = 0; x < width; x += 1) {
    const transformed = fft1dAny(columnInput.slice(x * height, x * height + height))
    for (let y = 0; y < height; y += 1) {
      const real = transformed[y * 2]
      const imag = transformed[y * 2 + 1]
      output[y * width + x] = Math.log1p(Math.hypot(real, imag))
    }
  }
  return output
}

const smooth1d = (values, kernelSize = 17) => {
  const size = Math.max(3, kernelSize % 2 ? kernelSize : kernelSize + 1)
  const sigma = size / 6
  const kernel = []
  for (let index = 0; index < size; index += 1) {
    const offset = index - (size >> 1)
    kernel.push(Math.exp(-(offset * offset) / (2 * sigma * sigma)))
  }
  const total = kernel.reduce((left, right) => left + right, 0)
  return values.map((_, index) => {
    let sum = 0
    for (let kernelIndex = 0; kernelIndex < size; kernelIndex += 1) {
      const sourceIndex = index + kernelIndex - (size >> 1)
      if (sourceIndex < 0 || sourceIndex >= values.length) continue
      sum += values[sourceIndex] * kernel[kernelIndex]
    }
    return sum / (total + 1e-8)
  })
}

const detectFftPeak = (values, peakWidth = 6) => {
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const value of values) {
    if (value < min) min = value
    if (value > max) max = value
  }
  if (max - min < 1e-8) return null
  const normalized = values.map(value => (value - min) / (max - min))
  const smoothed = smooth1d(normalized)
  let smoothedMax = Number.NEGATIVE_INFINITY
  for (const value of smoothed) {
    if (value > smoothedMax) smoothedMax = value
  }
  const center = smoothed.length >> 1
  const candidates = []
  for (let index = 1; index < smoothed.length - 1; index += 1) {
    let isPeak = true
    for (let offset = 1; offset < peakWidth; offset += 1) {
      if (index - offset < 0 || index + offset >= smoothed.length) continue
      if (smoothed[index - offset + 1] < smoothed[index - offset] || smoothed[index + offset - 1] < smoothed[index + offset]) {
        isPeak = false
        break
      }
    }
    if (!isPeak || smoothed[index] < smoothedMax * .35) continue
    let climb = 0
    for (let scan = index; scan > 0; scan -= 1) {
      if (smoothed[scan] > smoothed[scan - 1]) climb = Math.abs(smoothed[index] - smoothed[scan - 1])
      else break
    }
    let fall = 0
    for (let scan = index; scan < smoothed.length - 1; scan += 1) {
      if (smoothed[scan] > smoothed[scan + 1]) fall = Math.abs(smoothed[index] - smoothed[scan + 1])
      else break
    }
    candidates.push({ index, score: Math.max(climb, fall) })
  }
  const left = candidates.filter(candidate => candidate.index < center - 6 && candidate.index > center * .25)
    .sort((first, second) => second.score - first.score)
  const right = candidates.filter(candidate => candidate.index > center + 6 && candidate.index < center * 1.75)
    .sort((first, second) => second.score - first.score)
  if (!left.length || !right.length) return null
  return Math.abs(right[0].index - left[0].index) / 2
}

const estimateFft = (data, width, height) => {
  const gray = rgbToGray(data, width, height)
  const magnitude = computeFftMagnitude(gray, width, height)
  const rowSum = new Array(height).fill(0)
  const columnSum = new Array(width).fill(0)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = magnitude[y * width + x]
      rowSum[y] += value
      columnSum[x] += value
    }
  }
  const rowScale = detectFftPeak(rowSum)
  const columnScale = detectFftPeak(columnSum)
  if (!rowScale || !columnScale || columnScale <= 0) return null
  return {
    gridWidth: roundHalfEven(columnScale),
    gridHeight: roundHalfEven(rowScale)
  }
}

const computeFftMagnitude = (input, width, height) => {
  const rowTransformed = new Float64Array(width * height * 2)
  for (let y = 0; y < height; y += 1) {
    const row = new Float64Array(width * 2)
    for (let x = 0; x < width; x += 1) row[x * 2] = input[y * width + x]
    rowTransformed.set(fft1dAny(row), y * width * 2)
  }
  const columnInput = new Float64Array(width * height * 2)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      columnInput[(y * width + x) * 2] = rowTransformed[(y * width + x) * 2]
      columnInput[(y * width + x) * 2 + 1] = rowTransformed[(y * width + x) * 2 + 1]
    }
  }
  const rawMagnitude = new Float64Array(width * height)
  for (let x = 0; x < width; x += 1) {
    const column = new Float64Array(height * 2)
    for (let y = 0; y < height; y += 1) {
      column[y * 2] = columnInput[(y * width + x) * 2]
      column[y * 2 + 1] = columnInput[(y * width + x) * 2 + 1]
    }
    const transformed = fft1dAny(column)
    for (let y = 0; y < height; y += 1) rawMagnitude[y * width + x] = Math.hypot(transformed[y * 2], transformed[y * 2 + 1])
  }
  const magnitude = new Float64Array(width * height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const shiftedY = (y + (height >> 1)) % height
      const shiftedX = (x + (width >> 1)) % width
      magnitude[shiftedY * width + shiftedX] = 1 - Math.log1p(rawMagnitude[y * width + x])
    }
  }
  return normalizeArray(Array.from(magnitude))
}

const normalizeArray = values => {
  let minimum = Number.POSITIVE_INFINITY
  let maximum = Number.NEGATIVE_INFINITY
  for (const value of values) {
    if (value < minimum) minimum = value
    if (value > maximum) maximum = value
  }
  if (maximum - minimum < 1e-8) return values.map(() => 0)
  return values.map(value => (value - minimum) / (maximum - minimum))
}

const detectModeGrid = (data, width, height) => {
  const candidates = []
  for (let block = 2; block <= 64; block += 1) {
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
  if (best.score < .16) return null
  return {
    gridWidth: Math.floor(width / best.block),
    gridHeight: Math.floor(height / best.block)
  }
}

const findBestGrid = (origin, rangeMinimum, rangeMaximum, profile) => {
  const center = Math.round(origin)
  let best = center
  let bestValue = -1
  for (let offset = -Math.round(rangeMinimum); offset <= Math.round(rangeMaximum); offset += 1) {
    const candidate = Math.round(origin + offset)
    if (candidate <= 0 || candidate >= profile.length - 1) continue
    if (profile[candidate] > profile[candidate - 1] && profile[candidate] > profile[candidate + 1] && profile[candidate] > bestValue) {
      bestValue = profile[candidate]
      best = candidate
    }
  }
  return best
}

const refineGrids = (data, width, height, gridWidth, gridHeight, refineIntensity) => {
  const { column, row } = axisProfiles(data, width, height)
  const cellWidth = width / gridWidth
  const cellHeight = height / gridHeight
  const searchWidth = cellWidth * refineIntensity
  const searchHeight = cellHeight * refineIntensity
  const xCoords = []
  const yCoords = []
  let x = findBestGrid(width / 2, cellWidth, cellWidth, column)
  const forwardX = []
  while (x < width + cellWidth / 2) {
    x = findBestGrid(x, searchWidth, searchWidth, column)
    forwardX.push(x)
    x += cellWidth
  }
  x = findBestGrid(width / 2, cellWidth, cellWidth, column) - cellWidth
  const backwardX = []
  while (x > -cellWidth / 2) {
    x = findBestGrid(x, searchWidth, searchWidth, column)
    backwardX.push(x)
    x -= cellWidth
  }
  xCoords.push(...backwardX, ...forwardX)
  let y = findBestGrid(height / 2, cellHeight, cellHeight, row)
  const forwardY = []
  while (y < height + cellHeight / 2) {
    y = findBestGrid(y, searchHeight, searchHeight, row)
    forwardY.push(y)
    y += cellHeight
  }
  y = findBestGrid(height / 2, cellHeight, cellHeight, row) - cellHeight
  const backwardY = []
  while (y > -cellHeight / 2) {
    y = findBestGrid(y, searchHeight, searchHeight, row)
    backwardY.push(y)
    y -= cellHeight
  }
  yCoords.push(...backwardY, ...forwardY)
  return {
    xCoords: xCoords.sort((left, right) => left - right),
    yCoords: yCoords.sort((left, right) => left - right)
  }
}

const sampleCenter = (data, width, height, xCoords, yCoords) => {
  const outputWidth = xCoords.length - 1
  const outputHeight = yCoords.length - 1
  const output = new Uint8ClampedArray(outputWidth * outputHeight * 4)
  for (let y = 0; y < outputHeight; y += 1) {
    const sourceY = Math.max(0, Math.min(height - 1, Math.floor((yCoords[y] + yCoords[y + 1]) / 2)))
    for (let x = 0; x < outputWidth; x += 1) {
      const sourceX = Math.max(0, Math.min(width - 1, Math.floor((xCoords[x] + xCoords[x + 1]) / 2)))
      const sourceOffset = (sourceY * width + sourceX) * 4
      const outputOffset = (y * outputWidth + x) * 4
      for (let channel = 0; channel < 4; channel += 1) output[outputOffset + channel] = data[sourceOffset + channel]
    }
  }
  return { width: outputWidth, height: outputHeight, data: output }
}

const medianValue = values => {
  const sorted = [...values].sort((left, right) => left - right)
  const center = sorted.length >> 1
  return sorted.length % 2 ? sorted[center] : (sorted[center - 1] + sorted[center]) / 2
}

const sampleMedian = (data, width, height, xCoords, yCoords) => {
  const outputWidth = xCoords.length - 1
  const outputHeight = yCoords.length - 1
  const output = new Float32Array(outputWidth * outputHeight * 4)
  for (let y = 0; y < outputHeight; y += 1) {
    const startY = Math.max(0, Math.floor(yCoords[y]))
    const endY = Math.min(height, Math.ceil(yCoords[y + 1]))
    for (let x = 0; x < outputWidth; x += 1) {
      const startX = Math.max(0, Math.floor(xCoords[x]))
      const endX = Math.min(width, Math.ceil(xCoords[x + 1]))
      const samples = []
      for (let sampleY = startY; sampleY < endY; sampleY += 1) {
        for (let sampleX = startX; sampleX < endX; sampleX += 1) {
          samples.push((sampleY * width + sampleX) * 4)
        }
      }
      const outputOffset = (y * outputWidth + x) * 4
      if (!samples.length) continue
      for (let channel = 0; channel < 4; channel += 1) {
        output[outputOffset + channel] = medianValue(samples.map(offset => data[offset + channel]))
      }
    }
  }
  return { width: outputWidth, height: outputHeight, data: output }
}

const sampleMajority = (data, width, height, xCoords, yCoords, maxSamples = 128, iterations = 6, seed = 42) => {
  const outputWidth = xCoords.length - 1
  const outputHeight = yCoords.length - 1
  const output = new Float32Array(outputWidth * outputHeight * 4)
  let state = seed
  const random = () => {
    state = (state * 6364136223846793005n + 1442695040888963407n) % 9223372036854771713n
    return Number(state / 9223372036854771713n)
  }
  for (let y = 0; y < outputHeight; y += 1) {
    const startY = Math.max(0, Math.floor(yCoords[y]))
    const endY = Math.min(height, Math.ceil(yCoords[y + 1]))
    for (let x = 0; x < outputWidth; x += 1) {
      const startX = Math.max(0, Math.floor(xCoords[x]))
      const endX = Math.min(width, Math.ceil(xCoords[x + 1]))
      let samples = []
      for (let sampleY = startY; sampleY < endY; sampleY += 1) {
        for (let sampleX = startX; sampleX < endX; sampleX += 1) {
          samples.push((sampleY * width + sampleX) * 4)
        }
      }
      if (!samples.length) continue
      if (samples.length > maxSamples) {
        const selected = []
        for (let index = 0; index < maxSamples; index += 1) {
          selected.push(samples[Math.floor(random() * samples.length)])
        }
        samples = selected
      }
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
      let count1 = 0
      for (let iteration = 0; iteration < iterations; iteration += 1) {
        const group0 = []
        const group1 = []
        for (const offset of samples) {
          const distance0 = [0, 1, 2, 3].reduce((sum, channel) => sum + (data[offset + channel] - center0[channel]) ** 2, 0)
          const distance1 = [0, 1, 2, 3].reduce((sum, channel) => sum + (data[offset + channel] - center1[channel]) ** 2, 0)
          if (distance1 < distance0) group1.push(offset)
          else group0.push(offset)
        }
        if (group0.length) center0 = group0.reduce((center, offset) => center.map((value, channel) => value + data[offset + channel] / group0.length), [0, 0, 0, 0])
        if (group1.length) center1 = group1.reduce((center, offset) => center.map((value, channel) => value + data[offset + channel] / group1.length), [0, 0, 0, 0])
        count1 = group1.length
      }
      const chosen = count1 >= samples.length - count1 ? center1 : center0
      const outputOffset = (y * outputWidth + x) * 4
      for (let channel = 0; channel < 4; channel += 1) output[outputOffset + channel] = chosen[channel]
    }
  }
  return {
    width: outputWidth,
    height: outputHeight,
    data: new Uint8ClampedArray(output)
  }
}

const fixSquare = image => {
  if (Math.abs(image.width - image.height) !== 1) return image
  if (image.width > image.height) {
    if (image.width % 2) {
      const output = new Uint8ClampedArray((image.width - 1) * image.height * 4)
      for (let y = 0; y < image.height; y += 1) {
        output.set(image.data.subarray(y * image.width * 4, (y * image.width + image.width - 1) * 4), y * (image.width - 1) * 4)
      }
      return { width: image.width - 1, height: image.height, data: output }
    }
    const output = new Uint8ClampedArray(image.width * (image.height + 1) * 4)
    output.set(image.data.subarray(0, image.width * 4), 0)
    output.set(image.data, image.width * 4)
    return { width: image.width, height: image.height + 1, data: output }
  }
  if (image.height % 2) {
    const output = new Uint8ClampedArray(image.width * (image.height - 1) * 4)
    output.set(image.data.subarray(0, output.length))
    return { width: image.width, height: image.height - 1, data: output }
  }
  const output = new Uint8ClampedArray((image.width + 1) * image.height * 4)
  for (let y = 0; y < image.height; y += 1) {
    const sourceOffset = y * image.width * 4
    const outputOffset = y * (image.width + 1) * 4
    output[outputOffset] = image.data[sourceOffset]
    output[outputOffset + 1] = image.data[sourceOffset + 1]
    output[outputOffset + 2] = image.data[sourceOffset + 2]
    output[outputOffset + 3] = image.data[sourceOffset + 3]
    output.set(image.data.subarray(sourceOffset, sourceOffset + image.width * 4), outputOffset)
  }
  return { width: image.width + 1, height: image.height, data: output }
}

export const processPerfectPixelPython = (imageData, options = {}) => {
  const width = imageData.width
  const height = imageData.height
  const data = imageData.data
  const gridWidth = Math.round(Number(options.gridWidth) || 0)
  const gridHeight = Math.round(Number(options.gridHeight) || 0)
  const sampleMethod = ['center', 'median', 'majority'].includes(options.sampleMethod) ? options.sampleMethod : 'center'
  const refineIntensity = Math.max(0, Math.min(.5, Number(options.refineIntensity ?? .25)))
  let detected = gridWidth > 0 && gridHeight > 0
    ? { gridWidth, gridHeight }
    : null
  if (detected === null) {
    const fftGrid = estimateFft(data, width, height)
    if (fftGrid) {
      const pixelWidth = width / fftGrid.gridWidth
      const pixelHeight = height / fftGrid.gridHeight
      const invalidSize = Math.min(pixelWidth, pixelHeight) < MIN_GRID_SIZE || Math.max(pixelWidth, pixelHeight) > MAX_GRID_SIZE
      const invalidRatio = pixelWidth / pixelHeight > MAX_ASPECT_RATIO || pixelHeight / pixelWidth > MAX_ASPECT_RATIO
      if (!invalidSize && !invalidRatio) detected = fftGrid
    }
    if (!detected) detected = estimateGradient(data, width, height)
    if (!detected) throw new Error('Perfect Pixel Python 未识别到有效网格')
  }
  if (!gridWidth || !gridHeight) {
    const pixelWidth = width / detected.gridWidth
    const pixelHeight = height / detected.gridHeight
    const pixelSize = pixelWidth / pixelHeight > MAX_ASPECT_RATIO || pixelHeight / pixelWidth > MAX_ASPECT_RATIO
      ? Math.min(pixelWidth, pixelHeight)
      : (pixelWidth + pixelHeight) / 2
    detected = {
      gridWidth: roundHalfEven(width / pixelSize),
      gridHeight: roundHalfEven(height / pixelSize)
    }
  }
  const { xCoords, yCoords } = refineGrids(data, width, height, detected.gridWidth, detected.gridHeight, refineIntensity)
  const image = sampleMethod === 'majority'
    ? sampleMajority(data, width, height, xCoords, yCoords)
    : sampleMethod === 'median'
      ? sampleMedian(data, width, height, xCoords, yCoords)
      : sampleCenter(data, width, height, xCoords, yCoords)
  const fixed = options.fixSquare === false ? image : fixSquare(image)
  const outputWidth = Math.round(Number(options.outputWidth) || 0)
  if (outputWidth > 0 && outputWidth !== fixed.width) {
    const outputHeight = Math.max(1, Math.round(outputWidth * fixed.height / fixed.width))
    const scaled = new Uint8ClampedArray(outputWidth * outputHeight * 4)
    for (let y = 0; y < outputHeight; y += 1) {
      const sourceY = Math.min(fixed.height - 1, Math.floor((y + .5) * fixed.height / outputHeight))
      for (let x = 0; x < outputWidth; x += 1) {
        const sourceX = Math.min(fixed.width - 1, Math.floor((x + .5) * fixed.width / outputWidth))
        const sourceOffset = (sourceY * fixed.width + sourceX) * 4
        const outputOffset = (y * outputWidth + x) * 4
        for (let channel = 0; channel < 4; channel += 1) scaled[outputOffset + channel] = fixed.data[sourceOffset + channel]
      }
    }
    return new ImageData(scaled, outputWidth, outputHeight)
  }
  return new ImageData(fixed.data, fixed.width, fixed.height)
}

export const perfectPixelPythonFromImageData = (imageData, options = {}) => {
  const width = imageData.width
  const height = imageData.height
  const useWorker = typeof Worker !== 'undefined' && width * height >= 262144
  if (!useWorker) return processPerfectPixelPython(imageData, options)
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./usePerfectPixelPythonWorker.js', import.meta.url), { type: 'module' })
    worker.onmessage = event => {
      const { width: outputWidth, height: outputHeight, data, error } = event.data
      worker.terminate()
      if (error) reject(new Error(error))
      else resolve(new ImageData(data, outputWidth, outputHeight))
    }
    worker.onerror = reason => {
      worker.terminate()
      reject(new Error(reason?.message || 'Perfect Pixel 计算失败'))
    }
    worker.postMessage({
      data: imageData.data,
      width,
      height,
      options
    }, [imageData.data.buffer])
  })
}

export const perfectPixelPythonFromDataUrl = async (dataUrl, options = {}) => {
  const source = await decodeDataUrl(dataUrl)
  const width = source.width || source.naturalWidth
  const height = source.height || source.naturalHeight
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.drawImage(source, 0, 0, width, height)
  return perfectPixelPythonFromImageData(context.getImageData(0, 0, width, height), options)
}
