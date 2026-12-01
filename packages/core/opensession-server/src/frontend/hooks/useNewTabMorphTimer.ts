import type { Dispatch, SetStateAction } from "react";
import { useEffect, useRef } from "react";
import type { NewTabMorphOrigin } from "../lib/session-tabs-types";
import { duration } from "../ui/motion";

interface NewTabMorph {
  id: string;
  origin: NewTabMorphOrigin;
}

export function useNewTabMorphTimer(
  setNewTabMorph: Dispatch<SetStateAction<NewTabMorph | null>>,
) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const clearNewTabMorphTimer = () => {
    if (timer.current) clearTimeout(timer.current);
  };
  // Outlasts the opening tab's growth (empty-tab-morph), which starts when
  // the tab mounts while this state names it.
  const startNewTabMorphTimer = (id: string) => {
    timer.current = setTimeout(
      () => {
        setNewTabMorph((current) => (current?.id === id ? null : current));
        timer.current = undefined;
      },
      duration.large * 1000 + 40,
    );
  };

  return { clearNewTabMorphTimer, startNewTabMorphTimer };
}
