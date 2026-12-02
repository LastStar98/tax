import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { claudeBridge } from './vite.claude-bridge'

export default defineConfig({
  plugins: [react(), tailwindcss(), claudeBridge()],
  server: { port: 5181, host: '127.0.0.1' },
})
