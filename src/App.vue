<template>
  <div class="h-screen flex flex-col overflow-hidden bg-surface-container-low">
    <AppTopbar
      :editor="editor"
      :focus-mode="editor.focusMode"
      @toggle-focus="editor.setFocusMode(!editor.focusMode)"
      @import-project="jsonFile?.click()"
      @open-upload="pickImages"
      @load-test-upload="loadTestUpload"
    />

    <div class="flex-1 flex overflow-hidden min-h-0" :class="{ 'upload-hidden': uploadOpen }">
      <AssetPanel
        v-show="!editor.focusMode && leftOpen"
        :assets="editor.assets"
        :upload-status="uploadStatus"
        @select-files="openUploadDialog"
        @load-samples="editor.loadSamples"
        @add-object="editor.addObject"
        @remove-asset="editor.removeAsset"
        @rename-asset="editor.renameAsset"
        @reopen-asset="reopenAssetInStudio"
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

    <UploadStudio v-if="uploadOpen" :images="uploadImages" @close="closeUploadDialog" @assets="editor.addAssets" />
    <div v-if="toast.visible" class="kit-toast" :class="`kit-toast--${toast.type || 'info'}`">{{ toast.message }}</div>
    <input ref="jsonFile" type="file" accept="application/json,.json" hidden @change="editor.loadProjectFile">
    <input ref="imageFile" type="file" accept="image/png,image/webp,image/jpeg,image/gif" multiple hidden @change="handleImageFiles">
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import AssetPanel from './components/AssetPanel.vue'
import AppTopbar from './components/AppTopbar.vue'
import StageWorkspace from './components/StageWorkspace.vue'
import LayerPanel from './components/LayerPanel.vue'
import UploadStudio from './components/UploadStudio.vue'
import { fingerprintClipboardFiles, useImageHistory } from './hooks/useImageHistory'
import { usePixelEditor } from './hooks/usePixelEditor'
import { useUploadPipeline } from './hooks/useUploadPipeline'
import { loadUploadTestImages } from './hooks/useUploadTestStore'

const editor = usePixelEditor()
const jsonFile = ref(null)
const imageFile = ref(null)
const uploadOpen = ref(false)
const uploadImages = ref([])
const uploadStatus = ref({ visible: false, text: '', busy: true })
const toast = ref({ visible: false, message: '', type: '' })
const leftOpen = ref(true)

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
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('paste', handlePaste)
})
</script>
