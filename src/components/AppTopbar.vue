<template>
  <header class="app-topbar" :class="{ 'is-focus': focusMode }">
    <div class="brand">
      <div class="brand-mark">
        <img class="brand-logo" :src="logoUrl" alt="像素拼装器">
      </div>
      <div class="brand-copy">
        <h1>像素拼装器</h1>
        <span>PIXEL ASSEMBLY</span>
      </div>
    </div>

    <slot name="switcher"></slot>

    <div class="project-io">
      <button type="button" class="io-btn" title="导入项目（zip）" @click="$emit('import-project')">
        <span class="material-symbols-outlined">upload_file</span>
        <span>导入</span>
      </button>
      <button type="button" class="io-btn" title="导出项目（zip）" @click="$emit('export-project')">
        <span class="material-symbols-outlined">download</span>
        <span>导出</span>
      </button>
    </div>

    <div class="topbar-context">
      <div v-if="editor.editing != null" class="context-bar context-edit">
        <span class="mode-dot"></span>
        <strong class="truncate">{{ editingName }}</strong>
        <span class="context-muted">{{ modeLabel }}</span>
        <span class="context-size">{{ modeDetail }}</span>
        <kit-icon-button icon="content_copy" size="sm" :disabled="!editor.hasSelection && !editor.floating" title="复制选区（Ctrl+C）" @click="editor.copySelected"></kit-icon-button>
        <kit-icon-button icon="content_paste" size="sm" :disabled="!editor.canPasteSelection" title="粘贴选区（Ctrl+V）" @click="editor.pasteOrClipboardImage"></kit-icon-button>
        <button class="context-action" type="button" title="完成编辑（Q）" @click="editor.exitEdit()">
          <span class="material-symbols-outlined">check</span>
          <span>完成</span>
          <kbd>Q</kbd>
        </button>
      </div>
      <div v-else-if="editor.selectedIds.length" class="context-bar context-select">
        <span class="context-count"><b>{{ editor.selectedIds.length }}</b> 已选</span>
        <span class="context-divider"></span>
        <kit-icon-button icon="center_focus_strong" size="sm" title="聚焦选中图层（F）" @click="editor.focusSelected"></kit-icon-button>
        <kit-icon-button icon="content_copy" size="sm" title="复制选中图层（Ctrl+C）" @click="editor.copySelected"></kit-icon-button>
        <kit-icon-button icon="content_paste" size="sm" title="粘贴（Ctrl+V）" @click="editor.pasteOrClipboardImage"></kit-icon-button>
        <kit-icon-button icon="delete" size="sm" danger title="删除选中图层（Delete）" @click="editor.removeSelected"></kit-icon-button>
        <span class="context-divider"></span>
        <button class="context-action" type="button" title="编辑图层（Q）" @click="editor.toggleEditCurrent">
          <span class="material-symbols-outlined">edit</span>
          <span>编辑</span>
          <kbd>Q</kbd>
        </button>
        <kit-icon-button icon="close" size="sm" title="取消选择（Esc）" @click="editor.setSelection([])"></kit-icon-button>
      </div>
      <div v-else-if="focusMode" class="context-pill context-focus">
        <span class="focus-glyph material-symbols-outlined">center_focus_strong</span>
        <span>专注模式</span>
        <span class="context-muted">Esc 退出</span>
      </div>
      <div v-else class="context-pill context-idle">
        <span class="material-symbols-outlined">select</span>
        <span>{{ editor.selectedIds.length ? `已选中 ${editor.selectedIds.length} 个图层` : '选择一个图层开始编辑' }}</span>
      </div>
    </div>

    <div class="topbar-actions">
      <div v-if="editor.editing != null" class="tool-cluster brush-cluster">
        <label class="brush-color-field" title="画笔颜色">
          <span class="brush-color-dot" :style="{ background: editor.brush.color }"></span>
          <input v-model="editor.brush.color" type="color">
        </label>
        <span class="brush-size-readout" :title="readoutTitle">
          <span class="readout-label">{{ readout.label }}</span>
          <strong>{{ readout.value }}</strong>
          <span class="readout-unit">{{ readout.unit }}</span>
        </span>
        <kit-icon-button icon="remove" size="sm" :disabled="isMarquee" :title="stepTitle(-1)" @click="stepValue(-1)"></kit-icon-button>
        <kit-icon-button icon="add" size="sm" :disabled="isMarquee" :title="stepTitle(1)" @click="stepValue(1)"></kit-icon-button>
        <span class="tool-divider"></span>
        <kit-icon-button icon="brush" :class="{ 'is-active': editor.brush.mode === 'paint' }" size="sm" title="绘制模式" @click="editor.setBrushMode('paint')"></kit-icon-button>
        <kit-icon-button icon="ink_eraser" :class="{ 'is-active': editor.brush.mode === 'erase' }" size="sm" title="擦除模式（E 切换）" @click="editor.setBrushMode('erase')"></kit-icon-button>
        <kit-icon-button icon="colorize" :class="{ 'is-active': editor.brush.mode === 'picker' }" size="sm" title="吸管模式（D 切换）· 点击取色后切回绘制" @click="editor.setBrushMode(editor.brush.mode === 'picker' ? 'paint' : 'picker')"></kit-icon-button>
        <span class="tool-divider"></span>
        <kit-icon-button icon="select" :class="{ 'is-active': editor.brush.mode === 'select-rect' }" size="sm" title="矩形选区（M）· W 切换魔棒 · Shift 加选 / Ctrl 减选" @click="editor.setBrushMode('select-rect')"></kit-icon-button>
        <kit-icon-button icon="auto_fix_high" :class="{ 'is-active': editor.brush.mode === 'select-wand' }" size="sm" title="魔棒选区（W 切换矩形/魔棒）· 可拖拽 · Shift 加选 / Ctrl 减选" @click="editor.setBrushMode('select-wand')"></kit-icon-button>
        <span class="tool-divider"></span>
        <kit-icon-button icon="format_color_fill" size="sm" :disabled="!editor.hasSelection" title="用画笔颜色填充选区（Alt + Backspace）" @click="editor.fillSelection(editor.brush.color)"></kit-icon-button>
        <kit-icon-button icon="delete_forever" size="sm" danger :disabled="!editor.hasSelection" title="删除选区内的像素（Delete）" @click="editor.deleteSelectionPixels()"></kit-icon-button>
        <kit-icon-button icon="deselect" size="sm" :disabled="!editor.hasSelection" title="取消选区（Ctrl + D）" @click="editor.clearSelection()"></kit-icon-button>
      </div>

      <div class="tool-cluster history-cluster">
        <kit-icon-button icon="undo" :disabled="!editor.canUndo" title="撤销（Ctrl+Z）" @click="editor.undo"></kit-icon-button>
        <kit-icon-button icon="redo" :disabled="!editor.canRedo" title="重做（Ctrl+Y / Ctrl+Shift+Z）" @click="editor.redo"></kit-icon-button>
      </div>

      <div class="tool-cluster view-cluster">
        <kit-icon-button v-if="focusMode" icon="border_outer" :class="{ 'is-active': editor.frameVisible }" :title="editor.frameVisible ? '隐藏画布边框' : '显示画布边框'" @click="editor.toggleFrameVisible"></kit-icon-button>
        <kit-icon-button v-if="focusMode" icon="select_all" :class="{ 'is-active': editor.selectionVisible }" :title="editor.selectionVisible ? '隐藏图层选框' : '显示图层选框'" @click="editor.toggleSelectionVisible"></kit-icon-button>
        <kit-icon-button :icon="focusMode ? 'fullscreen_exit' : 'fullscreen'" :class="{ 'is-active': focusMode }" :title="focusMode ? '退出专注模式（Esc）' : '专注模式：隐藏左右面板（F）'" @click="$emit('toggle-focus')"></kit-icon-button>
        <kit-icon-button icon="center_focus_strong" :disabled="!editor.objects.length" title="缩放全部内容（R）" @click="editor.fitAllContent"></kit-icon-button>
      </div>

      <button class="upload-cta" type="button" title="打开图片处理工作室" @click="$emit('open-upload')">
        <span class="material-symbols-outlined">add_photo_alternate</span>
        <span>上传图片</span>
      </button>
      <button v-if="testUploads.length" class="upload-cta is-test" type="button" title="加载最近上传测试图片" @click="$emit('load-test-upload')">
        <span class="material-symbols-outlined">history</span>
        <span>加载测试图</span>
      </button>
    </div>
  </header>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { loadUploadTestImages } from '../hooks/useUploadTestStore'

