import type { Garage, Measurement } from "@/types/Garage";

export type GarageStatus = "free" | "limited" | "full" | "unknown";

// Counting systems report every few minutes, older values no longer reflect the garage
export const GARAGE_DATA_MAX_AGE_MS = 15 * 60_000;

// Free spaces are judged relative to the capacity, but small garages need a minimum of absolute spaces
const FREE_MIN_SHARE = 0.2;
const FREE_MIN_SPACES = 30;
const FULL_MAX_SHARE = 0.05;
const FULL_MAX_SPACES = 10;

// Calibrated with the counts from November and December 2026: below 10 % free across all garages the hint showed on
// busy Saturdays and in the Advent weeks, about 7 hours a week. It only disappears above 12 %, so it does not flicker
// while the total hovers around the threshold.
const BUSY_START_FREE_SHARE = 0.1;
const BUSY_END_FREE_SHARE = 0.12;

/**
 * The reported free spaces, null without data or if the count is impossible, e.g. above the capacity
 */
export function getFreeSpaces(garage: Garage): Measurement | null {
  const { freeSpaces, capacity } = garage;
  if (
    !freeSpaces ||
    freeSpaces.value < 0 ||
    (capacity && (capacity.value <= 0 || freeSpaces.value > capacity.value))
  ) {
    return null;
  }
  return freeSpaces;
}

/**
 * Share of occupied spaces, null without data or if the reported values do not fit together
 */
export function getOccupancy(garage: Garage): number | null {
  const free = getFreeSpaces(garage)?.value;
  const capacity = garage.capacity?.value;
  if (free === undefined || capacity === undefined) {
    return null;
  }
  return (capacity - free) / capacity;
}

export function isGarageDataOutdated(garage: Garage, now: Date): boolean {
  return (
    garage.freeSpaces !== null &&
    now.getTime() - garage.freeSpaces.measuredAt.getTime() >
      GARAGE_DATA_MAX_AGE_MS
  );
}

export function getGarageStatus(garage: Garage, now: Date): GarageStatus {
  const occupancy = getOccupancy(garage);
  if (
    occupancy === null ||
    !garage.freeSpaces ||
    isGarageDataOutdated(garage, now)
  ) {
    return "unknown";
  }
  const free = garage.freeSpaces.value;
  // Derived from the counts instead of the occupancy, as 1 - 0.8 is slightly below 0.2 in floating point
  const freeShare = free / (garage.capacity?.value ?? 0);
  if (freeShare < FULL_MAX_SHARE || free < FULL_MAX_SPACES) {
    return "full";
  }
  if (freeShare >= FREE_MIN_SHARE && free >= FREE_MIN_SPACES) {
    return "free";
  }
  return "limited";
}

/**
 * Share of free spaces across all garages with current and plausible counts,
 * null if fewer than half of the garages report such counts
 */
export function getTotalFreeShare(garages: Garage[], now: Date): number | null {
  let free = 0;
  let capacity = 0;
  let counted = 0;
  for (const garage of garages) {
    if (
      !garage.freeSpaces ||
      !garage.capacity ||
      getGarageStatus(garage, now) === "unknown"
    ) {
      continue;
    }
    free += garage.freeSpaces.value;
    capacity += garage.capacity.value;
    counted++;
  }
  if (counted === 0 || counted < garages.length / 2) {
    return null;
  }
  return free / capacity;
}

/**
 * Whether the garages are so busy that drivers should rather use Park and Ride or public transport.
 * Takes the previous result, as the hint only disappears once clearly more spaces are free again.
 */
export function isCityCenterBusy(
  garages: Garage[],
  now: Date,
  wasBusy: boolean
): boolean {
  const freeShare = getTotalFreeShare(garages, now);
  if (freeShare === null) {
    return false;
  }
  return freeShare < (wasBusy ? BUSY_END_FREE_SHARE : BUSY_START_FREE_SHARE);
}
