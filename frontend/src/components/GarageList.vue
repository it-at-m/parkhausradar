<template>
  <section
    ref="root"
    class="garage-list"
    :class="xs ? 'mobile' : 'desktop'"
    data-test="garage-list"
    tabindex="-1"
    aria-labelledby="garage-list-title"
  >
    <v-card
      class="card d-flex flex-column"
      :rounded="xs ? 0 : undefined"
      :color="xs ? 'grouped-background' : undefined"
      :flat="xs"
    >
      <div :class="{ 'px-4 pt-4': xs }">
        <app-name-button
          v-if="xs"
          data-test="garage-list-back-btn"
          :icon="mdiArrowLeft"
          variant="text"
          :aria-label="t('components.garageList.close')"
          @click="emit('close')"
        />
        <h2
          id="garage-list-title"
          class="d-sr-only"
        >
          {{ t("components.garageList.title") }}
        </h2>
      </div>
      <!-- A box like the ones in the details and the settings, as the red markers already show how full it is -->
      <v-sheet
        v-if="cityCenterBusy && !busyHintStore.dismissed"
        data-test="garage-list-busy"
        class="flex-0-0 overflow-hidden"
        :class="xs ? 'mt-4 mx-4' : 'mt-2 mx-2 mb-4'"
        :color="xs ? 'surface' : 'surface-light'"
        rounded="lg"
      >
        <div :class="xs ? 'pa-4' : 'px-3 py-3'">
          <div class="d-flex align-center ga-2">
            <p class="flex-grow-1 text-title-small">
              {{ t("components.garageList.busy.title") }}
            </p>
            <!-- Pulled into the padding, so the icon lines up with the icons of the links below -->
            <v-icon-btn
              data-test="garage-list-busy-close-btn"
              class="my-n2 me-n2"
              :icon="mdiClose"
              :aria-label="t('components.garageList.busy.close')"
              variant="text"
              size="32"
              icon-size="18"
              @click="dismissBusyHint"
            />
          </div>
          <p class="mt-1 text-body-medium text-medium-emphasis">
            {{ t("components.garageList.busy.text") }}
          </p>
        </div>
        <v-list-item
          v-for="link in busyLinks"
          :key="link.name"
          class="border-t"
          :class="{ 'px-3': !xs }"
          :data-test="`garage-list-busy-${link.name}`"
          :href="link.url"
          target="_blank"
          rel="noopener noreferrer"
          :title="link.text"
          lines="one"
        >
          <template #append>
            <v-icon
              class="text-medium-emphasis"
              :icon="mdiOpenInNew"
              size="small"
            />
            <span class="d-sr-only">{{ t("common.opensInNewTab") }}</span>
          </template>
        </v-list-item>
      </v-sheet>
      <div
        v-if="sortedGarages.length"
        class="d-flex align-end text-label-large text-medium-emphasis mb-2"
        :class="xs ? 'mt-4 mx-4 px-4' : 'px-5'"
        data-test="garage-list-columns"
        aria-hidden="true"
      >
        <span class="free-spaces-column me-3 text-center">{{
          t("components.garageList.columns.freeSpaces")
        }}</span>
        <span class="flex-grow-1">{{
          t("components.garageList.columns.garage")
        }}</span>
        <span class="ms-3">{{
          t("components.garageList.columns.occupancy")
        }}</span>
      </div>
      <!-- On small screens the garages form one group like the pages on iOS -->
      <v-sheet
        v-if="sortedGarages.length"
        class="garages"
        :class="xs ? 'mx-4 mb-4' : 'px-2 pb-3'"
        :rounded="xs ? 'lg' : 0"
      >
        <ul class="list">
          <li
            v-for="(garage, index) in sortedGarages"
            :key="garage.pNumber"
            :class="{ 'border-t': xs && index > 0 }"
          >
            <v-list-item
              tag="button"
              type="button"
              class="w-100 text-start"
              :class="{ 'px-3': !xs }"
              data-test="garage-list-item"
              :data-p-number="garage.pNumber"
              :active="garage.pNumber === selectedGarage?.pNumber"
              :aria-current="garage.pNumber === selectedGarage?.pNumber"
              :rounded="xs ? 0 : 'lg'"
              min-height="56"
              @click="emit('select', garage)"
            >
              <template #prepend>
                <v-chip
                  class="free-spaces justify-center me-3 font-weight-medium"
                  data-test="garage-list-free-spaces"
                  :color="getStatusColors(garage).background"
                  :style="{ color: getStatusColors(garage).foreground }"
                  variant="flat"
                  density="comfortable"
                >
                  {{
                    getFreeSpaces(garage)
                      ? t("components.garageList.free", {
                          free: getFreeSpaces(garage)?.value,
                        })
                      : UNKNOWN_FREE_SPACES
                  }}
                </v-chip>
              </template>
              <template #title>
                <span
                  class="d-block text-title-small text-wrap"
                  data-test="garage-list-name"
                >
                  {{ garage.name }}
                </span>
              </template>
              <template
                v-if="garage.address"
                #subtitle
              >
                <span data-test="garage-list-address">{{
                  garage.address
                }}</span>
              </template>
              <template #append>
                <span
                  class="occupancy d-flex align-center justify-end ga-1 ms-3 text-body-medium text-medium-emphasis text-no-wrap"
                >
                  <v-icon
                    v-if="getTrend(garage)"
                    data-test="garage-list-trend"
                    :icon="getTrend(garage)?.icon"
                    size="18"
                  />
                  <span
                    class="occupancy-value text-end"
                    data-test="garage-list-occupancy"
                    aria-hidden="true"
                    >{{ describeOccupancy(garage).visible }}</span
                  >
                  <span class="d-sr-only">{{
                    describeOccupancy(garage).spoken
                  }}</span>
                </span>
              </template>
            </v-list-item>
          </li>
        </ul>
      </v-sheet>
      <v-progress-linear
        v-else-if="!loaded && !error"
        data-test="garage-list-loading"
        class="mx-4 my-6 flex-grow-0"
        :aria-label="t('components.garageList.loading')"
        indeterminate
        rounded
      />
      <p
        v-else
        data-test="garage-list-empty"
        class="px-4 pb-4 text-body-large text-medium-emphasis"
      >
        {{
          error === "load"
            ? t("components.garageList.loadError")
            : t("components.garageList.empty")
        }}
      </p>
    </v-card>
  </section>
