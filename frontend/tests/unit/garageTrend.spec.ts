import { describe, expect, test } from "vitest";

import type { GarageHistory } from "../../src/util/garageTrend";

import { getGarageTrend, getHistoryStart } from "../../src/util/garageTrend";

const NOW = new Date("2026-11-28T11:00:00Z");
const MINUTE = 60_000;

/**
 * One count per minute over the last 35 minutes, oldest first.
 * free and capacity get the minutes ago and return the value of that minute.
 */
function history(
  free: (minutesAgo: number) => number,
  capacity: (minutesAgo: number) => number = () => 300,
  minutes = 35
): GarageHistory {
  const result: GarageHistory = { freeSpaces: [], capacity: [] };
  for (let minutesAgo = minutes; minutesAgo >= 0; minutesAgo--) {
    const measuredAt = new Date(NOW.getTime() - minutesAgo * MINUTE);
    result.freeSpaces.push({ value: free(minutesAgo), measuredAt });
    result.capacity.push({ value: capacity(minutesAgo), measuredAt });
  }
  return result;
}

describe("getGarageTrend", () => {
  test("recognizes a filling garage by its occupied spaces", () => {
    // given: two cars more every three minutes
    const filling = history((minutesAgo) =>
      Math.round(100 + (minutesAgo * 2) / 3)
    );

    // when
    const trend = getGarageTrend(filling, NOW);

    // then
    expect(trend).toBe("filling");
  });

  test("recognizes an emptying garage", () => {
    // given: two cars less every three minutes
    const emptying = history((minutesAgo) =>
      Math.round(100 - (minutesAgo * 2) / 3)
    );

    // when
    const trend = getGarageTrend(emptying, NOW);

    // then
    expect(trend).toBe("emptying");
  });

  test.for([
    { change: 30, expected: "fillingFast" },
    { change: 29, expected: "filling" },
    { change: 15, expected: "filling" },
    { change: 14, expected: "steady" },
    { change: -14, expected: "steady" },
    { change: -15, expected: "emptying" },
    { change: -29, expected: "emptying" },
    { change: -30, expected: "emptyingFast" },
  ])(
    "judges the change by the capacity, $change of 300 spaces give $expected",
    ({ change, expected }) => {
      // given
      const free = history((minutesAgo) =>
        minutesAgo >= 30 ? 100 : 100 - change
      );

      // when
      const trend = getGarageTrend(free, NOW);

      // then
      expect(trend).toBe(expected);
    }
  );

  test("ignores a capacity reported smaller, which drops the free spaces without any car entering", () => {
    // given: like P3, which reports 80 spaces less at times
    const shrinking = history(
      (minutesAgo) => (minutesAgo >= 10 ? 337 : 257),
      (minutesAgo) => (minutesAgo >= 10 ? 389 : 309)
    );

    // when
    const trend = getGarageTrend(shrinking, NOW);

    // then
    expect(trend).toBe("steady");
  });

  test("ignores a counter that drops to zero for a single minute", () => {
    // given: like P18, which reports no free spaces for a moment when nearly full
    const spike = history((minutesAgo) => (minutesAgo === 1 ? 0 : 46));

    // when
    const trend = getGarageTrend(spike, NOW);

    // then
    expect(trend).toBe("steady");
  });

  test("is steady while the count does not change", () => {
    // when
    const trend = getGarageTrend(
      history(() => 212),
      NOW
    );

    // then
    expect(trend).toBe("steady");
  });

  test("leaves out counts above the capacity", () => {
    // given: a filling garage whose counter reports nonsense for a few minutes
    const filling = history((minutesAgo) =>
      minutesAgo === 2 || minutesAgo === 32
        ? 463
        : Math.round(100 + (minutesAgo * 2) / 3)
    );

    // when
    const trend = getGarageTrend(filling, NOW);

    // then
    expect(trend).toBe("filling");
  });

  test.for([
    { case: "the counts of 30 minutes ago are missing", minutes: 29 },
    { case: "there are no counts at all", minutes: -1 },
  ])("shows no trend if $case", ({ minutes }) => {
    // when
    const trend = getGarageTrend(
      history((minutesAgo) => 100 + minutesAgo, undefined, minutes),
      NOW
    );

    // then
    expect(trend).toBeNull();
  });

  test("shows no trend if too many counts of the last minutes are missing", () => {
    // given: the collector missed two of the last five minutes
    const filling = history((minutesAgo) => 100 + minutesAgo);
    const gaps = new Set([1, 3]);
    filling.freeSpaces = filling.freeSpaces.filter(
      ({ measuredAt }) =>
        !gaps.has((NOW.getTime() - measuredAt.getTime()) / MINUTE)
    );

    // when
    const trend = getGarageTrend(filling, NOW);

    // then
    expect(trend).toBeNull();
  });

  test("still tells the trend from the loaded history if the latest count is 15 minutes old", () => {
    // given: a filling garage whose counts stopped 15 minutes ago
    const loadedMinutes =
      (NOW.getTime() - getHistoryStart(NOW).getTime()) / MINUTE;
    const delayed = history(
      (minutesAgo) => 100 + minutesAgo,
      undefined,
      loadedMinutes
    );
    delayed.freeSpaces = delayed.freeSpaces.filter(
      ({ measuredAt }) => NOW.getTime() - measuredAt.getTime() >= 15 * MINUTE
    );

    // when
    const trend = getGarageTrend(delayed, NOW);

    // then
    expect(trend).toBe("fillingFast");
  });

  test("shows no trend once the counts are outdated", () => {
    // when
    const trend = getGarageTrend(
      history((minutesAgo) => 100 + minutesAgo),
      new Date(NOW.getTime() + 16 * MINUTE)
    );

    // then
    expect(trend).toBeNull();
  });
});
