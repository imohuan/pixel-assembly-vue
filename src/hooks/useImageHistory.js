const HISTORY_KEY = 'pixel-assembly:image-fingerprints'
const LEGACY_KEYS = ['pixel-assembly:pasted-image-keys', 'pixel-assembly:last-pasted-image']
const MAX_FINGERPRINTS = 240

const readStorage = name => {
  try {
    return globalThis[name]
  } catch {
    return null
  }
}

const readHistory = () => {
  const local = readStorage('localStorage')
  const session = readStorage('sessionStorage')
  const values = []
  try {
    const raw = local?.getItem(HISTORY_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) values.push(...parsed.filter(item => typeof item === 'string' && item))
    }
  } catch {}
  if (!values.length) {
    for (const key of LEGACY_KEYS) {
      for (const storage of [local, session]) {
        try {
          const raw = storage?.getItem(key)
          if (!raw) continue
          const parsed = JSON.parse(raw)
          if (Array.isArray(parsed)) values.push(...parsed.filter(item => typeof item === 'string' && item))
          else if (typeof parsed === 'string') values.push(parsed)
        } catch {}
      }
    }
  }
  return [...new Set(values)].slice(-MAX_FINGERPRINTS)
}

const toHex = buffer => [...new Uint8Array(buffer)]
  .map(byte => byte.toString(16).padStart(2, '0'))
  .join('')

const hashBytes = async buffer => {
  if (globalThis.crypto?.subtle) {
    try {
      return `sha-${toHex(await crypto.subtle.digest('SHA-256', buffer))}`
    } catch {}
  }
  let hash = 2166136261
  for (const byte of new Uint8Array(buffer)) {
    hash ^= byte
    hash = Math.imul(hash, 16777619)
  }
  return `bin-${hash >>> 0}-${buffer.byteLength}`
}

const hashPixelData = (data, width, height) => {
  const pixels = width * height
  const stride = Math.max(1, Math.floor(pixels / (1 << 20)))
  let h1 = 2166136261
  let h2 = 2166136261
  for (let pixel = 0; pixel < pixels; pixel += stride) {
    const at = pixel * 4
    for (let channel = 0; channel < 4; channel += 1) {
      const byte = data[at + channel]
      h1 ^= byte
      h1 = Math.imul(h1, 16777619)
      h2 ^= byte + channel
      h2 = Math.imul(h2, 16777619)
    }
  }
  return `px-${width}x${height}-${(h1 >>> 0).toString(16)}-${(h2 >>> 0).toString(16)}`
}

const hashPixels = async (buffer, type) => {
  const blob = new Blob([buffer], { type: type || 'image/png' })
  if (globalThis.createImageBitmap) {
    try {
      const bitmap = await createImageBitmap(blob)
      const width = bitmap.width
      const height = bitmap.height
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d', { willReadFrequently: true })
      context.imageSmoothingEnabled = false
      context.drawImage(bitmap, 0, 0)
      bitmap.close?.()
      return hashPixelData(context.getImageData(0, 0, width, height).data, width, height)
    } catch {}
  }
  let url = ''
  try {
    url = URL.createObjectURL(blob)
    const image = await new Promise((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = reject
      element.src = url
    })
    const width = image.naturalWidth
    const height = image.naturalHeight
    if (!width || !height) return ''
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.imageSmoothingEnabled = false
    context.drawImage(image, 0, 0)
    return hashPixelData(context.getImageData(0, 0, width, height).data, width, height)
  } catch {
    return ''
  } finally {
    if (url) URL.revokeObjectURL(url)
  }
}

const fingerprintBuffer = async (file, buffer) => {
  if (!buffer?.byteLength) return { file, fingerprints: [] }
  const fingerprints = [await hashBytes(buffer)]
  const pixelHash = await hashPixels(buffer, file.type)
  if (pixelHash) fingerprints.push(pixelHash)
  return { file, fingerprints: [...new Set(fingerprints)] }
}

export const fingerprintClipboardFiles = async files => {
  const buffers = files.map(file => file.arrayBuffer().catch(() => null))
  const entries = []
  for (let index = 0; index < files.length; index += 1) {
    entries.push(await fingerprintBuffer(files[index], await buffers[index]))
  }
  const seen = new Set()
  return entries.filter(entry => {
    const pixel = entry.fingerprints.find(key => key.startsWith('px-'))
    const identity = pixel || entry.fingerprints[0]
    if (!identity) return true
    if (seen.has(identity)) return false
    seen.add(identity)
    return true
  })
}

export const useImageHistory = () => {
  let fingerprints = readHistory()
  const pending = new Set()
  const readPersisted = () => {
    try {
      const raw = globalThis.localStorage?.getItem(HISTORY_KEY)
      if (!raw) return []
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed.filter(item => typeof item === 'string' && item) : []
    } catch {
      return []
    }
  }
  const persist = () => {
    try {
      globalThis.localStorage?.setItem(HISTORY_KEY, JSON.stringify(fingerprints.slice(-MAX_FINGERPRINTS)))
    } catch {}
  }
  if (fingerprints.length) persist()
  const has = keys => {
    const stored = readPersisted()
    return keys.some(key => pending.has(key) || fingerprints.includes(key) || stored.includes(key))
  }
  const reserve = keys => keys.forEach(key => pending.add(key))
  const commit = keys => {
    const stored = readPersisted()
    keys.forEach(key => {
      pending.delete(key)
      if (!fingerprints.includes(key)) fingerprints.push(key)
    })
    fingerprints = [...new Set([...fingerprints, ...stored])].slice(-MAX_FINGERPRINTS)
    persist()
  }
  const release = keys => keys.forEach(key => pending.delete(key))
  const clear = () => {
    fingerprints = []
    pending.clear()
    try {
      globalThis.localStorage?.removeItem(HISTORY_KEY)
      for (const key of LEGACY_KEYS) {
        globalThis.localStorage?.removeItem(key)
        globalThis.sessionStorage?.removeItem(key)
      }
    } catch {}
  }
  return { has, reserve, commit, release, clear }
}
