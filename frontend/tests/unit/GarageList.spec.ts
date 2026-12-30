import type { VueWrapper } from "@vue/test-utils";

import { flushPromises, mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { Garage } from "../../src/types/Garage";
import type { GarageHistory } from "../../src/util/garageTrend";

import { getGarageHistories, getGarages } from "../../src/api/garages-client";
import GarageList from "../../src/components/GarageList.vue";
import i18n from "../../src/plugins/i18n";
import vuetify from "../../src/plugins/vuetify";

vi.mock("../../src/api/garages-client", () => ({
  getGarages: vi.fn(),
  getGarageHistories: vi.fn(),
}));

const NOW = new Date("2026-10-26T12:00:00Z");
const MINUTE = 60_000;

let wrapper: VueWrapper | undefined;

function createGarage(
  pNumber: string,
  name: string,
  overrides: Partial<Garage> = {}
): Garage {
  return {
    pNumber,
    name,
    address: null,
    operatorUrl: null,
    location: [11.578, 48.139],
    entrances: [],
    freeSpaces: {
      value: 312,
      measuredAt: new Date(NOW.getTime() - 2 * MINUTE),
    },
    capacity: { value: 400, measuredAt: NOW },
    ...overrides,
  };
}

async function mountList(selectedGarage: Garage | null = null) {
  wrapper = mount(GarageList, {
    props: { selectedGarage },
    attachTo: document.body,
    global: { plugins: [createPinia(), i18n, vuetify] },
  });
  await flushPromises();
  return wrapper;
}

function items() {
  return wrapper?.findAll("[data-test=garage-list-item]") ?? [];
}

beforeEach(() => {
  // Only intervals and the clock are faked, so promises still resolve on their own
  vi.useFakeTimers({
    now: NOW,
    toFake: ["setInterval", "clearInterval", "Date"],
  });
  i18n.global.locale.value = "de";
  vi.mocked(getGarageHistories).mockResolvedValue(new Map());
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  vi.useRealTimers();
  vi.mocked(getGarages).mockReset();
  vi.mocked(getGarageHistories).mockReset();
  document.body.innerHTML = "";
});

describe("GarageList content", () => {
  test("lists the garages alphabetically by name", async () => {
    // given
    vi.mocked(getGarages).mockResolvedValue([
      createGarage("P8", "Pschorr"),
      createGarage("P1", "Oper"),
      createGarage("P3", "Überseequartier"),
      createGarage("P2", "Altstadt"),
    ]);

    // when
    await mountList();

    // then
    expect(
      items().map((item) => item.get("[data-test=garage-list-name]").text())
    ).toEqual(["Altstadt", "Oper", "Pschorr", "Überseequartier"]);
  });

  test("shows the address of a garage below its name", async () => {
    // given
    vi.mocked(getGarages).mockResolvedValue([
      createGarage("P1", "Oper", { address: "Max-Joseph-Platz 4" }),
    ]);

    // when
    await mountList();

    // then
    expect(items()[0]?.get("[data-test=garage-list-address]").text()).toBe(
      "Max-Joseph-Platz 4"
    );
  });

  test.for([
    {
      case: "with capacity",
      overrides: {},
      freeSpaces: "312 frei",
      occupancy: "22 %",
    },
    {
      case: "without capacity",
      overrides: { capacity: null },
      freeSpaces: "312 frei",
      occupancy: "",
    },
    {
      case: "with outdated counts",
      overrides: {
        freeSpaces: {
          value: 312,
          measuredAt: new Date(NOW.getTime() - 20 * MINUTE),
        },
      },
      freeSpaces: "312 frei",
      occupancy: "Stand veraltet",
    },
    {
      case: "with more free spaces than the garage has",
      overrides: { freeSpaces: { value: 843, measuredAt: NOW } },
      freeSpaces: "?",
      occupancy: "Keine Daten",
    },
    {
      case: "without any counts",
      overrides: { freeSpaces: null, capacity: null },
      freeSpaces: "?",
      occupancy: "Keine Daten",
    },
  ])(
    "describes the occupancy of a garage $case",
    async ({ overrides, freeSpaces, occupancy }) => {
      // given
      vi.mocked(getGarages).mockResolvedValue([
        createGarage("P1", "Oper", overrides),
      ]);

      // when
      await mountList();

      // then
      const item = items()[0];
      expect(item?.get("[data-test=garage-list-free-spaces]").text()).toBe(
        freeSpaces
      );
      // Percentages are separated by a non-breaking space
      expect(
        item
          ?.get("[data-test=garage-list-occupancy]")
          .text()
          .replace(/\s/g, " ")
      ).toBe(occupancy);
    }
  );

  test("names the occupancy for screen readers, which skip the column titles", async () => {
    // given
    vi.mocked(getGarages).mockResolvedValue([
      createGarage("P1", "Oper", { address: "Max-Joseph-Platz 4" }),
    ]);

    // when
    await mountList();

    // then
    const item = items()[0]?.element.cloneNode(true) as HTMLElement;
    item
      .querySelectorAll("[aria-hidden=true]")
      .forEach((hidden) => hidden.remove());
    const texts: string[] = [];
    const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent?.replace(/\s+/g, " ").trim();
      if (text) {
        texts.push(text);
      }
    }
    expect(texts).toEqual([
      "312 frei",
      "Oper",
      "Max-Joseph-Platz 4",
      "22 % belegt",
    ]);
    expect(
      wrapper?.get("[data-test=garage-list-columns]").attributes("aria-hidden")
    ).toBe("true");
  });

  test("shows that the garages are loading", async () => {
    // given
    vi.mocked(getGarages).mockReturnValue(new Promise(() => undefined));

    // when
    await mountList();

    // then
    expect(wrapper?.find("[data-test=garage-list-loading]").exists()).toBe(
      true
    );
    expect(wrapper?.find("[data-test=garage-list-empty]").exists()).toBe(false);
  });

  test.for([
    {
      case: "no garages exist",
      load: () => vi.mocked(getGarages).mockResolvedValue([]),
      text: "Keine Parkhäuser verfügbar.",
    },
    {
      case: "the garages could not be loaded",
      load: () => vi.mocked(getGarages).mockRejectedValue(new Error("down")),
      text: "Die Parkhäuser konnten nicht geladen werden.",
    },
  ])("explains if $case", async ({ load, text }) => {
    // given
    load();

    // when
    await mountList();

    // then
    expect(wrapper?.get("[data-test=garage-list-empty]").text()).toBe(text);
    expect(wrapper?.find("[data-test=garage-list-loading]").exists()).toBe(
      false
    );
  });
});

