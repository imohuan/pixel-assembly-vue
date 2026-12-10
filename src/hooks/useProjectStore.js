const realStore = {
  save: async (id, dataUrl) => (await import('./useAssetStore.js')).saveAssetImage(id, dataUrl),
  remove: async id => (await import('./useAssetStore.js')).removeAssetImage(id),
  load: async id => (await import('./useAssetStore.js')).loadAssetImage(id),
  keys: async () => (await import('./useAssetStore.js')).listAssetImageKeys()
}

const STORAGE_KEY = 'pixel-assembly-vue-projects'
const LEGACY_KEY = 'pixel-assembly-vue-project'
const SCHEMA_VERSION = 4
const ASSET_PREFIX = 'asset:'
const OBJECT_PREFIX = 'object:'

export const createCanvasId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`

const defaultCanvasSettings = () => ({
  background: '#080b10',
  transparent: false,
  borderColor: '#c9f75a',
  borderWidth: 2
})

const defaultGridSettings = () => ({
  smallVisible: false,
  smallColor: '#5b6470',
  smallOpacity: .12,
  largeVisible: true,
  largeColor: '#5b6470',
  largeOpacity: .26,
  largeEvery: 8
})

export const createEmptyCanvas = (name = '画布 1') => ({
  id: createCanvasId(),
  name,
  camera: { x: 0, y: 0, scale: 3 },
  canvas: defaultCanvasSettings(),
  grid: defaultGridSettings(),
  gridStep: 1,
  majorEvery: 8,
  showGrid: true,
  snapMove: true,
  assets: [],
  objects: []
})

const readStorage = () => {
  try {
    return globalThis.localStorage || null
  } catch {
    return null
  }
}

const normalizeCanvas = (canvas, index) => {
  const base = createEmptyCanvas(canvas?.name || `画布 ${index + 1}`)
  return {
    ...base,
    ...canvas,
    id: canvas?.id || base.id,
    name: canvas?.name || base.name,
    camera: { ...base.camera, ...(canvas?.camera || {}) },
    canvas: { ...base.canvas, ...(canvas?.canvas || {}) },
    grid: { ...base.grid, ...(canvas?.grid || {}) },
    assets: Array.isArray(canvas?.assets) ? canvas.assets : [],
    objects: Array.isArray(canvas?.objects) ? canvas.objects : []
  }
}

export const normalizeCanvasForTest = normalizeCanvas

export const createEmptyProject = (name = '未命名项目') => {
  const canvas = createEmptyCanvas('画布 1')
  return {
    id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    name,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    canvases: [canvas],
    activeCanvasId: canvas.id
  }
}

const normalizeProject = (project, index) => {
  const canvases = (project?.canvases || []).map(normalizeCanvas)
  if (!canvases.length) canvases.push(createEmptyCanvas('画布 1'))
  const activeCanvasId = canvases.some(canvas => canvas.id === project?.activeCanvasId)
    ? project.activeCanvasId
    : canvases[0].id
  return {
    id: project?.id || `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    name: project?.name || `项目 ${index + 1}`,
    createdAt: project?.createdAt || new Date().toISOString(),
    updatedAt: project?.updatedAt || new Date().toISOString(),
    canvases,
    activeCanvasId
  }
}

const legacyToProjects = legacy => {
  const canvas = createEmptyCanvas('画布 1')
  canvas.camera = { ...canvas.camera, ...(legacy?.camera || {}) }
  canvas.canvas = { ...canvas.canvas, ...(legacy?.canvas || {}) }
  canvas.grid = { ...canvas.grid, ...(legacy?.grid || {}) }
  canvas.gridStep = legacy?.gridStep ?? canvas.gridStep
  canvas.majorEvery = legacy?.majorEvery ?? canvas.majorEvery
  canvas.showGrid = legacy?.showGrid !== false
  canvas.snapMove = legacy?.snapMove !== false
  canvas.objects = Array.isArray(legacy?.objects) ? legacy.objects : []
  canvas.assets = Array.isArray(legacy?.assets) ? legacy.assets : []
  const project = {
    id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    name: '项目 1',
    createdAt: legacy?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    canvases: [canvas],
    activeCanvasId: canvas.id
  }
  return [project]
}

