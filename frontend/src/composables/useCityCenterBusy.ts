import { createSharedComposable, useIntervalFn, useNow } from "@vueuse/core";
import { readonly, shallowRef, watch } from "vue";

import { useGarages } from "@/composables/useGarages";
import { isCityCenterBusy } from "@/util/garageStatus";

/**
 * Whether the garages in the city center are so busy that drivers should rather use Park and Ride or public transport.
 * Shared, so the map and the list agree and the previous result needed for the hysteresis outlives the list.
 */
export const useCityCenterBusy = createSharedComposable(() => {
  const { garages } = useGarages();
  // Counts turn outdated even if no new data arrives
  const now = useNow({
    scheduler: (callback) => useIntervalFn(callback, 30_000),
  });
  const busy = shallowRef(false);
  watch(
    [garages, now],
    () => {
      busy.value = isCityCenterBusy(garages.value, now.value, busy.value);
    },
    { immediate: true }
  );

  return readonly(busy);
});
