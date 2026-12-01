import type { Place } from "../lib/new-layout-place";
import { filterForPlace, type FilterState } from "../lib/sidebar-filter";
import { useIsPhone } from "./useIsPhone";

/**
 * The lens the sidebar's session list is queried with. The minibar, shown on
 * desktop only (AppSidebar), pins its Sessions place to your own list.
 */
export function useListFilter(filter: FilterState, place: Place): FilterState {
  const phone = useIsPhone();
  return filterForPlace(filter, phone ? undefined : place);
}
