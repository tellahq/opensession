import { useEffect, useState } from "react";

import { PANEL_COLUMN_QUERY } from "../lib/breakpoints";

/** Reactive "is the side panel a column beside the conversation?" (rather
 *  than the overlay it becomes from 920px down). */
export function usePanelIsColumn(): boolean {
  const [column, setColumn] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia(PANEL_COLUMN_QUERY).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(PANEL_COLUMN_QUERY);
    const onChange = () => setColumn(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return column;
}
