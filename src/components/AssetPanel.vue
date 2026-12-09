<template>
  <aside class="side-panel asset-panel">
    <div class="panel-head">
      <div class="panel-title-wrap">
        <span class="panel-eyebrow">LIBRARY</span>
        <div class="panel-title-line">
          <h2>素材库</h2>
          <span class="panel-count">{{ assets.length }}</span>
        </div>
      </div>
      <kit-icon-button icon="add_photo_alternate" title="上传图片" @click="fileInput?.click()"></kit-icon-button>
    </div>

    <div class="panel-scroll">
      <label class="drop-zone" @click="fileInput?.click()" @dragover.prevent @drop.prevent="handleDrop">
        <span class="drop-icon"><span class="material-symbols-outlined">upload</span></span>
        <span class="drop-title">拖入图片或点击上传</span>
        <span class="drop-hint">PNG · WEBP · JPG</span>
        <input ref="fileInput" type="file" accept="image/png,image/webp,image/jpeg" multiple hidden @change="handleFiles">
      </label>
      <kit-alert v-if="uploadStatus.visible" :type="uploadStatus.busy ? 'info' : 'success'">{{ uploadStatus.text }}</kit-alert>

      <div class="section-label">
        <span>全部素材</span>
        <span class="section-hint">双击添加到画布</span>
      </div>

      <kit-empty v-if="!assets.length" icon="inventory_2" title="还没有素材" desc="上传图片或加载内置示例"></kit-empty>
      <div v-else class="asset-list">
        <div
          v-for="asset in assets"
          :key="asset.id"
          class="asset-row"
          :class="{ active: selectedId === asset.id }"
          draggable="true"
          tabindex="0"
          @click="selectedId = asset.id"
          @dblclick="$emit('add-object', asset)"
          @keydown.f2.prevent="startRename(asset)"
          @dragstart="event => startDrag(asset, event)"
        >
          <div class="asset-thumb-wrap">
            <img class="asset-thumb" :src="asset.dataUrl" :alt="asset.name" draggable="false">
          </div>
          <div class="asset-copy">
            <kit-input
              v-if="editingId === asset.id"
              :ref="element => setRenameInput(element)"
              v-model="renameValue"
              size="sm"
              @change="commitRename(asset)"
              @keydown.enter.stop.prevent="commitRename(asset)"
              @keydown.esc.stop.prevent="editingId = null"
            ></kit-input>
            <strong v-else class="asset-name">{{ asset.name }}</strong>
            <span class="asset-meta">{{ asset.width }} × {{ asset.height }}</span>
          </div>
          <div class="asset-actions">
            <kit-icon-button icon="add" size="sm" title="添加到画布" @click.stop="$emit('add-object', asset)"></kit-icon-button>
            <kit-icon-button icon="more_vert" size="sm" title="更多操作" @click.stop="openAssetMenu(asset, $event)"></kit-icon-button>
          </div>
        </div>
      </div>
    </div>

    <div class="panel-foot">
      <kit-button size="sm" variant="outlined" icon="person" title="加载内置示例角色" @click="$emit('load-samples')">加载示例</kit-button>
      <span class="foot-hint"><kbd>F2</kbd> 重命名</span>
    </div>

    <Teleport to="body">
      <div
        v-if="menuAsset"
        ref="menuRef"
        class="asset-action-menu"
        :style="{ left: `${menuPosition.x}px`, top: `${menuPosition.y}px` }"
        @pointerdown.stop
        @click.stop
      >
        <button type="button" @click="reopenAsset(menuAsset)">
          <span class="material-symbols-outlined">refresh</span>
          <span>重新处理</span>
        </button>
        <button type="button" @click="downloadAsset(menuAsset)">
          <span class="material-symbols-outlined">download</span>
          <span>下载</span>
        </button>
        <button type="button" @click="renameAsset(menuAsset)">
          <span class="material-symbols-outlined">edit</span>
          <span>重命名</span>
        </button>
        <span class="asset-menu-separator"></span>
        <button type="button" class="is-danger" @click="removeAsset(menuAsset)">
          <span class="material-symbols-outlined">delete</span>
          <span>删除</span>
        </button>
      </div>
    </Teleport>
  </aside>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  assets: { type: Array, required: true },
  uploadStatus: { type: Object, required: true }
})

