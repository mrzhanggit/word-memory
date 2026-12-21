import path from "path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const memoryImageDir = process.env.MEMORY_IMAGE_DIR || path.join(os.homedir(), "Downloads", "记忆图片");
const imageSyncScript = path.resolve(__dirname, "scripts/sync-memory-images.mjs");

function runImageSync() {
  execFileSync(process.execPath, [imageSyncScript], { cwd: __dirname, stdio: "inherit" });
}

function memoryImageSync(): Plugin {
  return {
    name: "memory-image-sync",
    buildStart() {
      if (process.env.SKIP_IMAGE_SYNC) return;
      runImageSync();
    },
    configureServer(server) {
      runImageSync();
      server.watcher.add(memoryImageDir);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const handleImageChange = (file: string) => {
        if (!file.startsWith(`${memoryImageDir}${path.sep}`)) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          runImageSync();
          server.ws.send({ type: "full-reload" });
        }, 300);
      };
      server.watcher.on("add", handleImageChange);
      server.watcher.on("change", handleImageChange);
      server.httpServer?.once("close", () => {
        server.watcher.off("add", handleImageChange);
        server.watcher.off("change", handleImageChange);
      });
    },
  };
}

function noCacheHeaders(): Plugin {
  const applyHeaders = (
    _req: unknown,
    res: { setHeader: (k: string, v: string) => void },
    next: () => void,
  ) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    next();
  };
  return {
    name: "dev-no-cache-headers",
    configureServer(server) {
      server.middlewares.use(applyHeaders);
    },
    configurePreviewServer(server) {
      server.middlewares.use(applyHeaders);
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE || "/",
  plugins: [memoryImageSync(), noCacheHeaders(), react()],
  server: {
    port: 3000,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom", "react-router"],
          "families-data": ["./src/data/families.ts"],
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
