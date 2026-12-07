import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  base: '/pixel-assembly-vue/',
  server: { port: 5185, host: true },
  root: '.'
})
