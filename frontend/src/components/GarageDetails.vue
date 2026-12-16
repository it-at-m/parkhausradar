<template>
  <section
    ref="root"
    class="garage-details"
    :class="xs ? 'mobile' : 'desktop'"
    data-garage-details
    tabindex="-1"
    aria-labelledby="garage-details-title"
  >
    <v-card
      class="card"
      :class="{ dragging: dragOffset !== null }"
      :style="{ transform: `translateY(${dragOffset ?? 0}px)` }"
      :rounded="xs ? 't-xl' : undefined"
      :color="xs ? 'grouped-background' : undefined"
      @pointerdown="startDrag"
      @pointermove="drag"
      @pointerup="endDrag"
      @pointercancel="cancelDrag"
    >
      <div
        v-if="xs"
        class="handle"
      />
      <!-- Scrolls on its own when zoomed in or on short screens, so the actions stay reachable -->
      <div class="content">
        <!-- The handle of the sheet already adds space above the title -->
        <v-card-item :class="{ 'pt-4': xs }">
          <template #prepend>
            <!-- Only repeats the symbol of the markers for sighted users -->
            <v-avatar
              :color="colors.background"
              size="40"
              aria-hidden="true"
            >
              <span
                class="text-title-medium font-weight-semibold"
                :style="{ color: colors.foreground }"
              >
                {{ PARKING_SYMBOL }}
              </span>
            </v-avatar>
          </template>
          <v-card-title
            id="garage-details-title"
            tag="h2"
            class="ma-0 text-wrap text-break"
          >
            {{ garage.name }}
          </v-card-title>
          <v-card-subtitle
            v-if="garage.address"
            data-test="garage-details-address"
            class="d-flex align-center ga-1 opacity-100 text-medium-emphasis text-wrap"
          >
            <v-icon
              :icon="mdiMapMarker"
              size="small"
            />
            {{ garage.address }}
          </v-card-subtitle>
          <template
            v-if="xs"
            #append
          >
            <v-icon-btn
              data-test="garage-details-close-btn"
              :icon="mdiClose"
              :aria-label="t('components.garageDetails.close')"
              :color="innerSurfaceColor"
              variant="flat"
              size="32"
              icon-size="18"
              @click="emit('close')"
            />
          </template>
        </v-card-item>

        <v-card-text class="pt-2">
          <v-sheet
            class="pa-4"
            :color="innerSurfaceColor"
            rounded="lg"
          >
            <template v-if="garage.freeSpaces">
              <!-- Wraps on narrow screens, so the trend moves below instead of squeezing the free spaces -->
              <div class="d-flex flex-wrap align-center gc-4 gr-2">
                <p class="d-flex align-baseline ga-2 text-no-wrap">
                  <span
                    class="free-spaces text-display-small font-weight-medium"
                    data-test="garage-details-free-spaces"
                  >
                    {{ garage.freeSpaces.value }}
                  </span>
                  <span class="text-body-large text-medium-emphasis">
                    {{
                      garage.capacity
                        ? t("components.garageDetails.ofCapacityFree", {
                            capacity: garage.capacity.value,
                          })
                        : t("components.garageDetails.free")
                    }}
                  </span>
                </p>
                <!-- Neutral instead of a status color, which already tells how full the garage is -->
                <p
                  v-if="trendText"
                  class="ms-auto text-end text-no-wrap"
                  data-test="garage-details-trend"
                >
                  <span
                    class="d-flex align-center justify-end ga-1 text-body-medium font-weight-medium"
                    aria-hidden="true"
                  >
                    <v-icon
                      :icon="trendText.icon"
                      size="18"
                    />
                    {{ trendText.direction }}
                  </span>
                  <span
                    class="d-block text-body-small text-medium-emphasis"
                    aria-hidden="true"
                  >
                    {{ trendText.change }}
                  </span>
                  <span class="d-sr-only">{{ trendText.spoken }}</span>
                </p>
              </div>
              <v-progress-linear
                v-if="occupancy !== null"
                class="my-3"
                data-test="garage-details-occupancy"
                :model-value="Math.round(occupancy * 100)"
                :color="colors.background"
                :aria-label="t('components.garageDetails.occupancy')"
                height="8"
                rounded
              />
              <div
                class="meta d-flex justify-space-between ga-4 text-body-small text-medium-emphasis"
                :class="{ 'mt-3': occupancy === null }"
              >
                <span v-if="occupancy !== null">
                  {{
                    t("components.garageDetails.occupied", {
                      percent: toPercentString(occupancy, locale),
                    })
                  }}
                </span>
                <span class="ms-auto">
                  {{
                    t("components.garageDetails.updated", {
                      time: toRelativeTimeString(
                        garage.freeSpaces.measuredAt,
                        now,
                        locale
                      ),
                    })
                  }}
                </span>
              </div>
            </template>
            <p
              v-else
              class="text-body-large text-medium-emphasis"
            >
              {{ t("components.garageDetails.noData") }}
            </p>
          </v-sheet>

          <v-defaults-provider :defaults="ACTION_BUTTON_DEFAULTS">
            <div class="d-flex ga-2 mt-3">
              <!-- Opens the remembered app directly, otherwise lets users choose one -->
              <v-btn
                ref="routeButton"
                class="flex-grow-1"
                data-test="garage-details-route-btn"
                :href="routeUrl"
                :target="routeUrl ? '_blank' : undefined"
                rel="noopener noreferrer"
                :prepend-icon="mdiDirections"
                :text="t('components.garageDetails.route')"
                :aria-label="
                  routeUrl
                    ? `${t('components.garageDetails.route')} ${t('common.opensInNewTab')}`
                    : undefined
                "
                color="primary"
                @click="showRoute"
              />
              <!-- Components instead of the v-tooltip directive, which gives every tooltip the same id.
                 Icon buttons grow beyond the button height at default density. -->
              <v-tooltip
                v-if="garage.operatorUrl"
                :text="t('components.garageDetails.operatorWebsite')"
                location="top"
              >
                <template #activator="{ props: tooltipProps }">
                  <v-btn
                    v-bind="tooltipProps"
                    data-test="garage-details-operator-link"
                    :href="garage.operatorUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    :icon="mdiWeb"
                    :aria-label="`${t('components.garageDetails.operatorWebsite')} ${t('common.opensInNewTab')}`"
                    :color="innerSurfaceColor"
                    density="comfortable"
                  />
                </template>
              </v-tooltip>
              <v-tooltip
                :text="t('components.garageDetails.share')"
                location="top"
              >
                <template #activator="{ props: tooltipProps }">
                  <v-btn
                    v-bind="tooltipProps"
                    data-test="garage-details-share-btn"
                    :icon="mdiShareVariant"
                    :aria-label="t('components.garageDetails.share')"
                    :color="innerSurfaceColor"
                    density="comfortable"
                    @click="share"
                  />
                </template>
              </v-tooltip>
            </div>
          </v-defaults-provider>
        </v-card-text>
      </div>
      <garage-route-dialog
        v-model="routeDialogShown"
        :garage="garage"
      />
    </v-card>
  </section>
