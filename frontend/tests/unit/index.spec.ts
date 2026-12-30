import type { VueWrapper } from "@vue/test-utils";
import type { Router } from "vue-router";

import { flushPromises, mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { defineComponent } from "vue";
import { createRouter, createWebHistory } from "vue-router";

import type { Garage } from "../../src/types/Garage";

import { getGarages } from "../../src/api/garages-client";
import i18n from "../../src/plugins/i18n";
import vuetify from "../../src/plugins/vuetify";
import IndexRoute from "../../src/routes/index.vue";

vi.mock("../../src/api/garages-client", () => ({
  getGarages: vi.fn(),
  getGarageHistories: vi.fn(async () => new Map()),
  getGarageHistory: vi.fn(async () => ({ freeSpaces: [], capacity: [] })),
}));

const focusMarker = vi.fn();

// MapLibre needs WebGL, the map is replaced by a stand-in that only shows the selected garage
const TheMapStub = defineComponent({
  props: { selectedGarage: { type: Object, default: null } },
  setup(_, { expose }) {
    expose({ focusMarker });
  },
  template: `<div data-test="map">{{ selectedGarage?.name }}</div>`,
});

const OPER: Garage = {
  pNumber: "P1",
  name: "Oper",
  address: null,
  operatorUrl: null,
  location: [11.578, 48.139],
  entrances: [],
  freeSpaces: { value: 312, measuredAt: new Date() },
  capacity: { value: 400, measuredAt: new Date() },
};

const DESKTOP_WIDTH = 1024;
const TABLET_WIDTH = 768;
const MOBILE_WIDTH = 375;

let wrapper: VueWrapper | undefined;
let router: Router;

async function mountIndex(path = "/") {
  // jsdom keeps the history between tests, each test starts without a previous entry of the app
  window.history.replaceState(null, "");
  router = createRouter({
    history: createWebHistory(),
    routes: [{ path: "/", component: IndexRoute }],
  });
  await router.replace(path);
  wrapper = mount(
    { template: "<router-view />" },
    {
      attachTo: document.body,
      global: {
        plugins: [createPinia(), i18n, vuetify, router],
        stubs: { TheMap: TheMapStub },
      },
    }
  );
  await flushPromises();
  return wrapper;
}

// Vuetify reads the screen width on resize
function setScreenWidth(width: number) {
  window.innerWidth = width;
  window.dispatchEvent(new Event("resize"));
}

function toggle() {
  const button = wrapper?.find("[data-test=view-toggle-btn]");
  if (!button) {
    throw new Error("No view toggle");
  }
  return button;
}

// On small screens the list is shown in a dialog outside of the wrapper, which keeps it while fading out
// On larger screens it stays mounted but hidden behind the details
function listShown(): boolean {
  const list = document.querySelector("[data-test=garage-list]");
  return (
    list !== null &&
    !list.classList.contains("behind-details") &&
    !list.closest(".v-overlay:not(.v-overlay--active)")
  );
}

function firstListItem(): HTMLElement {
  const item = document.querySelector<HTMLElement>(
    "[data-test=garage-list-item]"
  );
  if (!item) {
    throw new Error("No garage in the list");
  }
  return item;
}

// Going back is reported by the browser asynchronously, so the test waits for the navigation
async function navigation(trigger: () => unknown) {
  const done = new Promise<void>((resolve) => {
    const remove = router.afterEach(() => {
      remove();
      resolve();
    });
  });
  await trigger();
  await done;
  await flushPromises();
}

beforeAll(() => {
  // Used by the Vuetify dialog of the list on small screens, jsdom does not provide it
  vi.stubGlobal("visualViewport", {
    width: MOBILE_WIDTH,
    height: 812,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});

beforeEach(() => {
  i18n.global.locale.value = "de";
  setScreenWidth(DESKTOP_WIDTH);
  vi.mocked(getGarages).mockResolvedValue([OPER]);
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  vi.mocked(getGarages).mockReset();
  focusMarker.mockReset();
  document.body.innerHTML = "";
});

describe("index page", () => {
  test("names the page and starts keyboard users at its heading", async () => {
    // when
    await mountIndex();

    // then
    const heading = document.querySelector("h1");
    expect(heading?.textContent.trim()).toBe("Parkhausradar");
    expect(document.activeElement).toBe(heading);
    expect(document.title).toBe("Parkhausradar München");
  });

  test("leaves the focus with the details of a linked garage", async () => {
    // when
    await mountIndex("/?garage=P1");

    // then
    expect(
      document.activeElement?.closest("[data-garage-details]")
    ).not.toBeNull();
  });
});

describe("index keyboard order", () => {
  test("reaches the toggle and the settings before the markers of the map", async () => {
    // when
    await mountIndex();

    // then
    const order = [
      "[data-test=view-toggle-btn]",
      "[data-test=settings-open-btn]",
      "[data-test=map]",
    ].map((selector) => document.querySelector(selector));
    expect(order).not.toContain(null);
    for (let index = 1; index < order.length; index++) {
      expect(
        order[index - 1]?.compareDocumentPosition(order[index] as Node)
      ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
  });
});

describe("index view toggle", () => {
  test("switches from the map to the list and back", async () => {
    // given
    await mountIndex();
    // The name stays the same, aria-expanded tells whether the list is shown
    expect(toggle().attributes("aria-label")).toBe(
      "Parkhausradar, Parkhausliste"
    );

    // when
    await toggle().trigger("click");
    await flushPromises();
    const queryWithList = router.currentRoute.value.query;
    const expandedWithList = toggle().attributes("aria-expanded");
    await navigation(() => toggle().trigger("click"));

    // then
    expect(queryWithList).toEqual({ view: "list" });
    expect(expandedWithList).toBe("true");
    expect(router.currentRoute.value.query).toEqual({});
    expect(toggle().attributes("aria-expanded")).toBe("false");
    expect(listShown()).toBe(false);
  });

  test("closes the list by going back, so the forward button opens it again", async () => {
    // given
    await mountIndex();
    await toggle().trigger("click");
    await flushPromises();
    await navigation(() => toggle().trigger("click"));

    // when
    await navigation(() => router.forward());

    // then
    expect(listShown()).toBe(true);
  });

  test("returns to the map with the back button", async () => {
    // given
    await mountIndex();
    await toggle().trigger("click");
    await flushPromises();

    // when
    await navigation(() => router.back());

    // then
    expect(listShown()).toBe(false);
  });

  test("shows the list for a link to it", async () => {
    // when
    await mountIndex("/?view=list");

    // then
    expect(listShown()).toBe(true);
  });

  test("returns the focus to the toggle when the list is closed with Escape", async () => {
    // given
    await mountIndex("/?view=list");

    // when
    await navigation(() =>
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
    );

    // then
    expect(listShown()).toBe(false);
    expect(document.activeElement).toBe(toggle().element);
  });
});

describe("index list closing", () => {
  test("closes the list with its back button on small screens", async () => {
    // given
    setScreenWidth(MOBILE_WIDTH);
    await mountIndex();
    await toggle().trigger("click");
    await flushPromises();

    // when
    await navigation(() =>
      document
        .querySelector<HTMLElement>("[data-test=garage-list-back-btn]")
        ?.click()
    );

    // then
    expect(listShown()).toBe(false);
    expect(router.currentRoute.value.query).toEqual({});
    expect(document.activeElement).toBe(toggle().element);
  });

  test("names the full screen list by its title on small screens", async () => {
    // given
    setScreenWidth(MOBILE_WIDTH);
    await mountIndex();

    // when
    await toggle().trigger("click");
    await flushPromises();

    // then
    const dialog = document.querySelector(".v-overlay--active[role=dialog]");
    const titleId = dialog?.getAttribute("aria-labelledby") ?? "";
    expect(document.getElementById(titleId)?.textContent.trim()).toBe(
      "Parkhäuser"
    );
  });
});

describe("index garage selection on small screens", () => {
  beforeEach(() => setScreenWidth(MOBILE_WIDTH));

  test("shows a garage selected in the list on the map with its details", async () => {
    // given
    await mountIndex();
    await navigation(() => toggle().trigger("click"));

    // when
    await navigation(() => firstListItem().click());

    // then
    expect(listShown()).toBe(false);
    expect(router.currentRoute.value.query).toEqual({ garage: "P1" });
    expect(wrapper?.get("[data-test=map]").text()).toBe("Oper");
    expect(wrapper?.get("#garage-details-title").text()).toBe("Oper");
  });

  test("returns from the details to the list with the back button", async () => {
    // given
    await mountIndex();
    await navigation(() => toggle().trigger("click"));
    await navigation(() => firstListItem().click());

    // when
    await navigation(() => router.back());

    // then
    expect(listShown()).toBe(true);
    expect(wrapper?.find("#garage-details-title").exists()).toBe(false);
  });

  test("closes the details when the list is opened", async () => {
    // given
    await mountIndex();
    await navigation(() => toggle().trigger("click"));
    await navigation(() => firstListItem().click());

    // when
    await navigation(() => toggle().trigger("click"));

    // then
    expect(listShown()).toBe(true);
    expect(wrapper?.find("#garage-details-title").exists()).toBe(false);
    expect(wrapper?.get("[data-test=map]").text()).toBe("");
  });

  test("keeps the details when the screen shrinks with the list behind them", async () => {
    // given
    setScreenWidth(DESKTOP_WIDTH);
    await mountIndex("/?view=list&garage=P1");

    // when
    await navigation(() => setScreenWidth(MOBILE_WIDTH));

    // then
    expect(listShown()).toBe(false);
    expect(wrapper?.get("#garage-details-title").text()).toBe("Oper");
    expect(router.currentRoute.value.query).toEqual({ garage: "P1" });
  });
});

describe("index details in the address", () => {
  test("opens the details of a linked garage", async () => {
    // when
    await mountIndex("/?garage=P1");

    // then
    expect(wrapper?.get("[data-test=map]").text()).toBe("Oper");
    expect(wrapper?.get("#garage-details-title").text()).toBe("Oper");
  });

  test("shows only the map for a garage that does not exist", async () => {
    // when
    await mountIndex("/?garage=P99");
    await flushPromises();

    // then
    expect(wrapper?.find("#garage-details-title").exists()).toBe(false);
    expect(router.currentRoute.value.query).toEqual({});
  });

  test("closes the details with the back button", async () => {
    // given
    await mountIndex("/?view=list");
    await navigation(() =>
      wrapper?.get("[data-test=garage-list-item]").trigger("click")
    );

    // when
    await navigation(() => router.back());

    // then
    expect(wrapper?.find("#garage-details-title").exists()).toBe(false);
    expect(listShown()).toBe(true);
  });

  test("closes the route dialog before the details with the back button", async () => {
    // given
    await mountIndex("/?view=list");
    await navigation(() =>
      wrapper?.get("[data-test=garage-list-item]").trigger("click")
    );
    await navigation(() =>
      wrapper?.get("[data-test=garage-details-route-btn]").trigger("click")
    );

    // when
    await navigation(() => router.back());

    // then
    expect(
      document.querySelector(
        ".v-overlay--active [data-test=garage-route-dialog]"
      )
    ).toBeNull();
    expect(wrapper?.get("#garage-details-title").text()).toBe("Oper");
    expect(document.activeElement).toBe(
      wrapper?.get("[data-test=garage-details-route-btn]").element
    );
  });

  test("closing the details goes back instead of adding an entry the back button would reopen", async () => {
    // given
    await mountIndex("/?view=list");
    await navigation(() =>
      wrapper?.get("[data-test=garage-list-item]").trigger("click")
    );
    const entriesWithDetails = window.history.length;

    // when
    await navigation(() => toggle().trigger("click"));

    // then
    expect(router.currentRoute.value.query).toEqual({ view: "list" });
    expect(window.history.length).toBe(entriesWithDetails);
    expect(router.options.history.state.forward).toBe("/?view=list&garage=P1");
  });
});

describe("index focus after closing the details", () => {
  test("returns the focus to the marker if the list is not shown", async () => {
    // given
    await mountIndex("/?garage=P1");
    document.querySelector<HTMLElement>("[data-garage-details]")?.focus();

    // when
    await navigation(() =>
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
    );

    // then
    expect(focusMarker).toHaveBeenCalledWith("P1");
  });
});

describe("index garage selection on larger screens", () => {
  test.each([DESKTOP_WIDTH, TABLET_WIDTH])(
    "replaces the list with the details at a width of %ipx",
    async (width) => {
      // given
      setScreenWidth(width);
      await mountIndex("/?view=list");

      // when
      await navigation(() => firstListItem().click());

      // then
      expect(listShown()).toBe(false);
      expect(router.currentRoute.value.query).toEqual({
        view: "list",
        garage: "P1",
      });
      expect(wrapper?.get("[data-test=map]").text()).toBe("Oper");
      expect(wrapper?.get("#garage-details-title").text()).toBe("Oper");
      expect(
        wrapper?.find("[data-test=garage-details-close-btn]").exists()
      ).toBe(false);
    }
  );

  test("returns from the details to the list with the button in the header", async () => {
    // given
    await mountIndex("/?view=list");
    await navigation(() => firstListItem().click());

    // when
    await navigation(() => toggle().trigger("click"));

    // then
    expect(listShown()).toBe(true);
    expect(wrapper?.find("#garage-details-title").exists()).toBe(false);
    expect(router.currentRoute.value.query).toEqual({ view: "list" });
  });

  test("names the button in the header after its visible app name", async () => {
    // when
    await mountIndex("/?garage=P1");

    // then
    expect(toggle().attributes("aria-label")).toBe(
      "Parkhausradar, Details schließen"
    );
  });

  test("returns from details opened on the map to the map with the button in the header", async () => {
    // given
    await mountIndex("/?garage=P1");

    // when
    await toggle().trigger("click");
    await flushPromises();

    // then
    expect(listShown()).toBe(false);
    expect(wrapper?.find("#garage-details-title").exists()).toBe(false);
    expect(router.currentRoute.value.query).toEqual({});
  });

  test("closes the details before the list on Escape", async () => {
    // given
    await mountIndex("/?view=list");
    await navigation(() =>
      wrapper?.get("[data-test=garage-list-item]").trigger("click")
    );

    // when
    await navigation(() =>
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
    );

    // then
    expect(wrapper?.find("#garage-details-title").exists()).toBe(false);
    expect(listShown()).toBe(true);
    // Keyboard users continue at the garage they selected
    expect(document.activeElement).toBe(
      wrapper?.get("[data-test=garage-list-item]").element
    );
  });
});

describe("index page busy hint", () => {
  const BUSY_OPER: Garage = {
    ...OPER,
    freeSpaces: { value: 10, measuredAt: new Date() },
  };

  function busyHint() {
    return wrapper?.find("[data-test=busy-hint-btn]");
  }

  test("opens the list with the alternatives from the hint on the map", async () => {
    // given
    vi.mocked(getGarages).mockResolvedValue([BUSY_OPER]);
    await mountIndex();
    expect(busyHint()?.attributes("aria-label")).toBe(
      "Innenstadt stark ausgelastet, Alternativen anzeigen"
    );

    // when
    await busyHint()?.trigger("click");
    await flushPromises();

    // then
    expect(router.currentRoute.value.query).toEqual({ view: "list" });
    expect(listShown()).toBe(true);
    expect(busyHint()?.exists()).toBe(false);
    expect(
      document.querySelector("[data-test=garage-list-busy]")
    ).not.toBeNull();
  });

  test("stays hidden on the map once the hint was closed in the list", async () => {
    // given
    vi.mocked(getGarages).mockResolvedValue([BUSY_OPER]);
    await mountIndex("/?view=list");

    // when
    document
      .querySelector<HTMLElement>("[data-test=garage-list-busy-close-btn]")
      ?.click();
    await navigation(() => toggle().trigger("click"));

    // then
    expect(listShown()).toBe(false);
    expect(busyHint()?.exists()).toBe(false);
  });

  test("does not show the hint while enough spaces are free", async () => {
    // when
    await mountIndex();

    // then
    expect(busyHint()?.exists()).toBe(false);
  });
});
