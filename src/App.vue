<template>
  <div class="h-screen flex flex-col overflow-hidden bg-surface-container-low">
    <AppTopbar
      :editor="editor"
      :focus-mode="editor.focusMode"
      @toggle-focus="editor.setFocusMode(!editor.focusMode)"
      @import-project="jsonFile?.click()"
      @export-project="handleExportProject"
      @open-upload="pickImages"
      @load-test-upload="loadTestUpload"
    >
      <template #switcher>
        <CanvasSwitcher
          v-if="workspace.state.ready"
          :projects="workspace.state.projects"
          :active-project-id="workspace.state.activeProjectId"
          :active-canvas-id="workspace.activeCanvas()?.id || ''"
          @switch-canvas="workspace.switchCanvas"
          @switch-project="workspace.switchProject"
          @create-canvas="handleCreateCanvas"
          @rename-canvas="workspace.renameCanvas"
          @duplicate-canvas="workspace.duplicateCanvas"
          @delete-canvas="handleDeleteCanvas"
          @create-project="handleCreateProject"
          @rename-project="workspace.renameProject"
          @delete-project="handleDeleteProject"
        />
      </template>
    </AppTopbar>

    <div class="flex-1 flex overflow-hidden min-h-0" :class="{ 'upload-hidden': uploadOpen }">
      <AssetPanel
        v-show="!editor.focusMode && leftOpen"
        :assets="editor.assets"
        :upload-status="uploadStatus"
        :import-sources="importSources"
        @select-files="openUploadDialog"
        @load-samples="editor.loadSamples"
        @add-object="editor.addObject"
        @remove-asset="handleRemoveAsset"
        @rename-asset="editor.renameAsset"
        @reopen-asset="reopenAssetInStudio"
        @import-asset="handleImportAsset"
      />

      <StageWorkspace
        :editor="editor"
        :focus-mode="editor.focusMode"
        @exit-edit="editor.exitEdit"
        @focus-selected="editor.focusSelected"
        @toggle-edit="editor.toggleEditCurrent"
        @fit-all="editor.fitAllContent"
        @open-upload="pickImages"
        @load-samples="editor.loadSamples"
      />

      <LayerPanel
        v-show="!editor.focusMode"
        :objects="editor.objects"
        :selected-ids="editor.selectedIds"
        :selected="editor.selected"
        :editing="editor.editing"
        :brush="editor.brush"
        :hover-color="editor.hoverColor"
        :selection-count="editor.selectionCount"
        :palette="editor.palette"
        :canvas="editor.canvas"
        :grid="editor.grid"
        @select-object="editor.selectObject"
        @edit-object="editor.enterEdit"
        @toggle-edit="editor.toggleEditCurrent"
        @exit-edit="editor.exitEdit"
        @apply-brush-color="editor.applyBrushColor"
        @apply-brush-size="editor.applyBrushSize"
        @toggle-erase="editor.toggleBrushMode"
        @set-brush-mode="editor.setBrushMode"
        @apply-wand-tolerance="editor.applyWandTolerance"
        @fill-selection="editor.fillSelection"
        @delete-selection="editor.deleteSelectionPixels"
        @clear-selection="editor.clearSelection"
        @clear-layer="editor.clearLayerPixels"
        @refresh-palette="editor.refreshPalette"
        @set-brush-color="editor.setBrushColor"
        @remove-color="editor.removeColorFromLayer"
        @move-front="editor.reorder('front')"
        @move-back="editor.reorder('back')"
        @reorder-objects="editor.reorderObjects"
        @duplicate="editor.duplicate"
        @remove-selected="editor.removeSelected"
        @update-canvas="editor.updateCanvas"
        @update-grid="editor.updateGridSettings"
        @clear-canvas="editor.clearCanvas"
      />
    </div>

    <ConfirmDialog
      :message="confirmMessage"
      @confirm="resolveConfirm(true)"
      @cancel="resolveConfirm(false)"
    />
    <UploadStudio v-if="uploadOpen" :images="uploadImages" @close="closeUploadDialog" @assets="editor.addAssets" />
    <div v-if="toast.visible" class="kit-toast" :class="`kit-toast--${toast.type || 'info'}`">{{ toast.message }}</div>
    <input ref="jsonFile" type="file" accept="application/zip,.zip" hidden @change="handleImportProject">
    <input ref="imageFile" type="file" accept="image/png,image/webp,image/jpeg,image/gif" multiple hidden @change="handleImageFiles">
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { watch } from 'vue'
import AssetPanel from './components/AssetPanel.vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import AppTopbar from './components/AppTopbar.vue'
import CanvasSwitcher from './components/CanvasSwitcher.vue'
import StageWorkspace from './components/StageWorkspace.vue'
import LayerPanel from './components/LayerPanel.vue'
import UploadStudio from './components/UploadStudio.vue'
import { fingerprintClipboardFiles, useImageHistory } from './hooks/useImageHistory'
import { usePixelEditor } from './hooks/usePixelEditor'
import { useUploadPipeline } from './hooks/useUploadPipeline'
import { loadUploadTestImages } from './hooks/useUploadTestStore'
import { useWorkspace } from './hooks/useWorkspace'
import { confirmDelete, registerConfirmGate, clearConfirmGate } from './hooks/confirmDelete'

