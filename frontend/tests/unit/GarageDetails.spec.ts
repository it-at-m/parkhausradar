import type { VueWrapper } from "@vue/test-utils";

import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { nextTick } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { VDialog, VSnackbar } from "vuetify/components";

import type { Garage } from "../../src/types/Garage";

import GarageDetails from "../../src/components/GarageDetails.vue";
import i18n from "../../src/plugins/i18n";
import vuetify from "../../src/plugins/vuetify";
import { useSettingsStore } from "../../src/stores/settings";
import { useSnackbarStore } from "../../src/stores/snackbar";

const NOW = new Date("2026-10-21T12:00:00Z");
const MINUTE = 60_000;
const DESKTOP_WIDTH = 1024;
const MOBILE_WIDTH = 375;

let overlay: VueWrapper | undefined;
let pinia: ReturnType<typeof createPinia>;

function createGarage(overrides: Partial<Garage> = {}): Garage {
  return {
    pNumber: "P1",
    name: "Oper",
    address: "Max-Joseph-Platz 4, München",
    operatorUrl: null,
    prices: null,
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

function mountDetails(garage: Garage) {
  return mount(GarageDetails, {
    props: { garage },
    attachTo: document.body,
    global: {
      // The route dialog is kept in the address
      plugins: [
        pinia,
        createRouter({
          history: createMemoryHistory(),
          routes: [{ path: "/", component: { template: "<div />" } }],
        }),
        i18n,
        vuetify,
      ],
    },
  });
}

// jsdom lacks the viewport API Vuetify uses to position overlays
function stubVisualViewport() {
  vi.stubGlobal("visualViewport", {
    width: DESKTOP_WIDTH,
    height: 768,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
}

// jsdom has neither a share sheet nor a clipboard
function stubNavigator(property: "share" | "clipboard", value: unknown) {
  Object.defineProperty(navigator, property, { value, configurable: true });
}

function routeLink(app: string): HTMLAnchorElement {
  const link = document.querySelector<HTMLAnchorElement>(
    `[data-test=garage-route-${app}-link]`
  );
  if (!link) {
    throw new Error(`No route link for ${app}`);
  }
  return link;
}

function isRouteDialogShown(): boolean {
  return (
    document.querySelector(
      ".v-overlay--active [data-test=garage-route-dialog]"
    ) !== null
  );
}

// jsdom has no PointerEvent, a MouseEvent of the same type carries everything the sheet reads
async function pointer(element: Element, type: string, clientY: number) {
  element.dispatchEvent(new MouseEvent(type, { clientY, bubbles: true }));
  await nextTick();
}

async function setScreenWidth(width: number) {
  window.innerWidth = width;
  window.dispatchEvent(new Event("resize"));
  await nextTick();
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  i18n.global.locale.value = "de";
  pinia = createPinia();
  setActivePinia(pinia);
  // jsdom has no pointer capture, the sheet uses it to keep receiving moves outside of itself
  Element.prototype.setPointerCapture = vi.fn();
});

afterEach(async () => {
  overlay?.unmount();
  overlay = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(navigator, "clipboard");
  localStorage.clear();
  document.body.innerHTML = "";
  await setScreenWidth(DESKTOP_WIDTH);
});

describe("GarageDetails content", () => {
  test("shows name, address and occupancy of the garage", () => {
    // when
    const wrapper = mountDetails(createGarage());

    // then
    expect(wrapper.get("h2").text()).toBe("Oper");
    expect(wrapper.get("[data-test=garage-details-address]").text()).toBe(
      "Max-Joseph-Platz 4, München"
    );
    expect(wrapper.get("[data-test=garage-details-free-spaces]").text()).toBe(
      "312"
    );
    expect(wrapper.text()).toContain("von 400 frei");
    expect(wrapper.text()).toMatch(/22\s%\sbelegt/);
    expect(wrapper.text()).toContain("Stand: vor 2 Min.");
    expect(
      wrapper
        .get("[data-test=garage-details-occupancy]")
        .attributes("aria-valuenow")
    ).toBe("22");
  });

  test("shows the maintained prices with their date", () => {
    // when
    const wrapper = mountDetails(
      createGarage({
        prices: {
          hourlyRate: 4.5,
          dailyMaximum: 32,
          asOf: new Date("2026-12-01T00:00:00Z"),
        },
      })
    );

    // then
    const prices = wrapper.get("[data-test=garage-details-prices]");
    expect(prices.text()).toContain("Preise");
    expect(prices.text()).toContain("Pro Stunde");
    expect(
      wrapper.get("[data-test=garage-details-hourly-rate]").text()
    ).toMatch(/^4,50\s€$/);
    expect(prices.text()).toContain("Tageshöchstsatz");
    expect(
      wrapper.get("[data-test=garage-details-daily-maximum]").text()
    ).toMatch(/^32,00\s€$/);
    expect(wrapper.get("[data-test=garage-details-prices-as-of]").text()).toBe(
      "Stand: 01.12.2026, ohne Gewähr"
    );
  });

  test("leaves out a price that is not maintained", () => {
    // when
    const wrapper = mountDetails(
      createGarage({
        prices: {
          hourlyRate: null,
          dailyMaximum: 25,
          asOf: new Date("2026-12-01T00:00:00Z"),
        },
      })
    );

    // then
    expect(
      wrapper.find("[data-test=garage-details-hourly-rate]").exists()
    ).toBe(false);
    expect(
      wrapper.get("[data-test=garage-details-daily-maximum]").text()
    ).toMatch(/^25,00\s€$/);
  });

  test("leaves out the prices if none are maintained", () => {
    // when
    const wrapper = mountDetails(createGarage());

    // then
    expect(wrapper.find("[data-test=garage-details-prices]").exists()).toBe(
      false
    );
  });

  test("leaves out the address if it is unknown", () => {
    // when
    const wrapper = mountDetails(createGarage({ address: null }));

    // then
    expect(wrapper.find("[data-test=garage-details-address]").exists()).toBe(
      false
    );
  });

  test("links the website of the operator in a new tab", () => {
    // when
    const wrapper = mountDetails(
      createGarage({ operatorUrl: "https://www.operngarage.de/" })
    );

    // then
    const link = wrapper.get("[data-test=garage-details-operator-link]");
    expect(link.attributes("aria-label")).toBe(
      "Website des Betreibers (öffnet in neuem Tab)"
    );
    expect(link.attributes("href")).toBe("https://www.operngarage.de/");
    expect(link.attributes("target")).toBe("_blank");
  });

  test("leaves out the operator website if it is unknown", () => {
    // when
    const wrapper = mountDetails(createGarage());

    // then
    expect(
      wrapper.find("[data-test=garage-details-operator-link]").exists()
    ).toBe(false);
  });

  test("explains missing occupancy data", () => {
    // when
    const wrapper = mountDetails(
      createGarage({ freeSpaces: null, capacity: null })
    );

    // then
    expect(wrapper.text()).toContain("Keine aktuellen Belegungsdaten");
    expect(
      wrapper.find("[data-test=garage-details-free-spaces]").exists()
    ).toBe(false);
  });

  test("shows free spaces without occupancy if the capacity is unknown", () => {
    // when
    const wrapper = mountDetails(createGarage({ capacity: null }));

    // then
    expect(wrapper.get("[data-test=garage-details-free-spaces]").text()).toBe(
      "312"
    );
    expect(wrapper.text()).toMatch(/312\s*frei/);
    expect(wrapper.text()).not.toContain("von");
    expect(wrapper.find("[data-test=garage-details-occupancy]").exists()).toBe(
      false
    );
    expect(wrapper.text()).toContain("Stand: vor 2 Min.");
  });

  test("shows no occupancy if more spaces are free than the garage has", () => {
    // when
    const wrapper = mountDetails(
      createGarage({ freeSpaces: { value: 463, measuredAt: NOW } })
    );

    // then
    expect(wrapper.get("[data-test=garage-details-free-spaces]").text()).toBe(
      "463"
    );
    expect(wrapper.find("[data-test=garage-details-occupancy]").exists()).toBe(
      false
    );
    expect(wrapper.text()).not.toContain("belegt");
  });

  test("keeps the time of the counts up to date", async () => {
    // given
    const wrapper = mountDetails(createGarage());

    // when
    await vi.advanceTimersByTimeAsync(3 * MINUTE);

    // then
    expect(wrapper.text()).toContain("Stand: vor 5 Min.");
  });
});

describe("GarageDetails closing", () => {
  test.for([
    {
      trigger: "the close button",
      width: MOBILE_WIDTH,
      close: (wrapper: ReturnType<typeof mountDetails>) =>
        wrapper.get("[data-test=garage-details-close-btn]").trigger("click"),
    },
    {
      trigger: "Escape",
      width: DESKTOP_WIDTH,
      close: () =>
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
    },
  ])("closes via $trigger", async ({ width, close }) => {
    // given
    await setScreenWidth(width);
    const wrapper = mountDetails(createGarage());

    // when
    await close(wrapper);

    // then
    expect(wrapper.emitted("close")).toHaveLength(1);
  });

  test.for([
    { overlay: "dialog", component: VDialog, closes: false },
    { overlay: "snackbar", component: VSnackbar, closes: true },
  ])(
    "Escape with an open $overlay closes the details: $closes",
    async ({ component, closes }) => {
      // given
      stubVisualViewport();
      overlay = mount(component, {
        props: { modelValue: true },
        slots: { default: "Overlay" },
        attachTo: document.body,
        global: { plugins: [vuetify] },
      });
      await nextTick();
      const wrapper = mountDetails(createGarage());

      // when
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

      // then
      expect(wrapper.emitted("close") !== undefined).toBe(closes);
    }
  );

  test.for([
    { screen: "mobile", width: MOBILE_WIDTH, distance: 120, closes: true },
    { screen: "mobile", width: MOBILE_WIDTH, distance: 40, closes: false },
    { screen: "desktop", width: DESKTOP_WIDTH, distance: 120, closes: false },
  ])(
    "dragging $distance px down on $screen closes the details: $closes",
    async ({ width, distance, closes }) => {
      // given
      await setScreenWidth(width);
      const wrapper = mountDetails(createGarage());
      const card = wrapper.get(".card");

      // when
      await pointer(card.element, "pointerdown", 500);
      await pointer(card.element, "pointermove", 500 + distance);
      await pointer(card.element, "pointerup", 500 + distance);

      // then
      expect(wrapper.emitted("close") !== undefined).toBe(closes);
      expect(card.element.style.transform).toBe("translateY(0px)");
    }
  );
});

describe("GarageDetails focus", () => {
  test("moves the focus to the details when shown", () => {
    // when
    const wrapper = mountDetails(createGarage());

    // then
    expect(document.activeElement).toBe(wrapper.element);
  });
});

describe("GarageDetails route", () => {
  beforeEach(stubVisualViewport);

  async function openRouteDialog(wrapper: ReturnType<typeof mountDetails>) {
    await wrapper.get("[data-test=garage-details-route-btn]").trigger("click");
    await flushPromises();
  }

  // The link would open a new tab, which jsdom cannot
  async function chooseMapApp(app: string) {
    window.addEventListener("click", (event) => event.preventDefault(), {
      once: true,
    });
    routeLink(app).click();
    await flushPromises();
  }

  test("lets users choose the map app, which opens in a new tab", async () => {
    // given
    const wrapper = mountDetails(createGarage());

    // when
    await openRouteDialog(wrapper);

    // then
    expect(isRouteDialogShown()).toBe(true);
    expect(
      ["apple", "google", "osm", "waze"].map((app) => routeLink(app).target)
    ).toEqual(["_blank", "_blank", "_blank", "_blank"]);
  });

  test("names the dialog and makes every map app focusable", async () => {
    // given
    const wrapper = mountDetails(createGarage());

    // when
    await openRouteDialog(wrapper);

    // then
    const dialog = document.querySelector(".v-overlay--active[role=dialog]");
    const titleId = dialog?.getAttribute("aria-labelledby") ?? "";
    expect(document.getElementById(titleId)?.textContent.trim()).toBe(
      "Route zu Oper"
    );
    for (const app of ["apple", "google", "osm", "waze"]) {
      expect(routeLink(app).tabIndex).toBe(0);
      expect(routeLink(app).textContent).toContain("(öffnet in neuem Tab)");
    }
  });

  test("returns the focus to the route button when the dialog closes", async () => {
    // given
    const wrapper = mountDetails(createGarage());
    await openRouteDialog(wrapper);

    // when
    document
      .querySelector<HTMLElement>("[data-test=garage-route-cancel-btn]")
      ?.click();
    await flushPromises();

    // then
    expect(isRouteDialogShown()).toBe(false);
    expect(document.activeElement).toBe(
      wrapper.get("[data-test=garage-details-route-btn]").element
    );
  });

  test("opens the remembered map app directly", async () => {
    // given
    useSettingsStore().mapAppPreference = "waze";
    const wrapper = mountDetails(createGarage());
    const button = wrapper.get("[data-test=garage-details-route-btn]");

    // when
    await button.trigger("click");
    await flushPromises();

    // then
    expect(new URL(button.attributes("href") ?? "").host).toBe("waze.com");
    expect(button.attributes("target")).toBe("_blank");
    expect(button.attributes("aria-label")).toBe("Route (öffnet in neuem Tab)");
    expect(isRouteDialogShown()).toBe(false);
  });

  test("remembers the chosen map app if asked to", async () => {
    // given
    const wrapper = mountDetails(createGarage());
    await openRouteDialog(wrapper);
    document
      .querySelector<HTMLInputElement>(
        "[data-test=garage-route-remember-checkbox] input"
      )
      ?.click();

    // when
    await chooseMapApp("osm");

    // then
    expect(useSettingsStore().mapAppPreference).toBe("osm");
    expect(isRouteDialogShown()).toBe(false);
  });

  test("asks again next time if the chosen map app is not remembered", async () => {
    // given
    const wrapper = mountDetails(createGarage());
    await openRouteDialog(wrapper);

    // when
    await chooseMapApp("osm");

    // then
    expect(useSettingsStore().mapAppPreference).toBe("ask");
    expect(isRouteDialogShown()).toBe(false);
  });
});

describe("GarageDetails sharing", () => {
  function sharedUrl(url: string) {
    const { pathname, searchParams } = new URL(url);
    return { pathname, garage: searchParams.get("garage") };
  }

  test("names the share button, which only shows an icon", () => {
    // when
    const wrapper = mountDetails(createGarage());

    // then
    expect(
      wrapper
        .get("[data-test=garage-details-share-btn]")
        .attributes("aria-label")
    ).toBe("Teilen");
  });

  test("describes each icon button by its own tooltip", () => {
    // when
    const wrapper = mountDetails(
      createGarage({ operatorUrl: "https://www.operngarage.de/" })
    );

    // then
    const describedBy = [
      "garage-details-operator-link",
      "garage-details-share-btn",
    ].map((dataTest) =>
      wrapper.get(`[data-test=${dataTest}]`).attributes("aria-describedby")
    );
    expect(describedBy[0]).toBeTruthy();
    expect(describedBy[1]).toBeTruthy();
    expect(describedBy[0]).not.toBe(describedBy[1]);
  });

  test("shares a link to the garage with the share sheet of the device", async () => {
    // given
    const share = vi.fn().mockResolvedValue(undefined);
    stubNavigator("share", share);
    const wrapper = mountDetails(createGarage());

    // when
    await wrapper.get("[data-test=garage-details-share-btn]").trigger("click");
    await flushPromises();

    // then
    expect(share).toHaveBeenCalledWith({
      title: "Oper",
      url: expect.any(String),
    });
    expect(sharedUrl(share.mock.calls[0]?.[0].url)).toEqual({
      pathname: "/",
      garage: "P1",
    });
  });

  test("copies the link without a share sheet", async () => {
    // given
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubNavigator("clipboard", { writeText });
    const wrapper = mountDetails(createGarage());

    // when
    await wrapper.get("[data-test=garage-details-share-btn]").trigger("click");
    await flushPromises();

    // then
    expect(sharedUrl(writeText.mock.calls[0]?.[0])).toEqual({
      pathname: "/",
      garage: "P1",
    });
    expect(useSnackbarStore().queue.map(({ text }) => text)).toEqual([
      "Link kopiert",
    ]);
  });

  test.for([
    {
      case: "is closed",
      error: new DOMException("", "AbortError"),
      messages: [],
    },
    {
      case: "fails",
      error: new DOMException("", "NotAllowedError"),
      messages: ["Der Link konnte nicht geteilt werden."],
    },
  ])(
    "reports only real errors if sharing $case",
    async ({ error, messages }) => {
      // given
      stubNavigator("share", vi.fn().mockRejectedValue(error));
      const wrapper = mountDetails(createGarage());

      // when
      await wrapper
        .get("[data-test=garage-details-share-btn]")
        .trigger("click");
      await flushPromises();

      // then
      expect(useSnackbarStore().queue.map(({ text }) => text)).toEqual(
        messages
      );
    }
  );
});
