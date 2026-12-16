import type { Garage } from "@/types/Garage";
import type { GarageHistory } from "@/util/garageTrend";

import { computed, shallowRef, watch } from "vue";

import { getGarageHistory } from "@/api/garages-client";
import { getGarageTrend, TREND_MINUTES } from "@/util/garageTrend";

// The trend compares with the five minutes before half an hour ago, the rest leaves room for a delayed collector
const HISTORY_MINUTES = TREND_MINUTES + 10;

/**
 * Loads the history of the shown garage whenever it gets a new count, which follows the refresh of the garages,
 * and derives its trend. Without history, e.g. while loading or after a failed request, there is no trend.
 */
export function useGarageTrend(garage: () => Garage, now: () => Date) {
  const loaded = shallowRef<{
    pNumber: string;
    history: GarageHistory;
  } | null>(null);
  let latestRequest = 0;

  async function load(pNumber: string) {
    const request = ++latestRequest;
    try {
      const history = await getGarageHistory(
        pNumber,
        new Date(Date.now() - HISTORY_MINUTES * 60_000)
      );
      if (request === latestRequest) {
        loaded.value = { pNumber, history };
      }
    } catch (error) {
      console.debug(error);
      if (request === latestRequest) {
        loaded.value = null;
      }
    }
  }

  watch(
    () => [garage().pNumber, garage().freeSpaces?.measuredAt.getTime()],
    () => load(garage().pNumber),
    { immediate: true }
  );

  return computed(() =>
    loaded.value?.pNumber === garage().pNumber
      ? getGarageTrend(loaded.value.history, now())
      : null
  );
}