describe("GarageList trend", () => {
  // One count per minute over the last 35 minutes, the garage gets the given number of cars more every minute
  function history(carsPerMinute: number): GarageHistory {
    const result: GarageHistory = { freeSpaces: [], capacity: [] };
    for (let minutesAgo = 35; minutesAgo >= 0; minutesAgo--) {
      const measuredAt = new Date(NOW.getTime() - minutesAgo * MINUTE);
      result.freeSpaces.push({
        value: 200 + carsPerMinute * minutesAgo,
        measuredAt,
      });
      result.capacity.push({ value: 400, measuredAt });
    }
    return result;
  }

  function spokenOccupancies() {
    return items().map((item) =>
      item.get(".occupancy .d-sr-only").text().replace(/\s/g, " ")
    );
  }

  test("shows the trend of the garages that change", async () => {
    // given
    vi.mocked(getGarages).mockResolvedValue([
      createGarage("P1", "A"),
      createGarage("P2", "B"),
      createGarage("P3", "C"),
      createGarage("P4", "D"),
      createGarage("P5", "E"),
      createGarage("P6", "F"),
    ]);
    vi.mocked(getGarageHistories).mockResolvedValue(
      new Map([
        ["P1", history(2)],
        ["P2", history(1)],
        ["P3", history(0)],
        ["P4", history(-1)],
        ["P5", history(-2)],
      ])
    );

    // when
    await mountList();

    // then
    expect(spokenOccupancies()).toEqual([
      "22 % belegt, Füllt sich schnell",
      "22 % belegt, Füllt sich",
      "22 % belegt",
      "22 % belegt, Leert sich",
      "22 % belegt, Leert sich schnell",
      "22 % belegt",
    ]);
    expect(
      items().map((item) => item.find("[data-test=garage-list-trend]").exists())
    ).toEqual([true, true, false, true, true, false]);
    expect(getGarageHistories).toHaveBeenCalledExactlyOnceWith(
      new Date(NOW.getTime() - 50 * MINUTE)
    );
  });

  test("shows no trend for a garage with implausible counts", async () => {
    // given
    vi.mocked(getGarages).mockResolvedValue([
      createGarage("P1", "Oper", {
        freeSpaces: { value: 843, measuredAt: NOW },
      }),
    ]);
    vi.mocked(getGarageHistories).mockResolvedValue(
      new Map([["P1", history(2)]])
    );

    // when
    await mountList();

    // then
    expect(wrapper?.find("[data-test=garage-list-trend]").exists()).toBe(false);
  });

  test("keeps the list if the histories cannot be loaded", async () => {
    // given
    vi.mocked(getGarages).mockResolvedValue([createGarage("P1", "Oper")]);
    vi.mocked(getGarageHistories).mockRejectedValue(new Error("down"));

    // when
    await mountList();

    // then
    expect(spokenOccupancies()).toEqual(["22 % belegt"]);
  });

  test("loads the histories again with every refresh while the list is shown", async () => {
    // given
    vi.mocked(getGarages).mockImplementation(async () => [
      createGarage("P1", "Oper"),
    ]);
    await mountList();

    // when
    vi.advanceTimersByTime(MINUTE);
    await flushPromises();
    const whileShown = vi.mocked(getGarageHistories).mock.calls.length;
    wrapper?.unmount();
    wrapper = undefined;
    vi.advanceTimersByTime(MINUTE);
    await flushPromises();

    // then
    expect(whileShown).toBe(2);
    expect(getGarageHistories).toHaveBeenCalledTimes(2);
  });
});

