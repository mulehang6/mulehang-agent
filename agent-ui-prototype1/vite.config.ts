import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        // 独立的设计稿页面：Agent 执行时间线（供实现参考，勿并入主页面）
        timeline: resolve(import.meta.dirname, 'timeline.html'),
        // 独立的设计稿页面：右侧设置 Island（供桌面端视觉实现参考）
        settings: resolve(import.meta.dirname, 'settings.html'),
      },
    },
  },
})