export const loadProjects = () => {
  const storage = readStorage()
  if (!storage) return { projects: [createEmptyProject('项目 1')], migrated: false }
  let raw = null
  try {
    raw = storage.getItem(STORAGE_KEY)
  } catch {
    raw = null
  }
  if (raw) {
    try {
      const parsed = JSON.parse(raw)
      const list = Array.isArray(parsed?.projects) ? parsed.projects : []
      if (list.length) return { projects: list.map(normalizeProject), migrated: false }
    } catch {}
  }
  let legacy = null
  try {
    const legacyRaw = storage.getItem(LEGACY_KEY)
    if (legacyRaw) legacy = JSON.parse(legacyRaw)
  } catch {
    legacy = null
  }
  if (legacy) return { projects: legacyToProjects(legacy), migrated: true }
  return { projects: [createEmptyProject('项目 1')], migrated: false }
}

export const imageKeyForAsset = assetId => `${ASSET_PREFIX}${assetId}`
export const imageKeyForObject = objectId => `${OBJECT_PREFIX}${objectId}`

export const collectImageKeys = projects => {
  const keys = new Set()
  for (const project of projects) {
    for (const canvas of project.canvases || []) {
      for (const asset of canvas.assets || []) {
        if (asset?.id != null) keys.add(imageKeyForAsset(asset.id))
      }
      for (const object of canvas.objects || []) {
        if (object?.id != null) keys.add(imageKeyForObject(object.id))
      }
    }
  }
  return keys
}

export const syncAssetImages = async (projects, previousKeys = null) => {
  const wanted = collectImageKeys(projects)
  const pending = []
  for (const project of projects) {
    for (const canvas of project.canvases || []) {
      for (const asset of canvas.assets || []) {
        if (!asset?.id || !asset.dataUrl?.startsWith('data:')) continue
        if (asset.imageStored === true) continue
        pending.push(store().save(imageKeyForAsset(asset.id), asset.dataUrl).then(() => { asset.imageStored = true }))
      }
      for (const object of canvas.objects || []) {
        if (object?.id == null || !object.dataUrl?.startsWith('data:')) continue
        if (object.imageStored === true) continue
        pending.push(store().save(imageKeyForObject(object.id), object.dataUrl).then(() => { object.imageStored = true }))
      }
    }
  }
  await Promise.all(pending)
  if (previousKeys) {
    const stale = [...previousKeys].filter(key => !wanted.has(key))
    await Promise.all(stale.map(key => store().remove(key).catch(() => {})))
  }
  return wanted
}

export const hydrateAssetImages = async projects => {
  const tasks = []
  for (const project of projects) {
    for (const canvas of project.canvases || []) {
      for (const asset of canvas.assets || []) {
        if (!asset?.id) continue
        if (asset.dataUrl?.startsWith('data:')) continue
        tasks.push(store().load(imageKeyForAsset(asset.id)).then(url => { if (url) asset.dataUrl = url }).catch(() => {}))
      }
      for (const object of canvas.objects || []) {
        if (object?.id == null) continue
        if (object.dataUrl?.startsWith('data:')) continue
        tasks.push(store().load(imageKeyForObject(object.id)).then(url => { if (url) object.dataUrl = url }).catch(() => {}))
      }
    }
  }
  await Promise.all(tasks)
  return projects
}

export const pruneOrphanImages = async projects => {
  const wanted = collectImageKeys(projects)
  const keys = await store().keys().catch(() => [])
  const stale = keys.filter(key => !wanted.has(key))
  await Promise.all(stale.map(key => store().remove(key).catch(() => {})))
  return stale
}

const stripImages = projects => projects.map(project => ({
  ...project,
  canvases: (project.canvases || []).map(canvas => ({
    ...canvas,
    assets: (canvas.assets || []).map(({ bitmap, bitmapPromise, ...asset }) => ({ ...asset, dataUrl: '' })),
    objects: (canvas.objects || []).map(({ bitmap, bitmapPromise, pixelCanvas, pixelCtx, contentBounds, hitCtx, ...object }) => ({ ...object, dataUrl: '' }))
  }))
}))

export const saveProjects = projects => {
  const storage = readStorage()
  if (!storage) return false
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: SCHEMA_VERSION, projects: stripImages(projects) }))
    return true
  } catch {
    return false
  }
}
const store = () => globalThis.__assetStoreMock || realStore