</template>

<script setup lang="ts">
import type { TrendDescription } from "@/composables/useTrendDescription";
import type { Garage } from "@/types/Garage";

import { mdiArrowLeft, mdiClose, mdiOpenInNew } from "@mdi/js";
import { useEventListener, useIntervalFn, useNow } from "@vueuse/core";
import { computed, onMounted, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import { useDisplay } from "vuetify";

import AppNameButton from "@/components/AppNameButton.vue";
import { useCityCenterBusy } from "@/composables/useCityCenterBusy";
import { useGarages } from "@/composables/useGarages";
import { useGarageTrends } from "@/composables/useGarageTrends";
import { useTrendDescription } from "@/composables/useTrendDescription";
import { GARAGE_STATUS_COLORS, UNKNOWN_FREE_SPACES } from "@/constants";
import { useBusyHintStore } from "@/stores/busyHint";
import { toPercentString } from "@/util/formatter";
import {
  getFreeSpaces,
  getGarageStatus,
  getOccupancy,
  isGarageDataOutdated,
} from "@/util/garageStatus";
import { isOverlayOpen } from "@/util/overlay";

const PARK_AND_RIDE_URL =
  "https://www.mvv-muenchen.de/netz-plaene-medien/informationen-zu-bahnhoefen/parkplatzangebot-park-ride-p-r";
const MVG_JOURNEY_PLANNER_URL = "https://www.mvg.de/verbindungen.html";

const props = defineProps<{
  selectedGarage: Garage | null;
}>();

const emit = defineEmits<{
  select: [garage: Garage];
  close: [];
}>();

const { t, locale } = useI18n();
const { xs } = useDisplay();
const { garages, error, loaded } = useGarages();
// Free spaces turn gray once their counts are outdated
const now = useNow({
  scheduler: (callback) => useIntervalFn(callback, 30_000),
});
const trends = useGarageTrends(
  () => garages.value,
  () => now.value
);
const describeTrend = useTrendDescription();
const root = useTemplateRef("root");
const busyLinks = computed(() => [
  {
    name: "park-and-ride",
    url: PARK_AND_RIDE_URL,
    text: t("components.garageList.busy.parkAndRide"),
  },
  {
    name: "mvg",
    url: MVG_JOURNEY_PLANNER_URL,
    text: t("components.garageList.busy.mvg"),
  },
]);
const busyHintStore = useBusyHintStore();
const cityCenterBusy = useCityCenterBusy();

const sortedGarages = computed(() => {
  const collator = new Intl.Collator(locale.value);
  return [...garages.value].sort((a, b) => collator.compare(a.name, b.name));
});

function getStatusColors(garage: Garage) {
  return GARAGE_STATUS_COLORS[getGarageStatus(garage, now.value)];
}

// Garages that hardly change get no trend, so the others stand out
function getTrend(garage: Garage): TrendDescription | null {
  const trend = trends.value.get(garage.pNumber);
  if (
    !trend ||
    trend === "steady" ||
    getGarageStatus(garage, now.value) === "unknown"
  ) {
    return null;
  }
  return describeTrend(trend);
}

function describeOccupancy(garage: Garage): {
  visible: string;
  spoken: string;
} {
  if (!getFreeSpaces(garage)) {
    const text = t("components.garageList.noData");
    return { visible: text, spoken: text };
  }
  // Tells the outdated counts apart without relying on the gray color alone
  if (isGarageDataOutdated(garage, now.value)) {
    const text = t("components.garageList.outdated");
    return { visible: text, spoken: text };
  }
  const occupancy = getOccupancy(garage);
  if (occupancy === null) {
    return { visible: "", spoken: "" };
  }
  const percent = toPercentString(occupancy, locale.value);
  const occupied = t("components.garageList.occupied", { percent });
  const trend = getTrend(garage);
  return {
    visible: percent,
    spoken: trend ? `${occupied}, ${trend.label}` : occupied,
  };
}

// The button disappears with the hint, keyboard users continue at the list
function dismissBusyHint() {
  busyHintStore.dismissed = true;
  root.value?.focus({ preventScroll: true });
}

// Open details are closed first
useEventListener(document, "keydown", (event: KeyboardEvent) => {
  if (event.key === "Escape" && !isOverlayOpen() && !props.selectedGarage) {
    emit("close");
  }
});

function focusGarage(pNumber: string) {
  root.value
    ?.querySelector<HTMLElement>(`[data-p-number="${pNumber}"]`)
    ?.focus({ preventScroll: true });
}

defineExpose({ focusGarage });

// Moves keyboard users to the list
onMounted(() => root.value?.focus({ preventScroll: true }));
</script>

<style scoped>
.garage-list {
  display: flex;
  flex-direction: column;
  min-height: 0;
  outline: none;
}

.garage-list.mobile {
  height: 100%;
}

.card {
  flex: 1 1 auto;
  min-height: 0;
}

/* Only the garages scroll, the title stays visible */
.garages {
  overflow-y: auto;
}

.list {
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Wide enough for four digits, so the names of all garages start at the same position. Only grows with larger
   text spacing, which would otherwise cut off the count. */
.free-spaces {
  min-width: 80px;
  font-variant-numeric: tabular-nums;
}

.free-spaces-column {
  min-width: 80px;
}

.occupancy {
  letter-spacing: 0;
  font-variant-numeric: tabular-nums;
}

/* Wide enough for two digits, so the trends of most garages line up */
.occupancy-value {
  min-width: 4ch;
}
</style>