const emit = defineEmits(['select-files', 'load-samples', 'add-object', 'remove-asset', 'rename-asset', 'reopen-asset', 'drag-asset'])
const fileInput = ref(null)
const renameInput = ref(null)
const menuRef = ref(null)
const editingId = ref(null)
const renameValue = ref('')
const selectedId = ref(null)
const menuId = ref(null)
const menuPosition = ref({ x: 0, y: 0 })
const menuAsset = computed(() => props.assets.find(asset => asset.id === menuId.value) || null)

const setRenameInput = element => {
  renameInput.value = element
}
const closeMenu = () => {
  menuId.value = null
}
const openAssetMenu = (asset, event) => {
  if (menuId.value === asset.id) {
    closeMenu()
    return
  }
  const rect = event.currentTarget.getBoundingClientRect()
  const width = 156
  const height = 146
  const x = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))
  const top = rect.bottom + 6
  const y = top + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 6) : top
  menuPosition.value = { x, y }
  menuId.value = asset.id
}
const startRename = async asset => {
  editingId.value = asset.id
  renameValue.value = asset.name
  await nextTick()
  const input = renameInput.value?.$el
  input?.focus()
  input?.select()
}
const commitRename = asset => {
  if (editingId.value === asset.id && renameValue.value.trim()) emit('rename-asset', asset, renameValue.value.trim())
  editingId.value = null
}
const renameAsset = asset => {
  closeMenu()
  startRename(asset)
}
const reopenAsset = asset => {
  closeMenu()
  emit('reopen-asset', asset)
}
const removeAsset = asset => {
  closeMenu()
  emit('remove-asset', asset.id)
}
const downloadAsset = asset => {
  closeMenu()
  const anchor = document.createElement('a')
  const baseName = String(asset.name || 'asset')
    .replace(/\.[^.]+$/, '')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .trim() || 'asset'
  anchor.href = asset.dataUrl
  anchor.download = `${baseName}.png`
  anchor.click()
  anchor.remove()
}
const handleFiles = event => {
  emit('select-files', event.target.files)
  event.target.value = ''
}
const handleDrop = event => {
  if (event.dataTransfer?.files?.length) emit('select-files', event.dataTransfer.files)
}
const startDrag = (asset, event) => {
  event.dataTransfer?.setData('application/hxsg-asset-id', String(asset.id))
  event.dataTransfer.effectAllowed = 'copy'
  emit('drag-asset', asset)
}
const handleDocumentPointerDown = event => {
  if (!menuId.value || menuRef.value?.contains(event.target)) return
  closeMenu()
}
const handleDocumentKeydown = event => {
  if (event.key === 'Escape') closeMenu()
}
onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleDocumentKeydown)
  document.addEventListener('scroll', closeMenu, true)
  window.addEventListener('resize', closeMenu)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeydown)
  document.removeEventListener('scroll', closeMenu, true)
  window.removeEventListener('resize', closeMenu)
})
</script>