</template>

<script setup lang="ts">
import type { Garage } from "@/types/Garage";
import type { ComponentPublicInstance } from "vue";

import {
  mdiClose,
  mdiDirections,
  mdiMapMarker,
  mdiShareVariant,
  mdiTrendingDown,
  mdiTrendingUp,
  mdiWeb,
} from "@mdi/js";
import { useEventListener, useIntervalFn, useNow } from "@vueuse/core";
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useDisplay } from "vuetify";

import GarageRouteDialog from "@/components/GarageRouteDialog.vue";
import { useGarageTrend } from "@/composables/useGarageTrend";
import { useQueryState } from "@/composables/useQueryState";
import {
  GARAGE_STATUS_COLORS,
  PARKING_SYMBOL,
  STATUS_INDICATORS,
} from "@/constants";
import { useSettingsStore } from "@/stores/settings";
import { useSnackbarStore } from "@/stores/snackbar";
import {
  toPercentString,
  toRelativeTimeString,
  toSignedNumberString,
} from "@/util/formatter";
import { getGarageLink } from "@/util/garageLink";
import { getGarageStatus, getOccupancy } from "@/util/garageStatus";
import { TREND_MINUTES } from "@/util/garageTrend";
import { getRouteUrl } from "@/util/mapApps";
import { isOverlayOpen } from "@/util/overlay";

const props = defineProps<{
  garage: Garage;
}>();

const emit = defineEmits<{
  close: [];
}>();

const ACTION_BUTTON_DEFAULTS = {
  VBtn: { variant: "flat", size: "large", rounded: "lg" },
};

// Distance the sheet has to be dragged down on mobile to close it
const CLOSE_DRAG_DISTANCE = 80;
// Movement below this distance still counts as a click, e.g. on the close button
const DRAG_START_DISTANCE = 6;

const { t, locale } = useI18n();
const { xs } = useDisplay();
// Relative times are shown in minutes, refreshing twice a minute keeps them accurate enough
const now = useNow({
  scheduler: (callback) => useIntervalFn(callback, 30_000),
});
const root = useTemplateRef("root");
const routeButton = useTemplateRef<ComponentPublicInstance>("routeButton");

