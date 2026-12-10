<template>
  <Teleport to="body">
    <div v-if="message" class="confirm-mask" @click.self="cancel">
      <div class="confirm-box" role="dialog" aria-modal="true" aria-label="确认删除">
        <div class="confirm-row">
          <div class="confirm-icon">
            <span class="material-symbols-outlined">warning</span>
          </div>
          <div class="confirm-body">
            <h3>确认删除？</h3>
            <p>{{ message }}</p>
          </div>
        </div>
        <div class="confirm-actions">
          <button type="button" class="confirm-cancel" @click="cancel">取消</button>
          <button type="button" class="confirm-ok" @click="accept">确认删除</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { onBeforeUnmount, watch } from 'vue'

const props = defineProps({
  message: { type: String, default: '' }
})

const emit = defineEmits(['confirm', 'cancel'])

const accept = () => emit('confirm')
const cancel = () => emit('cancel')

const onKeydown = event => {
  if (!props.message) return
  if (event.key === 'Escape') {
    event.preventDefault()
    cancel()
  }
}

watch(() => props.message, value => {
  if (value) {
    window.addEventListener('keydown', onKeydown, true)
  } else {
    window.removeEventListener('keydown', onKeydown, true)
  }
}, { immediate: true })

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown, true))
</script>

<style scoped>
.confirm-mask{
  position:fixed;inset:0;z-index:999;
  display:grid;place-items:center;
  background:rgba(24,22,18,.42);
  animation:confirm-fade var(--transition-fast) ease both;
}
.confirm-box{
  width:340px;padding:18px 18px 14px;
  border-radius:12px;
  border:1px solid #ded8cc;
  background:#fffefa;
  box-shadow:0 24px 56px rgba(34,30,24,.24),0 4px 14px rgba(34,30,24,.12);
  animation:confirm-pop var(--transition-fast) ease both;
}
.confirm-row{display:flex;align-items:flex-start;gap:12px}
.confirm-icon{
  width:38px;height:38px;border-radius:9px;flex-shrink:0;
  display:grid;place-items:center;
  background:#fbece7;color:#c45a3d;
}
.confirm-icon .material-symbols-outlined{font-size:23px}
.confirm-body{
  flex:1;min-width:0;
}
.confirm-body h3{margin:0;font-size:14px;font-weight:600;color:var(--primary,#15171a)}
.confirm-body p{margin:5px 0 0;font-size:12px;line-height:1.6;color:#6f736f}
.confirm-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:18px}
.confirm-cancel,.confirm-ok{
  height:32px;padding:0 14px;border-radius:7px;
  font-size:12px;font-weight:600;
}
.confirm-cancel{
  border:1px solid #ded8cc;background:transparent;color:#6f736f;
}
.confirm-cancel:hover{background:#f2efe8}
.confirm-ok{
  border:0;background:#b6422b;color:#fff;
}
.confirm-ok:hover{background:#9c3623}
@keyframes confirm-fade{from{opacity:0}to{opacity:1}}
@keyframes confirm-pop{from{opacity:0;transform:translateY(8px) scale(.97)}to{opacity:1;transform:none}}
</style>
