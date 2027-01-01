import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

if (process.env.VERCEL === '1') {
  const value = process.env.VITE_API_BASE_URL
  const url = URL.canParse(value) ? new URL(value) : null
  if (!url || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !/^\/api\/?$/.test(url.pathname)) {
    throw new Error('Set VITE_API_BASE_URL to the HTTPS backend URL ending in /api.')
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
})
