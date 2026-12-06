export const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

export const sourceSize = source => ({
  width: source.width || source.naturalWidth || 0,
  height: source.height || source.naturalHeight || 0
})

export const decodeImageBlob = async blob => {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(blob) } catch { /* fallback below */ }
  }
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.decoding = 'sync'
    await new Promise((resolve, reject) => {
      image.onload = resolve
      image.onerror = () => reject(new Error('图片无法读取'))
      image.src = url
    })
    if (image.decode) await image.decode().catch(() => {})
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}

export const decodeFile = async file => {
  const looksLikeImage = file.type?.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name || '')
  if (!looksLikeImage) throw new Error('请选择 PNG / WebP / JPG 图片')
  return decodeImageBlob(file)
}

export const decodeDataUrl = async dataUrl => {
  if (!dataUrl?.startsWith('data:')) {
    const response = await fetch(dataUrl)
    return decodeImageBlob(await response.blob())
  }
  const [meta, encoded] = dataUrl.split(',', 2)
  if (!encoded) throw new Error('图片数据为空')
  const mimeType = meta.slice(5).split(';', 1)[0] || 'application/octet-stream'
  const isBase64 = /;base64$/i.test(meta)
  const binary = isBase64
    ? Uint8Array.from(atob(encoded), char => char.charCodeAt(0))
    : Uint8Array.from(decodeURIComponent(encoded), char => char.charCodeAt(0))
  return decodeImageBlob(new Blob([binary], { type: mimeType }))
}

export const fileToDataUrl = file => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.onerror = () => reject(new Error('图片读取失败'))
  reader.readAsDataURL(file)
})

export const pixelateDataUrl = async (dataUrl, targetSize = 64) => {
  const source = await decodeDataUrl(dataUrl)
  const width = source.width || source.naturalWidth || 1
  const height = source.height || source.naturalHeight || 1
  const scale = Math.min(1, targetSize / Math.max(width, height))
  const smallWidth = Math.max(1, Math.round(width * scale))
  const smallHeight = Math.max(1, Math.round(height * scale))
  const small = document.createElement('canvas')
  small.width = smallWidth
  small.height = smallHeight
  const smallContext = small.getContext('2d')
  smallContext.imageSmoothingEnabled = true
  smallContext.imageSmoothingQuality = 'high'
  smallContext.drawImage(source, 0, 0, smallWidth, smallHeight)
  const output = document.createElement('canvas')
  output.width = width
  output.height = height
  const outputContext = output.getContext('2d')
  outputContext.imageSmoothingEnabled = false
  outputContext.drawImage(small, 0, 0, width, height)
  return output.toDataURL('image/png')
}
