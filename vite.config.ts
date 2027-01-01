import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import basicSsl from '@vitejs/plugin-basic-ssl'

const ORT = 'node_modules/onnxruntime-web/dist/'
/** ONNX 실행 파일을 직접 제공한다. 외부 CDN에서 받지 않는다. */
const ortFiles = (): Plugin => ({
  name: 'ort-files',
  buildStart() {
    mkdirSync('public/ort', { recursive: true })
    for (const f of ['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm'])
      if (existsSync(ORT + f)) cpSync(ORT + f, `public/ort/${f}`)
  },
})
// WASM 여러 스레드에 필요하다
const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }

export default defineConfig(({ mode }) => ({
  base: './',
  // 휴대폰에서 카메라를 쓰려면 HTTPS가 필요하다. `npm run dev -- --mode phone`
  plugins: [ortFiles(), ...(mode === 'phone' ? [basicSsl()] : [])],
  server: { headers },
  preview: { headers },
  // 실행 파일을 public/ort에서만 받게 해 같은 28MB가 두 번 들어가지 않게 한다
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm', 'module', 'browser', 'development|production'] },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
}))
