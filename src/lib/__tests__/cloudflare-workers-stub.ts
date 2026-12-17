// Test-time stand-in for `cloudflare:workers` so Node tests can import modules whose worker-wired layers reference the binding; tests never reach it
export const env = {
  get HYPERDRIVE(): never {
    throw new Error("cloudflare:workers is unavailable in Node tests; use layerWithoutDependencies with an injected client instead");
  },
};