const editor = usePixelEditor()
const jsonFile = ref(null)
const imageFile = ref(null)
const uploadOpen = ref(false)
const uploadImages = ref([])
const uploadStatus = ref({ visible: false, text: '', busy: true })
const toast = ref({ visible: false, message: '', type: '' })
const leftOpen = ref(true)

const workspace = useWorkspace({ editor, toast: (message, type) => showToast(message, type) })
const importSources = computed(() => {
  const sources = []
  for (const project of workspace.state.projects) {
    for (const canvas of project.canvases) {
      if (canvas.id === workspace.activeCanvas()?.id) continue
      sources.push({
        key: `canvas:${canvas.id}`,
        label: `${project.name} · ${canvas.name}`,
        icon: 'grid_on',
        assets: canvas.assets || []
      })
    }
  }
  return sources
})
const handleImportAsset = asset => {
  const target = workspace.activeCanvas()
  if (!target) return
  workspace.importAssetToCanvas(asset, target.id).then(() => {
    workspace.scheduleSave()
    showToast(`已导入素材：${asset.name}`)
  })
}
const handleCreateCanvas = () => workspace.createCanvas().then(() => showToast('已新建画布'))
const handleCreateProject = () => workspace.createProject().then(() => showToast('已新建项目'))
const handleExportProject = async () => {
  const ok = await workspace.exportActiveProject()
  showToast(ok ? '项目已导出' : '没有可导出的项目', ok ? '' : 'error')
}
const handleImportProject = async event => {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  const project = await workspace.importProjectFile(file)
  if (project) showToast(`已导入项目：${project.name}`)
}
const confirmMessage = ref('')
let confirmResolver = null
const resolveConfirm = result => {
  if (confirmResolver) confirmResolver(result)
  confirmResolver = null
  confirmMessage.value = ''
}

const handleDeleteCanvas = async (canvasId, event) => {
  if (!await confirmDelete(event, '删除这个画布？画布上的内容将无法恢复。')) return
  workspace.deleteCanvas(canvasId)
}
const handleDeleteProject = async (projectId, event) => {
  if (!await confirmDelete(event, '删除整个项目？该项目下所有画布都会被删除。')) return
  workspace.deleteProject(projectId)
}
const handleRemoveAsset = async (assetId, event) => {
  const asset = editor.assets.find(item => item.id === assetId)
  if (!await confirmDelete(event, `删除素材「${asset?.name || '未命名'}」？`)) return
  editor.removeAsset(assetId)
  workspace.persistNow()
}

const { openUploadDialog, closeUploadDialog } = useUploadPipeline({
  editor,
  uploadStatus,
  toast,
  uploadOpen,
  uploadImages
})

const pickImages = () => imageFile.value?.click()
const reopenAssetInStudio = asset => {
  if (!asset?.dataUrl) return
  uploadImages.value = [{
    name: asset.name || 'image',
    dataUrl: asset.dataUrl,
    width: asset.width,
    height: asset.height,
    fromLibrary: true
  }]
  uploadStatus.value = { visible: false, text: '', busy: false }
  uploadOpen.value = true
}
const loadTestUpload = async () => {
  const images = await loadUploadTestImages()
  if (!images.length) {
    showToast('没有可用的测试图片', 'error')
    return
  }
  uploadImages.value = images
  uploadOpen.value = true
}
const handleImageFiles = event => {
  const files = event.target.files
  if (files?.length) openUploadDialog(files)
  event.target.value = ''
}

let toastTimer = 0
const showToast = (message, type = '') => {
  toast.value = { visible: true, message, type }
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.value.visible = false }, type === 'error' ? 3200 : 1900)
}
editor.setToastHandler(showToast)

