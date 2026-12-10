import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const apiProxy = {
  target: "http://127.0.0.1:5505",
  changeOrigin: true
};
const proxies = {
  "/api": apiProxy,
  "/images": apiProxy,
  "/season-2027/": {
    target: "http://127.0.0.1:5506",
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/season-2027/, "")
  }
};

export default defineConfig({
  plugins: [react()],
  base: "./",
  publicDir: "data",
  server: {
    watch: {
      ignored: ["**/database/**"]
    },
    proxy: proxies
  },
  preview: {
    proxy: proxies
  },
  build: {
    rollupOptions: {
      input: [
        resolve(process.cwd(), "index.html"),
        resolve(process.cwd(), "player/index.html"),
        resolve(process.cwd(), "team/index.html"),
        resolve(process.cwd(), "compare/index.html"),
        resolve(process.cwd(), "diff/index.html"),
        resolve(process.cwd(), "other/index.html"),
        resolve(process.cwd(), "fa/index.html"),
        resolve(process.cwd(), "about/index.html"),
        // Keep the old entrypoints available for existing bookmarks.
        resolve(process.cwd(), "player.html"),
        resolve(process.cwd(), "diff.html"),
        resolve(process.cwd(), "about.html")
      ]
    }
  }
});