describe("GarageList interaction", () => {
  test("selects a garage on click", async () => {
    // given
    const oper = createGarage("P1", "Oper");
    vi.mocked(getGarages).mockResolvedValue([oper]);
    await mountList();

    // when
    await items()[0]?.trigger("click");

    // then
    expect(wrapper?.emitted("select")).toEqual([[oper]]);
  });

  test("moves the focus to the list", async () => {
    // given
    vi.mocked(getGarages).mockResolvedValue([createGarage("P1", "Oper")]);

    // when
    await mountList();

    // then
    expect(document.activeElement).toBe(wrapper?.element);
  });

  test("closes on Escape", async () => {
    // given
    vi.mocked(getGarages).mockResolvedValue([createGarage("P1", "Oper")]);
    await mountList();

    // when
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

    // then
    expect(wrapper?.emitted("close")).toHaveLength(1);
  });

  test("highlights the selected garage", async () => {
    // given
    const oper = createGarage("P1", "Oper");
    vi.mocked(getGarages).mockResolvedValue([
      oper,
      createGarage("P8", "Pschorr"),
    ]);

    // when
    await mountList(oper);

    // then
    expect(items().map((item) => item.attributes("aria-current"))).toEqual([
      "true",
      "false",
    ]);
  });

  test("leaves Escape to the details of the selected garage", async () => {
    // given
    const oper = createGarage("P1", "Oper");
    vi.mocked(getGarages).mockResolvedValue([oper]);
    await mountList(oper);

    // when
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

    // then
    expect(wrapper?.emitted("close")).toBeUndefined();
  });
});

describe("GarageList busy hint", () => {
  test("suggests Park and Ride and public transport if the garages are nearly full", async () => {
    // given
    vi.mocked(getGarages).mockResolvedValue([
      createGarage("P1", "Oper", {
        freeSpaces: { value: 10, measuredAt: NOW },
      }),
      createGarage("P8", "Pschorr", {
        freeSpaces: { value: 20, measuredAt: NOW },
      }),
    ]);

    // when
    await mountList();

    // then
    const hint = wrapper?.get("[data-test=garage-list-busy]");
    expect(hint?.text()).toContain("Innenstadt stark ausgelastet");
    expect(
      hint
        ?.findAll("a")
        .map((link) => [link.attributes("href"), link.attributes("target")])
    ).toEqual([
      [
        "https://www.mvv-muenchen.de/netz-plaene-medien/informationen-zu-bahnhoefen/parkplatzangebot-park-ride-p-r",
        "_blank",
      ],
      ["https://www.mvg.de/verbindungen.html", "_blank"],
    ]);
  });

  test("closes the hint and moves the focus to the list", async () => {
    // given
    vi.mocked(getGarages).mockResolvedValue([
      createGarage("P1", "Oper", {
        freeSpaces: { value: 10, measuredAt: NOW },
      }),
    ]);
    await mountList();

    // when
    await wrapper
      ?.get("[data-test=garage-list-busy-close-btn]")
      .trigger("click");

    // then
    expect(wrapper?.find("[data-test=garage-list-busy]").exists()).toBe(false);
    expect(document.activeElement).toBe(wrapper?.element);
  });

  test("does not show the hint while enough spaces are free", async () => {
    // given
    vi.mocked(getGarages).mockResolvedValue([
      createGarage("P1", "Oper", {
        freeSpaces: { value: 40, measuredAt: NOW },
      }),
      createGarage("P8", "Pschorr", {
        freeSpaces: { value: 40, measuredAt: NOW },
      }),
    ]);

    // when
    await mountList();

    // then
    expect(wrapper?.find("[data-test=garage-list-busy]").exists()).toBe(false);
  });
});