<style scoped>
.asset-panel{
  width:252px;flex-shrink:0;display:flex;flex-direction:column;min-height:0;
  background:var(--paper);
  border-right:1px solid #ded9cf;
}
.panel-head{
  height:52px;padding:8px 8px 7px 12px;
  display:flex;align-items:center;justify-content:space-between;
  border-bottom:1px solid #e7e2d8;
  flex-shrink:0;
  background:linear-gradient(180deg,#fffefa 0%,#fbf9f4 100%);
}
.panel-eyebrow{font-family:var(--font-mono);font-size:7px;letter-spacing:.18em;color:#a29c90}
.panel-title-line{display:flex;align-items:center;gap:6px;margin-top:2px}
.panel-title-line h2{margin:0;font-size:14px;font-weight:600;letter-spacing:-.02em;color:var(--primary)}
.panel-count{
  min-width:18px;height:18px;padding:0 5px;
  border-radius:4px;display:grid;place-items:center;
  background:#e8e4da;color:#777267;
  font-family:var(--font-mono);font-size:8px;
}
.panel-scroll{flex:1;min-height:0;overflow-y:auto;padding:10px 10px 14px}

.drop-zone{
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;
  height:96px;
  border:1px dashed #cec8bb;
  border-radius:8px;
  background:
    radial-gradient(circle at 50% 0%,rgba(201,247,90,.1),transparent 62%),
    #fffefb;
  cursor:pointer;
  transition:border-color var(--transition-fast),background var(--transition-fast),box-shadow var(--transition-fast),transform var(--transition-fast);
}
.drop-zone:hover{
  border-color:#b9cf7d;
  background:
    radial-gradient(circle at 50% 0%,rgba(201,247,90,.18),transparent 66%),
    #fffefb;
  box-shadow:0 8px 22px rgba(74,67,52,.06);
  transform:translateY(-1px);
}
.drop-icon{
  width:30px;height:30px;border-radius:7px;
  display:grid;place-items:center;
  background:var(--accent-soft);
  border:1px solid var(--accent-line);
  color:#51631e;
  margin-bottom:1px;
}
.drop-icon .material-symbols-outlined{font-size:17px}
.drop-title{font-size:11px;font-weight:600;color:var(--primary)}
.drop-hint{font-family:var(--font-mono);font-size:8px;letter-spacing:.08em;color:#9d978b}

.section-label{display:flex;align-items:center;justify-content:space-between;margin:12px 2px 6px;font-size:9px;font-weight:600;color:#777267}
.section-hint{font-weight:400;font-size:9px;color:#a29c90}

.asset-list{display:flex;flex-direction:column;gap:3px}
.asset-row{
  position:relative;
  display:flex;align-items:center;gap:8px;
  min-height:50px;padding:5px 6px;
  border-radius:6px;
  border:1px solid transparent;
  cursor:grab;outline:none;
  transition:background var(--transition-fast),border-color var(--transition-fast),box-shadow var(--transition-fast),transform var(--transition-fast);
}
.asset-row:hover{background:#f2efe8;border-color:#e6e1d7}
.asset-row:active{cursor:grabbing}
.asset-row:focus-visible{box-shadow:inset 0 0 0 1px var(--primary)}
.asset-row.active{
  background:#fffefa;
  border-color:#ded8cc;
  box-shadow:0 6px 18px rgba(48,44,35,.07);
}
.asset-row.active::before{
  content:'';position:absolute;left:-1px;top:12px;bottom:12px;width:3px;
  border-radius:0 4px 4px 0;background:var(--accent-strong);
}
.asset-thumb-wrap{
  width:38px;height:38px;border-radius:5px;
  border:1px solid #ddd7cb;
  background:repeating-conic-gradient(#efebe3 25%,#fff 0 50%) 0 0/10px 10px;
  display:grid;place-items:center;
  flex-shrink:0;overflow:hidden;
  box-shadow:0 1px 2px rgba(40,37,30,.06);
}
.asset-thumb{width:100%;height:100%;object-fit:contain;image-rendering:pixelated}
.asset-copy{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1}
.asset-name{font-size:11px;font-weight:600;color:var(--primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.asset-meta{font-family:var(--font-mono);font-size:8px;color:#a29c90}
.asset-actions{display:flex;align-items:center;gap:1px;opacity:0;transform:translateX(3px);transition:opacity var(--transition-fast),transform var(--transition-fast)}
.asset-row:hover .asset-actions,.asset-row:focus-within .asset-actions,.asset-row.active .asset-actions{opacity:1;transform:translateX(0)}

.asset-action-menu{
  position:fixed;z-index:120;width:156px;padding:4px;
  border:1px solid #ded8cc;border-radius:8px;
  background:#fffefa;
  box-shadow:0 16px 36px rgba(40,37,30,.16),0 2px 8px rgba(40,37,30,.08);
}
.asset-action-menu button{
  width:100%;height:30px;padding:0 8px;
  display:flex;align-items:center;gap:8px;
  border:0;border-radius:5px;
  background:transparent;color:#3f423c;
  font-size:11px;text-align:left;
}
.asset-action-menu button:hover{background:#f2efe8}
.asset-action-menu button.is-danger{color:#b6422b}
.asset-action-menu button.is-danger:hover{background:#fbece7}
.asset-action-menu .material-symbols-outlined{font-size:16px;color:#777267}
.asset-action-menu button.is-danger .material-symbols-outlined{color:#c45a3d}
.asset-menu-separator{display:block;height:1px;margin:3px 4px;background:#ebe6dc}

.panel-foot{
  flex-shrink:0;height:40px;padding:0 10px;
  border-top:1px solid #e7e2d8;
  display:flex;align-items:center;justify-content:space-between;
  background:#faf8f3;
}
.foot-hint{display:inline-flex;align-items:center;gap:5px;font-size:9px;color:#a29c90}
.foot-hint kbd{
  display:inline-grid;place-items:center;min-width:18px;height:16px;padding:0 5px;
  border-radius:3px;border:1px solid #ddd7cb;background:#fff;
  font-family:var(--font-mono);font-size:8px;color:#7f796e;
}

:deep(.kit-empty){padding:26px 8px}
:deep(.kit-empty .material-symbols-outlined){font-size:26px}
:deep(.kit-alert){margin-top:10px}
:deep(.kit-input--sm){height:20px}
</style>
