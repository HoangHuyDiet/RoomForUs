import { defineConfig } from 'vite'

const proxy = { '/api': 'http://127.0.0.1:' + (process.env.ROOMFORUS_BACKEND_PORT || '8080') }
export default defineConfig({ server: { proxy }, preview: { proxy } })
