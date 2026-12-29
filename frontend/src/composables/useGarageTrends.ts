import type { Garage } from "@/types/Garage";
import type { GarageHistory, GarageTrend } from "@/util/garageTrend";

import { computed, shallowRef, watch } from "vue";

import { getGarageHistories } from "@/api/garages-client";
import { getGarageTrend, getHistoryStart } from "@/util/garageTrend";

/**
 * Loads the histories of all garages in one request whenever the garages are refreshed and derives their trends
 * by P-number. Garages without a trend are missing, e.g. all of them while loading or after a failed request.
 */
export function useGarageTrends(garages: () => Garage[], now: () => Date) {
  const histories = shallowRef(new Map<string, GarageHistory>());
  let latestRequest = 0;

  async function load() {
    const request = ++latestRequest;
    let loaded = new Map<string, GarageHistory>();
    try {
      loaded = await getGarageHistories(getHistoryStart(new Date()));
    } catch (error) {
      console.debug(error);
    }
    if (request === latestRequest) {
      histories.value = loaded;
    }
  }

  watch(
    garages,
    (current) => {
      if (current.length > 0) {
        load();
      }
    },
    { immediate: true }
  );

  return computed(() => {
    const trends = new Map<string, GarageTrend>();
    for (const [pNumber, history] of histories.value) {
      const trend = getGarageTrend(history, now());
      if (trend) {
        trends.set(pNumber, trend);
      }
    }
    return trends;
  });
}
