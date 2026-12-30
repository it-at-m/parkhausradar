import type { GarageTrend } from "@/util/garageTrend";

import {
  mdiChevronDoubleDown,
  mdiChevronDoubleUp,
  mdiTrendingDown,
  mdiTrendingNeutral,
  mdiTrendingUp,
} from "@mdi/js";
import { useI18n } from "vue-i18n";

export interface TrendDescription {
  icon: string;
  label: string;
}

/**
 * Icon and text of a trend, the same in the list and the details
 */
export function useTrendDescription() {
  const { t } = useI18n();

  return (trend: GarageTrend): TrendDescription => {
    switch (trend) {
      case "fillingFast":
        return {
          icon: mdiChevronDoubleUp,
          label: t("common.trend.fillingFast"),
        };
      case "filling":
        return { icon: mdiTrendingUp, label: t("common.trend.filling") };
      case "steady":
        return { icon: mdiTrendingNeutral, label: t("common.trend.steady") };
      case "emptying":
        return { icon: mdiTrendingDown, label: t("common.trend.emptying") };
      case "emptyingFast":
        return {
          icon: mdiChevronDoubleDown,
          label: t("common.trend.emptyingFast"),
        };
    }
  };
}
