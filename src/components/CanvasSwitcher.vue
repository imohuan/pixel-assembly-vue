<template>
  <div class="canvas-switcher" ref="rootRef">
    <button type="button" class="switcher-trigger" :class="{ 'is-open': open }" title="切换画布 / 项目" @click="open = !open">
      <span class="material-symbols-outlined">layers</span>
      <span class="trigger-text">
        <small>{{ projectName }}</small>
        <strong>{{ canvasName }}</strong>
      </span>
      <span class="material-symbols-outlined trigger-arrow">expand_more</span>
    </button>

    <div v-if="open" class="switcher-menu">
      <div class="menu-section">
        <span class="menu-label">当前项目</span>
        <div class="project-row">
          <template v-if="renamingProject">
            <input
              ref="projectInputRef"
              v-model="projectDraft"
              class="inline-input"
              @keydown.enter.stop.prevent="commitProjectRename"
              @keydown.esc.stop.prevent="cancelProjectRename"
              @blur="commitProjectRename"
            >
          </template>
          <template v-else>
            <strong class="project-name" @dblclick="startProjectRename">{{ projectName }}</strong>
            <button type="button" class="mini-btn" title="重命名项目" @click="startProjectRename">
              <span class="material-symbols-outlined">edit</span>
            </button>
            <button type="button" class="mini-btn" title="新建项目" @click="handleNewProject">
              <span class="material-symbols-outlined">add</span>
            </button>
          </template>
        </div>
      </div>

      <div class="menu-section">
        <span class="menu-label">画布</span>
        <div
          v-for="canvas in canvases"
          :key="canvas.id"
          class="canvas-row"
          :class="{ 'is-active': canvas.id === activeCanvasId }"
          @click="handleSwitch(canvas.id)"
        >
          <template v-if="renamingCanvasId === canvas.id">
            <input
              ref="canvasInputRef"
              v-model="canvasDraft"
              class="inline-input"
              @click.stop
              @keydown.enter.stop.prevent="commitCanvasRename(canvas.id)"
              @keydown.esc.stop.prevent="cancelCanvasRename"
              @blur="commitCanvasRename(canvas.id)"
            >
          </template>
          <template v-else>
            <span class="material-symbols-outlined row-icon">grid_on</span>
            <span class="row-name">{{ canvas.name }}</span>
            <span class="row-count">{{ canvas.objects?.length || 0 }}</span>
            <button type="button" class="mini-btn" title="重命名" @click.stop="startCanvasRename(canvas)">
              <span class="material-symbols-outlined">edit</span>
            </button>
            <button type="button" class="mini-btn" title="复制画布" @click.stop="handleDuplicate(canvas.id)">
              <span class="material-symbols-outlined">content_copy</span>
            </button>
            <button type="button" class="mini-btn is-danger" title="删除画布（按住 Ctrl 直接删除）" :disabled="canvases.length <= 1" @click.stop="handleDelete(canvas.id, $event)">
              <span class="material-symbols-outlined">delete</span>
            </button>
          </template>
        </div>
        <button type="button" class="new-canvas" @click="handleNewCanvas">
          <span class="material-symbols-outlined">add</span>
          <span>新建画布</span>
        </button>
      </div>

      <div v-if="otherProjects.length" class="menu-section">
        <span class="menu-label">其他项目</span>
        <div
          v-for="project in otherProjects"
          :key="project.id"
          class="canvas-row"
          @click="handleSwitchProject(project.id)"
        >
          <span class="material-symbols-outlined row-icon">folder</span>
          <span class="row-name">{{ project.name }}</span>
          <span class="row-count">{{ project.canvases.length }} 画布</span>
          <button type="button" class="mini-btn is-danger" title="删除项目（按住 Ctrl 直接删除）" :disabled="projects.length <= 1" @click.stop="handleDeleteProject(project.id, $event)">
            <span class="material-symbols-outlined">delete</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  projects: { type: Array, required: true },
  activeProjectId: { type: String, default: '' },
  activeCanvasId: { type: String, default: '' }
})

const emit = defineEmits(['switch-canvas', 'switch-project', 'create-canvas', 'rename-canvas', 'duplicate-canvas', 'delete-canvas', 'create-project', 'rename-project', 'delete-project'])

const open = ref(false)
const rootRef = ref(null)
const canvasInputRef = ref(null)
const projectInputRef = ref(null)
const renamingCanvasId = ref(null)
const canvasDraft = ref('')
const renamingProject = ref(false)
const projectDraft = ref('')

const currentProject = computed(() => props.projects.find(project => project.id === props.activeProjectId) || props.projects[0] || null)
const canvases = computed(() => currentProject.value?.canvases || [])
const otherProjects = computed(() => props.projects.filter(project => project.id !== currentProject.value?.id))
const projectName = computed(() => currentProject.value?.name || '未命名项目')
const canvasName = computed(() => canvases.value.find(canvas => canvas.id === props.activeCanvasId)?.name || canvases.value[0]?.name || '未命名画布')