const props = defineProps({
  editor: { type: Object, required: true },
  focusMode: Boolean
})

const logoUrl = `${import.meta.env.BASE_URL}logo.png`

defineEmits(['toggle-focus', 'import-project', 'export-project', 'open-upload', 'load-test-upload'])

const testUploads = ref([])
onMounted(async () => {
  try {
    testUploads.value = await loadUploadTestImages()
  } catch {
    testUploads.value = []
  }
})

const editingName = computed(() => props.editor.objects.find(item => item.id === props.editor.editing)?.name || '未命名图层')
const isMarquee = computed(() => props.editor.brush.mode === 'select-rect')
const readout = computed(() => {
  const mode = props.editor.brush.mode
  if (mode === 'select-wand') {
    if (props.editor.hasSelection) return { label: 'SEL', value: props.editor.selectionCount, unit: 'px' }
    return { label: 'TOL', value: props.editor.brush.tolerance, unit: '' }
  }
  if (mode === 'select-rect') return { label: 'SEL', value: props.editor.selectionCount || 0, unit: '' }
  return { label: 'SIZE', value: props.editor.brush.size, unit: 'px' }
})
const readoutTitle = computed(() => {
  const mode = props.editor.brush.mode
  if (mode === 'select-wand') return props.editor.hasSelection ? '当前选区像素数（Ctrl + D 取消）' : '魔棒容差（[ / ] 调整）'
  if (mode === 'select-rect') return '当前选中的像素数'
  return '画笔大小（Alt + 滚轮）'
})
const stepTitle = step => {
  const mode = props.editor.brush.mode
  if (mode === 'select-wand') return step > 0 ? '提高魔棒容差（]）' : '降低魔棒容差（[）'
  return step > 0 ? '放大画笔（] / Alt+滚轮）' : '缩小画笔（[）'
}
const stepValue = step => {
  const mode = props.editor.brush.mode
  if (mode === 'select-wand') props.editor.applyWandTolerance(props.editor.brush.tolerance + step * 4)
  else if (mode === 'paint' || mode === 'erase') props.editor.applyBrushSize(props.editor.brush.size + step)
}
const modeLabel = computed(() => {
  const mode = props.editor.brush.mode
  if (mode === 'erase') return '擦除中'
  if (mode === 'select-rect') return '矩形选区'
  if (mode === 'select-wand') return '魔棒选区'
  return '绘制中'
})
const modeDetail = computed(() => {
  const mode = props.editor.brush.mode
  if (mode === 'select-wand') return `容差 ${props.editor.brush.tolerance}`
  if (mode === 'select-rect') return `${props.editor.selectionCount || 0} px 选区`
  return `${props.editor.brush.size} px`
})
</script>

