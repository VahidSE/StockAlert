import { defineConfig } from "vite";

export default defineConfig({
  server: {
    proxy: {
      "/api/v1": {
        target: "https://localhost:7265",
        changeOrigin: true,
        secure: false,
      },
    },
  },
});
