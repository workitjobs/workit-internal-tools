import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

const api = "http://127.0.0.1:7860"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  server: {
    host: "127.0.0.1",
    port: 5179,
    strictPort: true,
    cors: false,
    proxy: {
      "^/(resume|auto-apply)": {
        target: api,
        changeOrigin: true,
        configure(proxy) {
          proxy.on("proxyReq", (req, incoming) => {
            // Preserve foreign origins so the API's CSRF check still rejects them.
            if (incoming.headers.origin === "http://127.0.0.1:5179") req.setHeader("Origin", api)
          })
        },
      },
    },
  },
  build: {
    outDir: "../backend/src/workit_lab/static",
    emptyOutDir: true,
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: "react", test: /node_modules\/(react|react-dom|scheduler)\// }] },
      },
    },
  },
})