const occupancy = computed(() => getOccupancy(props.garage));
// The sheet has the gray background of the full screen pages, its boxes stand out in the surface color
const innerSurfaceColor = computed(() =>
  xs.value ? "surface" : "surface-light"
);
const colors = computed(
  () => GARAGE_STATUS_COLORS[getGarageStatus(props.garage, now.value)]
);
const trend = useGarageTrend(
  () => props.garage,
  () => now.value
);
const trendText = computed(() => {
  if (!trend.value) {
    return null;
  }
  const filling = trend.value.direction === "filling";
  const { spaces } = trend.value;
  const minutes = TREND_MINUTES;
  return {
    icon: filling ? mdiTrendingUp : mdiTrendingDown,
    direction: filling
      ? t("components.garageDetails.trend.filling")
      : t("components.garageDetails.trend.emptying"),
    change: t("components.garageDetails.trend.change", {
      change: toSignedNumberString(filling ? spaces : -spaces, locale.value),
      minutes,
    }),
    spoken: filling
      ? t("components.garageDetails.trend.fillingSpoken", { spaces, minutes })
      : t("components.garageDetails.trend.emptyingSpoken", { spaces, minutes }),
  };
});

const settingsStore = useSettingsStore();
const snackbarStore = useSnackbarStore();
const query = useQueryState();
// Kept in the address, so the back button closes the dialog before the details
const routeDialogShown = computed({
  get: () => query.get("dialog") === "route",
  set: (shown) => query.change({ dialog: shown ? "route" : undefined }),
});

const routeUrl = computed(() =>
  settingsStore.mapAppPreference === "ask"
    ? undefined
    : getRouteUrl(settingsStore.mapAppPreference, props.garage)
);

function showRoute() {
  if (!routeUrl.value) {
    routeDialogShown.value = true;
  }
}

// Like Vuetify does for an activator, which would also open the dialog for a remembered map app
watch(routeDialogShown, async (shown) => {
  if (!shown) {
    await nextTick();
    (routeButton.value?.$el as HTMLElement | undefined)?.focus({
      preventScroll: true,
    });
  }
});

async function share() {
  const url = getGarageLink(props.garage.pNumber);
  try {
    if (navigator.share) {
      await navigator.share({ title: props.garage.name, url });
    } else {
      await navigator.clipboard.writeText(url);
      snackbarStore.push({
        text: t("components.garageDetails.linkCopied"),
        color: STATUS_INDICATORS.SUCCESS,
      });
    }
  } catch (error) {
    // Closing the share sheet without choosing a target is no error
    if (error instanceof DOMException && error.name === "AbortError") {
      return;
    }
    snackbarStore.push({
      text: t("components.garageDetails.shareError"),
      color: STATUS_INDICATORS.ERROR,
    });
  }
}

const dragOffset = ref<number | null>(null);
let dragStartY: number | null = null;

function startDrag(event: PointerEvent) {
  if (xs.value) {
    dragStartY = event.clientY;
  }
}

function drag(event: PointerEvent) {
  if (dragStartY === null) {
    return;
  }
  const distance = event.clientY - dragStartY;
  if (dragOffset.value === null && distance < DRAG_START_DISTANCE) {
    return;
  }
  if (dragOffset.value === null) {
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }
  dragOffset.value = Math.max(0, distance);
}

function endDrag() {
  if (dragOffset.value !== null && dragOffset.value >= CLOSE_DRAG_DISTANCE) {
    emit("close");
  }
  cancelDrag();
}

function cancelDrag() {
  dragStartY = null;
  dragOffset.value = null;
}

useEventListener(document, "keydown", (event: KeyboardEvent) => {
  if (event.key === "Escape" && !isOverlayOpen()) {
    emit("close");
  }
});

// Moves keyboard users to the details
onMounted(() => root.value?.focus({ preventScroll: true }));
</script>

<style scoped>
.garage-details {
  display: flex;
  flex-direction: column;
  min-height: 0;
  outline: none;
}

.garage-details.mobile {
  position: fixed;
  z-index: 4;
  right: 0;
  bottom: 0;
  left: 0;
  max-height: 100%;
}

.card {
  display: flex;
  flex-direction: column;
  min-height: 0;
  transition: transform 150ms var(--standard-easing);
}

.content {
  min-height: 0;
  overflow-y: auto;
}

.mobile .card {
  touch-action: none;
}

.card.dragging {
  transition: none;
}

.handle {
  width: 36px;
  height: 4px;
  margin: 8px auto 0;
  border-radius: 2px;
  background: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}

/* The marker colors are too light or too dark as text on one of the surfaces */
.free-spaces {
  color: v-bind("colors.textLight");
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.v-theme--dark .free-spaces {
  color: v-bind("colors.textDark");
}

.meta {
  letter-spacing: 0;
}

@media (prefers-reduced-motion: reduce) {
  .card {
    transition: none;
  }
}
</style>
