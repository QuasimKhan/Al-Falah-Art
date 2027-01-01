import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'
import { resolveApiBase } from './src/lib/origins.js'

// https://vite.dev/config/
export default defineConfig(({ mode, command }) => {
  const isolated = process.env.AFA_ISOLATED_BUILD === '1'
  const env = isolated ? process.env : loadEnv(mode, process.cwd())
  const apiBase = resolveApiBase(env.VITE_API_URL, {
    development: command === 'serve',
    local: command === 'serve' || process.env.LOCAL_DOCKER_BUILD === '1',
    split: process.env.VERCEL === '1',
  })
  return {
  envDir: isolated ? false : undefined,
  server: { fs: { allow: ['.', '../shared'] } },
  define: { 'import.meta.env.VITE_API_URL': JSON.stringify(apiBase) },
  plugins: [
    react(),
    tailwindcss()
  ],
  }
})