const handleKeydown = event => {
  if (editor.isTyping()) return
  if (event.key === 'Escape') {
    if (uploadOpen.value) return
    else if (editor.floating) editor.confirmFloating()
    else if (editor.editing != null && editor.hasSelection) editor.clearSelection()
    else if (editor.editing != null) editor.exitEdit()
    else if (editor.focusMode) editor.setFocusMode(false)
    else editor.setSelection([])
    return
  }
  if (uploadOpen.value) return
  const mod = event.ctrlKey || event.metaKey
  const key = event.key.toLowerCase()
  if (mod && key === 'z') { event.preventDefault(); event.shiftKey ? editor.redo() : editor.undo() }
  else if (mod && key === 'y') { event.preventDefault(); editor.redo() }
  else if (mod && key === 'c') { event.preventDefault(); editor.copySelected() }
  else if (mod && key === 'i') { event.preventDefault(); if (editor.editing != null) editor.invertSelection() }
  else if (mod && key === 'd') { event.preventDefault(); if (editor.editing != null) editor.clearSelection() }
  else if (mod && key === 's') { event.preventDefault(); editor.saveProject() }
  else if (!mod && event.shiftKey && key === 'f') { event.preventDefault(); editor.fitAllContent() }
  else if (!mod && key === 'r') { event.preventDefault(); editor.fitAllContent() }
  else if (!mod && key === 'f') { event.preventDefault(); editor.focusSelected() }
  else if (!mod && key === 'q') { event.preventDefault(); editor.toggleEditCurrent() }
  else if (!mod && key === 'e') { event.preventDefault(); editor.toggleBrushMode() }
  else if (!mod && key === 'w') { event.preventDefault(); if (editor.editing != null) editor.cycleSelectionMode() }
  else if (!mod && key === 'm') { event.preventDefault(); if (editor.editing != null) editor.setBrushMode('select-rect') }
  else if (!mod && key === 'd') { event.preventDefault(); editor.setBrushMode(editor.brush.mode === 'picker' ? 'paint' : 'picker') }
  else if (!mod && (key === '[' || key === ']')) {
    event.preventDefault()
    const step = key === ']' ? 1 : -1
    if (editor.brush.mode === 'wand') editor.applyWandTolerance(editor.brush.tolerance + step * 4)
    else editor.applyBrushSize(editor.brush.size + step)
  }
  else if (!mod && key === 'tab') { event.preventDefault(); if (!editor.focusMode) leftOpen.value = !leftOpen.value }
  else if (event.altKey && event.key === 'Backspace') { event.preventDefault(); if (editor.editing != null) editor.fillSelection(editor.brush.color) }
  else if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault()
    if (editor.floating) editor.cancelFloating()
    else if (editor.editing != null && editor.hasSelection) editor.deleteSelectionPixels()
    else editor.removeSelected()
  }
}

const imageHistory = useImageHistory()
let pasteProcessing = false

let saveWatchTimer = 0
const scheduleWorkspaceSave = () => {
  if (!workspace.state.ready) return
  clearTimeout(saveWatchTimer)
  saveWatchTimer = setTimeout(() => workspace.persistNow(), 400)
}

const collectClipboardImages = event => {
  const files = []
  const seen = new Set()
  const pushFile = file => {
    if (!file || !file.type?.startsWith('image/')) return
    const key = `${file.name}-${file.size}-${file.lastModified}`
    if (seen.has(key)) return
    seen.add(key)
    files.push(file)
  }
  for (const item of event.clipboardData?.items || []) {
    if (!item.type?.startsWith('image/')) continue
    pushFile(item.getAsFile())
  }
  for (const file of event.clipboardData?.files || []) pushFile(file)
  return files
}

const handlePaste = async event => {
  if (uploadOpen.value) return
  if (editor.isTyping()) return

  if (editor.pasteOrClipboardImage({ silent: true })) {
    event.preventDefault()
    return
  }

  const files = collectClipboardImages(event)
  if (!files.length) return

  event.preventDefault()
  if (pasteProcessing) return
  pasteProcessing = true
  try {
    const entries = await fingerprintClipboardFiles(files)
    const fresh = entries.filter(entry => !entry.fingerprints.length || !imageHistory.has(entry.fingerprints))
    if (!fresh.length) {
      showToast('这张图片已经处理过了')
      return
    }
    const keys = fresh.flatMap(entry => entry.fingerprints)
    imageHistory.reserve(keys)
    const opened = await openUploadDialog(fresh.map(entry => entry.file))
    if (opened) imageHistory.commit(keys)
    else imageHistory.release(keys)
  } finally {
    pasteProcessing = false
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('paste', handlePaste)
  window.addEventListener('dragover', event => { if (event.dataTransfer?.types?.includes('Files')) event.preventDefault() })
  window.addEventListener('drop', event => {
    if (!event.dataTransfer?.files?.length) return
    event.preventDefault()
    openUploadDialog(event.dataTransfer.files)
  })
  unbindHistory = workspace.bindHistory()
  registerConfirmGate(message => new Promise(resolve => {
    confirmMessage.value = message
    confirmResolver = resolve
  }))
  workspace.init().catch(error => showToast(error?.message || '项目加载失败', 'error'))
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('paste', handlePaste)
  unbindHistory?.()
  clearConfirmGate()
})

let unbindHistory = null

watch(
  () => [editor.objects.length, editor.assets.length, editor.objects.map(item => item.dataUrl?.length || 0).join(','), editor.assets.map(item => item.dataUrl?.length || 0).join(',')].join('|'),
  scheduleWorkspaceSave
)
</script>
