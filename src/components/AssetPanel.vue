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
      <div class="panel-head-actions" ref="importRootRef">
        <kit-icon-button icon="download_for_offline" title="从其他画布或项目导入素材" @click="toggleImportMenu"></kit-icon-button>
      </div>
    </div>

    <div class="panel-scroll">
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
            <kit-icon-button icon="delete" size="sm" danger title="删除素材（按住 Ctrl 直接删除）" @click.stop="removeAsset(asset, $event)"></kit-icon-button>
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
        <button type="button" @click="addAssetToCanvas(menuAsset)">
          <span class="material-symbols-outlined">add</span>
          <span>添加到画布</span>
        </button>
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
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="importOpen" ref="importMenuRef" class="asset-import-menu" :style="{ left: `${importPosition.x}px`, top: `${importPosition.y}px` }" @pointerdown.stop @click.stop>
        <div class="import-menu-title">导入素材到当前画布</div>
        <template v-if="importSources.length">
          <div
            v-for="source in importSources"
            :key="source.key"
            class="import-source"
            :class="{ 'is-active': hoverKey === source.key }"
            @pointerenter="openSubmenu(source)"
            @click="openSubmenu(source, $event)"
          >
            <span class="material-symbols-outlined">{{ source.icon }}</span>
            <span class="import-source-name">{{ source.label }}</span>
            <span class="import-source-count">{{ source.assets.length }}</span>
            <span class="material-symbols-outlined import-arrow">chevron_right</span>
          </div>
        </template>
        <div v-else class="import-empty">没有其他画布或项目</div>
      </div>
      <div
        v-if="importOpen && hoverSource"
        ref="submenuRef"
        class="asset-import-submenu"
        :style="{ left: `${submenuPosition.x}px`, top: `${submenuPosition.y}px` }"
        @pointerdown.stop
        @click.stop
      >
        <div class="import-menu-title">{{ hoverSource.label }}</div>
        <div v-if="hoverSource.assets.length" class="import-asset-grid">
          <button
            v-for="asset in hoverSource.assets"
            :key="asset.id"
            type="button"
            class="import-asset"
            :title="`导入 ${asset.name}`"
            @click="importAsset(asset)"
          >
            <img :src="asset.dataUrl" :alt="asset.name" draggable="false">
            <span>{{ asset.name }}</span>
          </button>
        </div>
        <div v-else class="import-empty">这个画布还没有素材</div>
      </div>
    </Teleport>
  </aside>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  assets: { type: Array, required: true },
  uploadStatus: { type: Object, required: true },
  importSources: { type: Array, default: () => [] }
})

const emit = defineEmits(['select-files', 'load-samples', 'add-object', 'remove-asset', 'rename-asset', 'reopen-asset', 'drag-asset', 'import-asset'])
const fileInput = ref(null)
const renameInput = ref(null)
const menuRef = ref(null)
const importRootRef = ref(null)
const importMenuRef = ref(null)
const submenuRef = ref(null)
const editingId = ref(null)
const renameValue = ref('')
const selectedId = ref(null)
const menuId = ref(null)
const menuPosition = ref({ x: 0, y: 0 })
const importOpen = ref(false)
const importPosition = ref({ x: 0, y: 0 })
const hoverKey = ref('')
const submenuPosition = ref({ x: 0, y: 0 })
const menuAsset = computed(() => props.assets.find(asset => asset.id === menuId.value) || null)
const hoverSource = computed(() => props.importSources.find(source => source.key === hoverKey.value) || null)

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
const addAssetToCanvas = asset => {
  closeMenu()
  emit('add-object', asset)
}
const reopenAsset = asset => {
  closeMenu()
  emit('reopen-asset', asset)
}
const removeAsset = (asset, event) => {
  closeMenu()
  emit('remove-asset', asset.id, event)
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
const closeImportMenu = () => {
  importOpen.value = false
  hoverKey.value = ''
}
const toggleImportMenu = () => {
  if (importOpen.value) {
    closeImportMenu()
    return
  }
  const rect = importRootRef.value?.getBoundingClientRect()
  const width = 210
  const x = Math.max(8, Math.min((rect?.left ?? 8), window.innerWidth - width - 8))
  const y = (rect?.bottom ?? 60) + 6
  importPosition.value = { x, y }
  importOpen.value = true
  hoverKey.value = ''
}
const openSubmenu = (source, event = null) => {
  hoverKey.value = source.key
  const menuRect = importMenuRef.value?.getBoundingClientRect()
  const itemRect = event?.currentTarget?.getBoundingClientRect?.()
  const width = 236
  let x = (menuRect?.right ?? importPosition.value.x + 210) + 4
  if (x + width > window.innerWidth - 8) x = Math.max(8, (menuRect?.left ?? importPosition.value.x) - width - 4)
  const y = Math.max(8, Math.min(itemRect?.top ?? importPosition.value.y, window.innerHeight - 280))
  submenuPosition.value = { x, y }
}
const importAsset = asset => {
  emit('import-asset', asset)
  closeImportMenu()
}
const handleDocumentPointerDown = event => {
  if (importOpen.value) {
    if (importMenuRef.value?.contains(event.target)) return
    if (submenuRef.value?.contains(event.target)) return
    if (importRootRef.value?.contains(event.target)) return
    closeImportMenu()
  }
  if (!menuId.value || menuRef.value?.contains(event.target)) return
  closeMenu()
}
const handleDocumentKeydown = event => {
  if (event.key === 'Escape') {
    closeMenu()
    closeImportMenu()
  }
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
.panel-head-actions{display:flex;align-items:center;gap:2px}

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

.asset-import-menu,.asset-import-submenu{
  position:fixed;z-index:130;
  border:1px solid #ded8cc;border-radius:8px;background:#fffefa;
  box-shadow:0 16px 36px rgba(40,37,30,.16),0 2px 8px rgba(40,37,30,.08);
  padding:5px;
}
.asset-import-menu{width:210px}
.asset-import-submenu{width:236px;max-height:280px;overflow-y:auto}
.import-menu-title{padding:3px 7px 5px;font-size:9px;font-weight:600;color:#a29c90}
.import-source{
  display:flex;align-items:center;gap:7px;
  height:30px;padding:0 7px;border-radius:5px;cursor:pointer;
}
.import-source:hover,.import-source.is-active{background:#f2efe8}
.import-source .material-symbols-outlined{font-size:15px;color:#8b9096}
.import-source-name{flex:1;min-width:0;font-size:11px;color:var(--primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.import-source-count{font-family:var(--font-mono);font-size:8px;color:#a29c90}
.import-arrow{font-size:14px !important;color:#b5afa3 !important}
.import-empty{padding:10px 7px;font-size:10px;color:#a29c90;text-align:center}
.import-asset-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;padding:2px}
.import-asset{
  display:flex;flex-direction:column;align-items:center;gap:3px;
  padding:5px 3px;border:1px solid #e6e1d6;border-radius:6px;background:#fff;
}
.import-asset:hover{border-color:#b9cf7d;background:#f7fbe9}
.import-asset img{
  width:52px;height:52px;object-fit:contain;image-rendering:pixelated;
  background:repeating-conic-gradient(#efebe3 25%,#fff 0 50%) 0 0/10px 10px;border-radius:4px;
}
.import-asset span{width:100%;font-size:8px;color:#6f736f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center}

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
