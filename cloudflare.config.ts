import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "@tanstack/react-start/server-entry" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "wordle-overdrive-tan",
    compatibilityDate: "2026-12-14",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint,
    workersDev: false,
    previewUrls: true,
    observability: {
      logs: {
        enabled: true,
        headSamplingRate: 1,
        invocationLogs: true,
        persist: true,
      },
      traces: {
        enabled: false,
        headSamplingRate: 1,
        persist: true,
      },
    },
    env: {
      CLOUDFLARE_ACCOUNT_ID: bindings.secret(),
      CLOUDFLARE_WORKERS_AI_API_TOKEN: bindings.secret(),
      FISH_AUDIO_API_KEY: bindings.secret(),
      GOOGLE_GENERATIVE_AI_API_KEY: bindings.secret(),
      OPENROUTER_API_KEY: bindings.secret(),

      HYPERDRIVE: bindings.hyperdrive({
        id: "e7432e8e92844d92895a3d08d50e9934",
        dev: {
          connectionString: "postgresql://test:test@localhost:5432/wordle-overdrive",
        },
      }),
    },
  },
});
