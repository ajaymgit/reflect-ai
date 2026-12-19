import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) {
            return "vendor-react";
          }
          if (/node_modules\/(framer-motion|motion-dom|motion-utils)\//.test(id)) {
            return "vendor-motion";
          }
          if (/node_modules\/(recharts|d3-|victory-vendor)\//.test(id)) {
            return "vendor-charts";
          }
          if (/node_modules\/three\//.test(id)) {
            return "vendor-three";
          }
          if (/node_modules\/(@react-three|postprocessing|three-stdlib)\//.test(id)) {
            return "vendor-r3f";
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:5005",
        changeOrigin: true,
      },
    },
  },
});
