const toInteger = value => {
  const number = Math.round(Number(value))
  return Number.isFinite(number) ? number : 0
}

export const readFrameInfo = source => {
  const fullWidth = toInteger(source?.fullWidth)
  const fullHeight = toInteger(source?.fullHeight)
  const bounds = source?.bounds
  if (!fullWidth || !fullHeight) return null
  if (!bounds) return null
  const x = toInteger(bounds.x)
  const y = toInteger(bounds.y)
  const width = toInteger(bounds.width)
  const height = toInteger(bounds.height)
  if (x < 0 || y < 0 || !width || !height) return null
  if (x + width > fullWidth || y + height > fullHeight) return null
  return { fullWidth, fullHeight, bounds: { x, y, width, height } }
}

export const padToFullFrame = (imageData, frame) => {
  const info = readFrameInfo(frame)
  if (!info || !imageData) return imageData
  const scaleX = imageData.width / info.bounds.width
  const scaleY = imageData.height / info.bounds.height
  if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY) || !scaleX || !scaleY) return imageData
  const outputWidth = Math.max(1, Math.round(info.fullWidth * scaleX))
  const outputHeight = Math.max(1, Math.round(info.fullHeight * scaleY))
  if (outputWidth === imageData.width && outputHeight === imageData.height) return imageData
  const left = Math.max(0, Math.min(outputWidth - 1, Math.round(info.bounds.x * scaleX)))
  const top = Math.max(0, Math.min(outputHeight - 1, Math.round(info.bounds.y * scaleY)))
  const output = new ImageData(outputWidth, outputHeight)
  const copyWidth = Math.min(imageData.width, outputWidth - left)
  const copyHeight = Math.min(imageData.height, outputHeight - top)
  for (let y = 0; y < copyHeight; y += 1) {
    const sourceStart = y * imageData.width * 4
    const targetStart = ((top + y) * outputWidth + left) * 4
    output.data.set(imageData.data.subarray(sourceStart, sourceStart + copyWidth * 4), targetStart)
  }
  return output
}

export const previewCanvasSize = (imageData, frame) => {
  const info = readFrameInfo(frame)
  if (!info || !imageData) return null
  const scaleX = info.fullWidth / imageData.width
  const scaleY = info.fullHeight / imageData.height
  if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY) || !scaleX || !scaleY) return null
  return {
    width: Math.max(1, Math.round(imageData.width * scaleX)),
    height: Math.max(1, Math.round(imageData.height * scaleY))
  }
}