<style scoped>
.app-topbar{
  height:50px;
  flex-shrink:0;
  display:flex;
  align-items:center;
  gap:10px;
  padding:0 10px 0 12px;
  background:var(--surface-container-lowest,#fffefa);
  border-bottom:1px solid var(--outline-variant,#ddd8cd);
  position:relative;
  z-index:30;
}

.brand{display:flex;align-items:center;gap:8px;flex-shrink:0}
.brand-mark{
  width:26px;height:26px;border-radius:5px;
  display:grid;place-items:center;
  overflow:hidden;
}
.brand-logo{width:26px;height:26px;display:block;object-fit:contain}
.brand-copy{display:flex;flex-direction:column;line-height:1.05}
.brand-copy h1{margin:0;font-size:13px;font-weight:600;letter-spacing:-.015em;color:var(--primary,#15171a)}
.brand-copy span{margin-top:3px;font-family:var(--font-mono);font-size:7px;letter-spacing:.16em;color:#9a958b}

.topbar-context{flex:1;min-width:0;display:flex;justify-content:flex-end;padding-right:10px}
.context-pill{
  display:flex;align-items:center;gap:6px;
  height:24px;padding:0 9px;
  border-radius:999px;
  border:1px solid var(--outline-variant,#ddd8cd);
  background:var(--surface-container-low,#f3f0e9);
  color:#686c72;
  font-size:10px;
  max-width:430px;min-width:0;
}
.context-pill .material-symbols-outlined{font-size:13px;color:#8b9096}
.context-bar{
  display:flex;align-items:center;gap:5px;
  height:28px;padding:0 4px 0 9px;
  border-radius:6px;
  border:1px solid var(--outline-variant,#ddd8cd);
  background:var(--surface-container-low,#f3f0e9);
  color:#686c72;
  font-size:10px;
  max-width:620px;min-width:0;
}
.context-bar strong{font-size:10px;font-weight:600;color:var(--primary,#15171a);max-width:150px}
.context-count{white-space:nowrap;color:#767b82}
.context-count b{font-size:11px;color:var(--primary,#15171a)}
.context-action{
  display:inline-flex;align-items:center;gap:3px;
  height:21px;padding:0 6px;
  border-radius:4px;
  background:var(--primary,#15171a);
  color:#fff;font-size:9px;font-weight:600;
  white-space:nowrap;
}
.context-action:hover{background:#2a2e33}
.context-action .material-symbols-outlined{font-size:12px;color:var(--accent,#c9f75a)}
.context-action kbd{
  display:inline-grid;place-items:center;min-width:14px;height:14px;padding:0 3px;
  border-radius:3px;
  border:1px solid rgba(255,255,255,.16);
  background:rgba(255,255,255,.09);
  font-family:var(--font-mono);font-size:7px;color:#d8dbe0;
}
.context-edit strong{font-size:10px;font-weight:600;color:var(--primary,#15171a);max-width:160px}
.context-muted{font-family:var(--font-mono);font-size:8px;color:#8b9096;white-space:nowrap}
.context-size{padding:1px 5px;border-radius:3px;background:var(--accent-soft,#f0ffd1);color:#4f6217;font-family:var(--font-mono);font-size:8px;white-space:nowrap}
.context-divider{width:1px;height:11px;background:var(--outline-variant,#ddd8cd)}
.mode-dot{width:6px;height:6px;border-radius:50%;background:var(--accent-strong,#b9ea43);box-shadow:0 0 0 2px rgba(201,247,90,.25);flex-shrink:0}
.context-focus{border-color:var(--accent-line,#dcf39e);background:var(--accent-soft,#f0ffd1);color:#4d5d1c}
.context-focus .focus-glyph{color:#5f771e}

.topbar-actions{display:flex;align-items:center;gap:5px;flex-shrink:0}
.project-io{display:flex;align-items:center;gap:4px;flex-shrink:0}
.io-btn{
  height:28px;display:inline-flex;align-items:center;gap:4px;
  padding:0 9px;border-radius:6px;
  border:1px solid var(--outline-variant,#ddd8cd);
  background:var(--surface-container-lowest,#fffefa);
  color:#5d6167;font-size:10px;font-weight:600;
}
.io-btn:hover{border-color:#cfc7b7;background:#f6f2e9;color:var(--primary,#15171a)}
.io-btn .material-symbols-outlined{font-size:14px}
.tool-cluster{
  display:flex;align-items:center;gap:1px;
  padding:2px;
  border-radius:6px;
  border:1px solid var(--outline-variant,#ddd8cd);
  background:var(--surface-container-lowest,#fffefa);
}
.brush-cluster{gap:2px;padding-right:3px;border-color:var(--accent-line,#dcf39e);background:var(--accent-soft,#f0ffd1)}
.tool-divider{width:1px;height:15px;background:var(--accent-line,#dcf39e);margin:0 2px;flex-shrink:0}

.brush-color-field{position:relative;width:21px;height:21px;flex-shrink:0;cursor:pointer}
.brush-color-dot{
  position:absolute;inset:2px;
  border-radius:3px;
  border:1px solid rgba(0,0,0,.16);
  box-shadow:0 1px 2px rgba(0,0,0,.12);
}
.brush-color-field input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}
.brush-size-readout{display:inline-flex;align-items:center;justify-content:center;gap:3px;height:21px;padding:0 6px;border-radius:3px;background:#fff;border:1px solid var(--accent-line,#dcf39e);color:#3d4c12;white-space:nowrap;line-height:1}
.readout-label{display:inline-flex;align-items:center;height:100%;font-family:var(--font-mono);font-size:6px;line-height:1;letter-spacing:.06em;color:#8b9669}
.brush-size-readout strong{display:inline-flex;align-items:center;justify-content:center;height:100%;min-width:13px;font-family:var(--font-mono);font-size:11px;font-weight:600;line-height:1;font-variant-numeric:tabular-nums}
.readout-unit{display:inline-flex;align-items:center;height:100%;font-family:var(--font-mono);font-size:7px;line-height:1;color:#7d895e}

.upload-cta{
  height:26px;
  display:inline-flex;align-items:center;gap:5px;
  padding:0 10px;
  border-radius:4px;
  background:var(--primary,#15171a);
  color:#fff;
  font-size:11px;
  font-weight:600;
  letter-spacing:-.01em;
  box-shadow:0 1px 2px rgba(0,0,0,.14);
  transition:background var(--transition-fast);
}
.upload-cta .material-symbols-outlined{font-size:14px}
.upload-cta:hover{background:#2a2e33}
.upload-cta.is-test{background:#2f332f;color:#f4f6f2}
.upload-cta.is-test:hover{background:#3f4540}

:deep(.kit-icon-btn){width:24px;height:24px;border-radius:4px;color:#5d6167}
:deep(.kit-icon-btn .material-symbols-outlined){font-size:15px}
:deep(.kit-icon-btn:hover:not(:disabled)){background:var(--surface-container,#eae6dd);color:var(--primary,#15171a)}
:deep(.kit-icon-btn--sm){width:20px;height:20px;border-radius:3px}
:deep(.kit-icon-btn--sm .material-symbols-outlined){font-size:13px}
:deep(.kit-icon-btn.is-active){background:var(--primary,#15171a);color:var(--accent,#c9f75a)}
:deep(.kit-icon-btn.is-active:hover){background:#2a2e33;color:var(--accent,#c9f75a)}
:deep(.kit-icon-btn:disabled){opacity:.24}

@media (max-width:1500px){
  .app-topbar{gap:7px}
  .context-pill{max-width:340px}
  .context-bar{max-width:470px}
}
@media (max-width:1260px){
  .topbar-context{display:none}
  .brand{min-width:auto}
}
@media (max-width:1080px){
  .brand-copy span{display:none}
}
@media (max-width:920px){
  .history-cluster{display:none}
}
</style>
