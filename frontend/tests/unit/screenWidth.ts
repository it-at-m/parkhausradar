import { vi } from "vitest";
import { nextTick } from "vue";

// Vuetify reads its breakpoints from matchMedia on resize, jsdom always answers it for a 1024 px wide screen
export async function setScreenWidth(width: number) {
  window.innerWidth = width;
  vi.stubGlobal("matchMedia", (query: string) => {
    const minWidth = /^\(min-width: ([\d.]+)px\)$/.exec(query)?.[1];
    return {
      matches: minWidth !== undefined && width >= Number(minWidth),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
  });
  window.dispatchEvent(new Event("resize"));
  await nextTick();
}
