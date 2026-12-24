import { defineConfig } from "vite";

export default defineConfig({
  server: {
    proxy: {
      "/api/v1": {
        target: "https://openheroapi-hxg8augpb6gjfqb7.westus3-01.azurewebsites.net/",
        changeOrigin: true,
        secure: false,
      },
    },
  },
});
