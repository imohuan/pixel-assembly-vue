const DATABASE_NAME = 'pixel-assembly-test-uploads'
const STORE_NAME = 'images'
const RECORD_KEY = 'latest'

const openDatabase = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DATABASE_NAME, 1)
  request.onupgradeneeded = () => {
    const database = request.result
    if (!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME)
  }
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error || new Error('测试图片数据库打开失败'))
})

const runTransaction = async (mode, callback) => {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode)
    const store = transaction.objectStore(STORE_NAME)
    const request = callback(store)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('测试图片数据库操作失败'))
    transaction.oncomplete = () => database.close()
  })
}

export const saveUploadTestImages = images => runTransaction('readwrite', store => store.put(images, RECORD_KEY))

export const loadUploadTestImages = async () => {
  const result = await runTransaction('readonly', store => store.get(RECORD_KEY))
  return Array.isArray(result) ? result : []
}
