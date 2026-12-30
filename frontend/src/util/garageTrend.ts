import type { Measurement } from "@/types/Garage";

import { GARAGE_DATA_MAX_AGE_MS } from "@/util/garageStatus";

const TREND_MINUTES = 30;

const MINUTE_MS = 60_000;
// Each end of the trend is the median of five minutes, so a single outlier of the counter does not tip it
const WINDOW_MS = 5 * MINUTE_MS;
const MIN_VALUES_PER_WINDOW = 4;
// Reaches back to the earlier end of the trend, even if the latest count is as old as accepted
const HISTORY_MS =
  TREND_MINUTES * MINUTE_MS + WINDOW_MS + GARAGE_DATA_MAX_AGE_MS;
// Calibrated with the counts from November and December 2026: above 5 % of the capacity the direction of the last
// 30 minutes held for the next 30 minutes in 76 to 94 % of the cases, depending on the garage. Smaller changes
// count as steady, as they turned around too often.
const MIN_CHANGE_SHARE = 0.05;
// In the same counts, about a third of all trends reach 10 %. Their direction held in 90 % of the cases.
const FAST_CHANGE_SHARE = 0.1;

/** Loaded from the history of the free spaces and the capacity, both oldest first */
export interface GarageHistory {
  freeSpaces: Measurement[];
  capacity: Measurement[];
}

export type GarageTrend =
  "fillingFast" | "filling" | "steady" | "emptying" | "emptyingFast";

/** The time since which the counts are needed to tell the trend */
export function getHistoryStart(now: Date): Date {
  return new Date(now.getTime() - HISTORY_MS);
}

interface Occupied {
  value: number;
  capacity: number;
  measuredAt: Date;
}

/**
 * Whether and how fast the garage is filling up or emptying, null without enough current and plausible counts to tell.
 * Based on the occupied instead of the free spaces, as the reported capacity changes in some garages
 * without any car entering or leaving.
 */
export function getGarageTrend(
  history: GarageHistory,
  now: Date
): GarageTrend | null {
  const occupied = toOccupied(history);
  const latest = occupied.at(-1);
  if (
    !latest ||
    now.getTime() - latest.measuredAt.getTime() > GARAGE_DATA_MAX_AGE_MS
  ) {
    return null;
  }
  const end = latest.measuredAt.getTime();
  const current = medianBetween(occupied, end - WINDOW_MS, end);
  const before = medianBetween(
    occupied,
    end - TREND_MINUTES * MINUTE_MS - WINDOW_MS,
    end - TREND_MINUTES * MINUTE_MS
  );
  if (current === null || before === null) {
    return null;
  }
  const change = current - before;
  if (Math.abs(change) < MIN_CHANGE_SHARE * latest.capacity) {
    return "steady";
  }
  if (Math.abs(change) >= FAST_CHANGE_SHARE * latest.capacity) {
    return change > 0 ? "fillingFast" : "emptyingFast";
  }
  return change > 0 ? "filling" : "emptying";
}

// Pairs every count with the capacity reported last, counts that do not fit their capacity are left out
function toOccupied({ freeSpaces, capacity }: GarageHistory): Occupied[] {
  const occupied: Occupied[] = [];
  let capacityIndex = -1;
  for (const free of freeSpaces) {
    while (
      capacityIndex + 1 < capacity.length &&
      (capacity[capacityIndex + 1] as Measurement).measuredAt <= free.measuredAt
    ) {
      capacityIndex++;
    }
    const reported = capacity[capacityIndex]?.value;
    if (
      reported === undefined ||
      reported <= 0 ||
      free.value < 0 ||
      free.value > reported
    ) {
      continue;
    }
    occupied.push({
      value: reported - free.value,
      capacity: reported,
      measuredAt: free.measuredAt,
    });
  }
  return occupied;
}

// Values measured after the start and up to the end
function medianBetween(
  occupied: Occupied[],
  start: number,
  end: number
): number | null {
  const values = occupied
    .filter(
      ({ measuredAt }) =>
        measuredAt.getTime() > start && measuredAt.getTime() <= end
    )
    .map(({ value }) => value)
    .sort((a, b) => a - b);
  if (values.length < MIN_VALUES_PER_WINDOW) {
    return null;
  }
  const middle = Math.floor(values.length / 2);
  return values.length % 2
    ? (values[middle] as number)
    : ((values[middle - 1] as number) + (values[middle] as number)) / 2;
}
