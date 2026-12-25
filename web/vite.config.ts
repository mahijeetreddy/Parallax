import { defineConfig } from 'vite'
import { viteStaticCopy } from 'vite-plugin-static-copy'

export default defineConfig({
  worker: { format: 'es' },
  define: { CESIUM_BASE_URL: JSON.stringify('/cesium') },
  plugins: [viteStaticCopy({
    targets: [...['Workers', 'ThirdParty', 'Assets', 'Widgets'].map((directory) => ({
      src: `node_modules/cesium/Build/Cesium/${directory}`, dest: 'cesium',
      // v4 preserves source directories: remove node_modules/cesium/Build/Cesium.
      rename: { stripBase: 4 },
    })), { src: 'node_modules/@mediapipe/tasks-vision/wasm', dest: 'vision', rename: { stripBase: 3 } }],
  })],
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    proxy: {
      '/health': 'http://127.0.0.1:8080',
      '/api': 'http://127.0.0.1:8080',
      '/ws': { target: 'ws://127.0.0.1:8080', ws: true },
    },
  },
})
