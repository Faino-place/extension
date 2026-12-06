// Draft store adapter for tests: one record per window, kept in a Map. Values are copied in and out like IndexedDB does.
export function createMemoryDraftStore() {
  const slots = new Map();
  return {
    async get(windowId) {return slots.has(windowId) ? structuredClone(slots.get(windowId)) : null;},
    async put(slot) {slots.set(slot.windowId, structuredClone(slot));},
    async all() {return [...slots.values()].map(slot => structuredClone(slot));},
  };
}
