const DATABASE_NAME = 'pixel-assembly-assets'
const STORE_NAME = 'images'
const DATABASE_VERSION = 1

const openDatabase = () => new Promise((resolve, reject) => {
  if (typeof indexedDB === 'undefined') {
    reject(new Error('当前环境不支持本地数据库'))
    return
  }
  const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
  request.onupgradeneeded = () => {
    const database = request.result
    if (!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME)
  }
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error || new Error('图片数据库打开失败'))
})

const runTransaction = async (mode, callback) => {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode)
    const store = transaction.objectStore(STORE_NAME)
    const request = callback(store)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('图片数据库操作失败'))
    transaction.oncomplete = () => database.close()
    transaction.onerror = () => reject(transaction.error || new Error('图片数据库操作失败'))
  })
}

const dataUrlToBlob = async dataUrl => {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null
  const response = await fetch(dataUrl)
  return response.blob()
}

const blobToDataUrl = blob => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result || ''))
  reader.onerror = () => reject(reader.error || new Error('图片读取失败'))
  reader.readAsDataURL(blob)
})

export const saveAssetImage = async (assetId, dataUrl) => {
  const blob = await dataUrlToBlob(dataUrl)
  if (!blob) return false
  await runTransaction('readwrite', store => store.put(blob, String(assetId)))
  return true
}

export const loadAssetImage = async assetId => {
  const blob = await runTransaction('readonly', store => store.get(String(assetId)))
  if (!blob) return ''
  return blobToDataUrl(blob)
}

export const removeAssetImage = async assetId => {
  await runTransaction('readwrite', store => store.delete(String(assetId)))
}

export const clearAssetImages = async () => {
  await runTransaction('readwrite', store => store.clear())
}

export const listAssetImageKeys = async () => {
  const keys = await runTransaction('readonly', store => store.getAllKeys())
  return (keys || []).map(key => String(key))
}
