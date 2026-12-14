import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [react()],
  define: {
    'import.meta.env.RITMA_NO_MAIL': JSON.stringify(
      process.env.VERCEL === '1' && !process.env.SMTP_HOST
    ),
  },
  server: { proxy: { '/api': 'http://127.0.0.1:4173' } },
})
