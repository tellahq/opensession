import type { DiagramMedia } from "./diagram-media";
import type {
  ImageRegion,
  RegionHandle,
  ScreenRect,
} from "./image-region-comment";
import type { ImageRegionAnnotation } from "./media-lightbox";

export interface MediaLightboxViewerProps {
  src: string;
  diagram?: DiagramMedia;
  onTapBackdrop: () => void;
  onTapMedia?: () => void;
  onZoomChange: (zoomed: boolean) => void;
  onSwipe?: (direction: -1 | 1) => void;
  onDismiss?: () => void;
  onDragProgress?: (progress: number) => void;
  enterFrom?: -1 | 0 | 1;
  viewTransitionName?: string;
  commentMode?: boolean;
  selection?: ImageRegion | null;
  onSelection?: (region: ImageRegion) => void;
  onSelectionRect?: (rect: ScreenRect | null) => void;
  annotations?: ImageRegionAnnotation[];
  onEditAnnotation?: (annotation: ImageRegionAnnotation) => void;
  onDeleteAnnotation?: (annotation: ImageRegionAnnotation) => void;
}

export const MAX_SCALE = 8;
export const DOUBLE_TAP_SCALE = 2.5;

/** Air between a diagram and its own edge, so the drawing is not flush against
 * the corner of the surface it sits on. */
export const DIAGRAM_PADDING = 16;

/** How far a slow downward drag has to travel before letting go closes. A
 * flick gets there sooner. */
export const DISMISS_DISTANCE = 120;

/** Corners first, then edges: the corner is what the hand reaches for, and on
 *  a short side it is the only handle that fits. `sx`/`sy` are the directions
 *  the handle lies in from the region's middle, which is both where it sits and
 *  which way it steps when the region is too small to hold it. Where each one
 *  sits, its cursor and the mark it draws are styled in MediaLightboxViewer. */
/** A handle drawn on the region's edge (`move` is the region itself). */
export type EdgeHandle = Exclude<RegionHandle, "move">;

export const REGION_HANDLES: {
  id: EdgeHandle;
  /** The side whose length has to be long enough to hold this handle. */
  axis?: "x" | "y";
  sx: -1 | 0 | 1;
  sy: -1 | 0 | 1;
}[] = [
  {
    id: "nw",
    sx: -1,
    sy: -1,
  },
  {
    id: "ne",
    sx: 1,
    sy: -1,
  },
  {
    id: "se",
    sx: 1,
    sy: 1,
  },
  {
    id: "sw",
    sx: -1,
    sy: 1,
  },
  {
    id: "n",
    axis: "x",
    sx: 0,
    sy: -1,
  },
  {
    id: "s",
    axis: "x",
    sx: 0,
    sy: 1,
  },
  {
    id: "w",
    axis: "y",
    sx: -1,
    sy: 0,
  },
  {
    id: "e",
    axis: "y",
    sx: 1,
    sy: 0,
  },
];

/** Touch-sized on a phone, pointer-sized otherwise. */
export const REGION_HANDLE_HIT = { phone: 36, desktop: 24 };
