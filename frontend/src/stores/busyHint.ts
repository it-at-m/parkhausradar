import { defineStore } from "pinia";
import { shallowRef } from "vue";

/**
 * Store for the hint on the busy city center. Outlives the list, so a closed hint stays closed when the list is
 * opened again. Not persisted, so it returns after reloading the page.
 */
export const useBusyHintStore = defineStore("busyHint", () => {
  const dismissed = shallowRef(false);

  return { dismissed };
});
