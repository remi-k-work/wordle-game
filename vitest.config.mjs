import { fileURLToPath } from "node:url";
import { defineConfig } from "vite-plus";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    // Node tests import modules whose worker-wired layers reference `cloudflare:workers`; never build those layers
    alias: {
      "cloudflare:workers": fileURLToPath(new URL("./src/lib/__tests__/cloudflare-workers-stub.ts", import.meta.url)),
    },
  },
  test: {
    include: ["src/**/*.test.ts"],
    hookTimeout: 120_000,
  },
});
