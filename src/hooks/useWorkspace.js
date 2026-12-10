import { reactive, ref } from 'vue'
import { collectImageKeys, createCanvasId, createEmptyCanvas, createEmptyProject, hydrateAssetImages, loadProjects, pruneOrphanImages, saveProjects, syncAssetImages } from './useProjectStore'
import { readQueryCanvasId, writeQueryCanvasId } from './workspaceUrl.js'
import { exportProjectArchive, importProjectArchive } from './useProjectArchive.js'

export const useWorkspace = ({ editor, toast }) => {
  const state = reactive({
    projects: [],
    activeProjectId: '',
    ready: false,
    loading: false
  })
  const revision = ref(0)
  let previousImageKeys = new Set()
  let saveTimer = 0

  const activeProject = () => state.projects.find(project => project.id === state.activeProjectId) || null
  const activeCanvas = () => {
    const project = activeProject()
    if (!project) return null
    return project.canvases.find(canvas => canvas.id === project.activeCanvasId) || project.canvases[0] || null
  }
  const findCanvas = canvasId => {
    for (const project of state.projects) {
      const canvas = project.canvases.find(item => item.id === canvasId)
      if (canvas) return { project, canvas }
    }
    return null
  }

  const persistNow = async () => {
    if (!state.ready) return
    const canvas = activeCanvas()
    if (canvas) Object.assign(canvas, editor.canvasState())
    if (activeProject()) activeProject().updatedAt = new Date().toISOString()
    const saved = saveProjects(state.projects)
    if (!saved) toast?.('项目保存失败：本地存储空间不足', 'error')
    try {
      previousImageKeys = await syncAssetImages(state.projects, previousImageKeys)
    } catch {
      toast?.('图片保存到数据库失败', 'error')
    }
  }

  const scheduleSave = () => {
    if (!state.ready) return
    clearTimeout(saveTimer)
    saveTimer = setTimeout(persistNow, 300)
  }

  const applyCanvas = async (project, canvas, options = {}) => {
    state.loading = true
    try {
      state.activeProjectId = project.id
      project.activeCanvasId = canvas.id
      await editor.loadCanvasState(canvas)
      revision.value += 1
      if (!options.skipUrl) writeQueryCanvasId(canvas.id, options.replaceUrl === true)
    } finally {
      state.loading = false
    }
  }

  const init = async () => {
    const { projects } = loadProjects()
    state.projects = projects
    await hydrateAssetImages(state.projects)
    previousImageKeys = collectImageKeys(state.projects)
    const wanted = readQueryCanvasId()
    const hit = wanted ? findCanvas(wanted) : null
    if (hit) {
      await applyCanvas(hit.project, hit.canvas, { replaceUrl: true })
    } else {
      const project = state.projects[0]
      await applyCanvas(project, project.canvases[0], { replaceUrl: true })
    }
    state.ready = true
    await persistNow()
    await pruneOrphanImages(state.projects).catch(() => {})
  }

  const switchCanvas = async canvasId => {
    const hit = findCanvas(canvasId)
    if (!hit) {
      toast?.('这个画布已经不存在了', 'error')
      return false
    }
    await persistNow()
    await applyCanvas(hit.project, hit.canvas)
    scheduleSave()
    return true
  }

  const switchProject = async projectId => {
    const project = state.projects.find(item => item.id === projectId)
    if (!project) return false
    await persistNow()
    await applyCanvas(project, project.canvases.find(canvas => canvas.id === project.activeCanvasId) || project.canvases[0])
    scheduleSave()
    return true
  }

  const createCanvas = async name => {
    const project = activeProject()
    if (!project) return null
    await persistNow()
    const canvas = createEmptyCanvas(name || `画布 ${project.canvases.length + 1}`)
    project.canvases.push(canvas)
    await applyCanvas(project, canvas)
    scheduleSave()
    return canvas
  }

  const renameCanvas = (canvasId, name) => {
    const hit = findCanvas(canvasId)
    if (!hit || !name?.trim()) return false
    hit.canvas.name = name.trim()
    scheduleSave()
    return true
  }

  const duplicateCanvas = async canvasId => {
    const hit = findCanvas(canvasId)
    if (!hit) return null
    await persistNow()
    const copy = JSON.parse(JSON.stringify(hit.canvas))
    copy.id = createCanvasId()
    copy.name = `${hit.canvas.name} 副本`
    const index = hit.project.canvases.findIndex(canvas => canvas.id === canvasId)
    hit.project.canvases.splice(index + 1, 0, copy)
    await applyCanvas(hit.project, copy)
    scheduleSave()
    return copy
  }

  const deleteCanvas = async canvasId => {
    const hit = findCanvas(canvasId)
    if (!hit) return false
    if (hit.project.canvases.length <= 1) {
      toast?.('一个项目至少要保留一个画布', 'error')
      return false
    }
    await persistNow()
    const index = hit.project.canvases.findIndex(canvas => canvas.id === canvasId)
    hit.project.canvases.splice(index, 1)
    const isCurrent = hit.canvas.id === activeCanvas()?.id
    if (isCurrent) {
      const next = hit.project.canvases[Math.min(index, hit.project.canvases.length - 1)]
      await applyCanvas(hit.project, next)
    }
    scheduleSave()
    return true
  }

  const createProject = async name => {
    await persistNow()
    const project = createEmptyProject(name || `项目 ${state.projects.length + 1}`)
    state.projects.push(project)
    await applyCanvas(project, project.canvases[0])
    scheduleSave()
    return project
  }

  const renameProject = (projectId, name) => {
    const project = state.projects.find(item => item.id === projectId)
    if (!project || !name?.trim()) return false
    project.name = name.trim()
    scheduleSave()
    return true
  }

  const deleteProject = async projectId => {
    if (state.projects.length <= 1) {
      toast?.('至少要保留一个项目', 'error')
      return false
    }
    const index = state.projects.findIndex(project => project.id === projectId)
    if (index < 0) return false
    await persistNow()
    state.projects.splice(index, 1)
    if (state.activeProjectId === projectId) {
      const next = state.projects[Math.min(index, state.projects.length - 1)]
      await applyCanvas(next, next.canvases[0])
    }
    scheduleSave()
    return true
  }

  const importAssetToCanvas = async (asset, targetCanvasId) => {
    const hit = findCanvas(targetCanvasId)
    if (!hit || !asset) return null
    const current = activeCanvas()
    if (current && current.id === hit.canvas.id) {
      const added = editor.addAsset({ ...asset, id: undefined, imageStored: false })
      await persistNow()
      return added
    }
    await persistNow()
    const copy = { ...asset, id: `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, imageStored: false }
    hit.canvas.assets.push(copy)
    await persistNow()
    return copy
  }

  const exportActiveProject = async () => {
    await persistNow()
    await hydrateAssetImages(state.projects)
    const project = activeProject()
    if (!project) return false
    const bytes = await exportProjectArchive(project)
    const blob = new Blob([bytes], { type: 'application/zip' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    const name = (project.name || 'project').replace(/[\\/:*?"<>|]+/g, '-')
    anchor.href = url
    anchor.download = `${name}.zip`
    anchor.click()
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return true
  }

  const importProjectFile = async file => {
    if (!file) return null
    const buffer = await file.arrayBuffer()
    let project
    try {
      project = importProjectArchive(new Uint8Array(buffer))
    } catch (error) {
      toast?.(error?.message || '导入失败：不是有效的项目压缩包', 'error')
      return null
    }
    await persistNow()
    state.projects.push(project)
    await applyCanvas(project, project.canvases[0])
    await persistNow()
    return project
  }

  const handlePopState = async event => {
    const canvasId = event.state?.canvasId || readQueryCanvasId()
    if (!canvasId) return
    const hit = findCanvas(canvasId)
    if (!hit) return
    if (hit.canvas.id === activeCanvas()?.id && hit.project.id === state.activeProjectId) return
    await persistNow()
    await applyCanvas(hit.project, hit.canvas, { skipUrl: true })
  }

  const bindHistory = () => {
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }

  return {
    state,
    revision,
    activeProject,
    activeCanvas,
    findCanvas,
    init,
    persistNow,
    scheduleSave,
    switchCanvas,
    switchProject,
    createCanvas,
    renameCanvas,
    duplicateCanvas,
    deleteCanvas,
    createProject,
    renameProject,
    deleteProject,
    importAssetToCanvas,
    exportActiveProject,
    importProjectFile,
    bindHistory
  }
}
