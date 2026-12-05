// Used only by the single-file (local Mac) build, where no service worker is possible.
export function useRegisterSW() { return { needRefresh: [false, () => {}] as const, offlineReady: [false, () => {}] as const, updateServiceWorker: async () => {} } }