const close = () => {
  open.value = false
  renamingCanvasId.value = null
  renamingProject.value = false
}
const handleSwitch = canvasId => {
  if (canvasId !== props.activeCanvasId) emit('switch-canvas', canvasId)
  close()
}
const handleSwitchProject = projectId => {
  emit('switch-project', projectId)
  close()
}
const handleNewCanvas = () => {
  emit('create-canvas')
  close()
}
const handleNewProject = () => {
  emit('create-project')
  close()
}
const handleDuplicate = canvasId => {
  emit('duplicate-canvas', canvasId)
  close()
}
const handleDelete = (canvasId, event) => {
  emit('delete-canvas', canvasId, event)
  close()
}
const handleDeleteProject = (projectId, event) => {
  emit('delete-project', projectId, event)
  close()
}
const startCanvasRename = async canvas => {
  renamingCanvasId.value = canvas.id
  canvasDraft.value = canvas.name
  await nextTick()
  const input = Array.isArray(canvasInputRef.value) ? canvasInputRef.value[0] : canvasInputRef.value
  input?.focus()
  input?.select()
}
const commitCanvasRename = canvasId => {
  if (renamingCanvasId.value !== canvasId) return
  const name = canvasDraft.value.trim()
  renamingCanvasId.value = null
  if (name) emit('rename-canvas', canvasId, name)
}
const cancelCanvasRename = () => {
  renamingCanvasId.value = null
}
const startProjectRename = async () => {
  renamingProject.value = true
  projectDraft.value = projectName.value
  await nextTick()
  const input = Array.isArray(projectInputRef.value) ? projectInputRef.value[0] : projectInputRef.value
  input?.focus()
  input?.select()
}
const commitProjectRename = () => {
  if (!renamingProject.value) return
  const name = projectDraft.value.trim()
  renamingProject.value = false
  if (name && currentProject.value) emit('rename-project', currentProject.value.id, name)
}
const cancelProjectRename = () => {
  renamingProject.value = false
}

const handleDocumentPointerDown = event => {
  if (!open.value) return
  if (rootRef.value?.contains(event.target)) return
  close()
}
const handleDocumentKeydown = event => {
  if (event.key === 'Escape' && open.value) close()
}
onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleDocumentKeydown)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeydown)
})
</script>

<style scoped>
.canvas-switcher{position:relative;flex-shrink:0;margin-left:0}
.switcher-trigger{
  height:28px;display:inline-flex;align-items:center;gap:6px;
  padding:0 8px 0 7px;
  border-radius:6px;border:1px solid var(--outline-variant,#ddd8cd);
  background:var(--surface-container-low,#f3f0e9);
  color:#5d6167;
}
.switcher-trigger:hover{border-color:#cfc7b7;background:#f1ede4}
.switcher-trigger.is-open{border-color:var(--accent-strong,#b9ea43);background:var(--accent-soft,#f0ffd1);color:#42520f}
.switcher-trigger .material-symbols-outlined{font-size:15px}
.trigger-text{display:flex;flex-direction:column;line-height:1.1;text-align:left;min-width:110px;max-width:220px}
.trigger-text small{font-size:7px;color:#a29c90;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.trigger-text strong{font-size:10px;font-weight:600;color:var(--primary,#15171a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.trigger-arrow{font-size:14px !important;color:#a29c90}

.switcher-menu{
  position:absolute;top:34px;left:0;z-index:120;
  min-width:320px;max-height:420px;overflow-y:auto;padding:6px;
  border-radius:8px;border:1px solid #ded8cc;background:#fffefa;
  box-shadow:0 16px 36px rgba(40,37,30,.16),0 2px 8px rgba(40,37,30,.08);
}
.menu-section{padding:2px 0 6px}
.menu-section + .menu-section{border-top:1px dashed #e6e1d6;padding-top:6px}
.menu-label{display:block;margin:2px 6px 4px;font-family:var(--font-mono);font-size:7px;letter-spacing:.14em;color:#a29c90}
.project-row{display:flex;align-items:center;gap:4px;padding:0 6px;min-height:26px}
.project-name{flex:1;min-width:0;font-size:11px;font-weight:600;color:var(--primary,#15171a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.canvas-row{
  display:flex;align-items:center;gap:5px;
  height:28px;padding:0 4px 0 6px;border-radius:5px;cursor:pointer;
}
.canvas-row:hover{background:#f2efe8}
.canvas-row.is-active{background:var(--accent-soft,#f0ffd1);color:#42520f}
.row-icon{font-size:14px;color:#8b9096}
.canvas-row.is-active .row-icon{color:#5f771e}
.row-name{flex:1;min-width:0;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.row-count{font-family:var(--font-mono);font-size:8px;color:#a29c90}
.mini-btn{
  width:20px;height:20px;display:grid;place-items:center;
  border:0;border-radius:4px;background:transparent;color:#8b9096;flex-shrink:0;
}
.mini-btn:hover{background:#e8e4da;color:var(--primary,#15171a)}
.mini-btn.is-danger:hover{background:#fbece7;color:#b6422b}
.mini-btn:disabled{opacity:.3;cursor:not-allowed}
.mini-btn .material-symbols-outlined{font-size:13px}
.new-canvas{
  width:100%;height:28px;margin-top:3px;
  display:flex;align-items:center;gap:6px;padding:0 8px;
  border:1px dashed #d8d2c5;border-radius:5px;background:transparent;color:#6f736f;font-size:11px;
}
.new-canvas:hover{border-color:#b9cf7d;background:#f7fbe9;color:#42520f}
.new-canvas .material-symbols-outlined{font-size:14px}
.inline-input{
  flex:1;min-width:0;height:22px;padding:0 6px;
  border-radius:4px;border:1px solid var(--accent-strong,#b9ea43);
  background:#fff;font-size:11px;color:var(--primary,#15171a);outline:none;
}
</style>
