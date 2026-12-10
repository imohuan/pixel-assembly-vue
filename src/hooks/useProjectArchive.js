import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import { createCanvasId, createEmptyProject } from './useProjectStore.js'

const MANIFEST_NAME = 'project.json'
const ASSET_DIR = 'assets/'
const OBJECT_DIR = 'objects/'

const dataUrlToBytes = dataUrl => {
  const encoded = String(dataUrl || '').split(',', 2)[1] || ''
  const binary = atob(encoded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

const bytesToDataUrl = (bytes, mimeType = 'image/png') => {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunk))
  }
  return `data:${mimeType};base64,${btoa(binary)}`
}

export const exportProjectArchive = async project => {
  const files = {}
  const manifest = {
    format: 'pixel-assembly-project',
    version: 1,
    exportedAt: new Date().toISOString(),
    project: JSON.parse(JSON.stringify(project))
  }
  for (const canvas of manifest.project.canvases || []) {
    for (const object of canvas.objects || []) {
      if (object?.id == null) continue
      const key = `${OBJECT_DIR}${object.id}.png`
      const dataUrl = object.dataUrl || ''
      if (!dataUrl.startsWith('data:')) continue
      files[key] = dataUrlToBytes(dataUrl)
      object.dataUrl = ''
      object.archiveFile = key
    }
    for (const asset of canvas.assets || []) {
      if (!asset?.id) continue
      const key = `${ASSET_DIR}${asset.id}.png`
      if (files[key]) continue
      const dataUrl = asset.dataUrl || ''
      if (!dataUrl.startsWith('data:')) continue
      files[key] = dataUrlToBytes(dataUrl)
      asset.dataUrl = ''
      asset.archiveFile = key
    }
  }
  files[MANIFEST_NAME] = strToU8(JSON.stringify(manifest, null, 2))
  return zipSync(files, { level: 6 })
}

export const importProjectArchive = bytes => {
  let entries
  try {
    entries = unzipSync(bytes)
  } catch {
    throw new Error('不是有效的压缩包，请选择导出的 zip 文件')
  }
  const manifestBytes = entries[MANIFEST_NAME]
  if (!manifestBytes) throw new Error('压缩包里没有 project.json')
  const manifest = JSON.parse(strFromU8(manifestBytes))
  if (manifest?.format !== 'pixel-assembly-project' || !manifest.project) throw new Error('不是有效的项目文件')
  const project = manifest.project
  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  project.id = `p${suffix}`
  project.name = `${project.name || '导入项目'}（导入）`
  const canvasIdMap = new Map()
  for (const canvas of project.canvases || []) {
    const nextId = createCanvasId()
    canvasIdMap.set(canvas.id, nextId)
    canvas.id = nextId
    for (const asset of canvas.assets || []) {
      const key = asset.archiveFile || `${ASSET_DIR}${asset.id}.png`
      const data = entries[key]
      asset.dataUrl = data ? bytesToDataUrl(data) : ''
      asset.imageStored = false
      delete asset.archiveFile
    }
    for (const object of canvas.objects || []) {
      const key = object.archiveFile || `${OBJECT_DIR}${object.id}.png`
      const data = entries[key]
      object.dataUrl = data ? bytesToDataUrl(data) : ''
      object.imageStored = false
      delete object.archiveFile
    }
  }
  if (canvasIdMap.has(project.activeCanvasId)) project.activeCanvasId = canvasIdMap.get(project.activeCanvasId)
  return project
}

export const createImportedProjectShell = name => createEmptyProject(name)
