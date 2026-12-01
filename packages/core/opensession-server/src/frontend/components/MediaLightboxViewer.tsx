import * as stylex from "@stylexjs/stylex";
import { annotationMarker, lightbox } from "../lib/onboarding.stylex";
import {
  REGION_HANDLES,
  type EdgeHandle,
  type MediaLightboxViewerProps,
} from "../lib/media-lightbox-viewer";
import { useMediaZoomGesture } from "../hooks/useMediaZoomGesture";
import { IconPencil, IconTrash } from "./icons";
import { Button } from "../ui/button";
import { focusStyles } from "../ui/focus-styles";
import { ListRow } from "../ui/list-row";
import { Dot } from "../ui/status";
import {
  blur,
  color,
  controlHeight,
  corner,
  media,
  motion,
  radius,
  shadow,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";

/**
 * Pinch, pan, and zoom surface for one image or diagram. The wrapper owns the
 * gesture so pinches starting beside letterboxed media still work. At fit
 * scale, horizontal drags page through the gallery and downward drags dismiss.
 */
export function MediaLightboxViewer({
  src,
  diagram,
  onTapBackdrop,
  onTapMedia,
  onZoomChange,
  onSwipe,
  onDismiss,
  onDragProgress,
  enterFrom = 0,
  viewTransitionName,
  commentMode = false,
  selection,
  onSelection,
  onSelectionRect,
  annotations = [],
  onEditAnnotation,
  onDeleteAnnotation,
}: MediaLightboxViewerProps) {
  const {
    wrapRef,
    imgRef,
    boxRef,
    fit,
    zoomed,
    imageBox,
    openAnnotation,
    setOpenAnnotation,
    shownRegionBox,
    handlesOutside,
    handleHit,
    handleStep,
    onPointerDown,
    onPointerMove,
    onPointerEnd,
    onPointerCancel,
    onMediaLoad,
  } = useMediaZoomGesture({
    src,
    diagram,
    onTapBackdrop,
    onTapMedia,
    onZoomChange,
    onSwipe,
    onDismiss,
    onDragProgress,
    enterFrom,
    commentMode,
    selection,
    onSelection,
    onSelectionRect,
    annotations,
  });

  return (
    <div
      ref={wrapRef}
      {...stylex.props(
        styles.stage,
        commentMode ? styles.crosshair : zoomed ? styles.grab : styles.zoomIn,
      )}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerCancel}
    >
      {diagram ? (
        <div
          ref={boxRef}
          role="img"
          aria-label="Diagram"
          // Its right-click menu (DiagramContextMenu.tsx) finds it by this.
          data-lightbox-diagram=""
          // The same hairline and corner the photo takes, over the well
          // the diagram is drawn on in the transcript: a light-theme
          // chart is near-black ink, which would be unreadable straight
          // on the scrim. The SVG inside fills it (base-global.css, keyed
          // on data-lightbox-diagram: React does not render that markup).
          {...stylex.props(styles.diagram)}
          style={{ width: fit?.w, height: fit?.h, viewTransitionName }}
          // The markup is mermaid's own output, already rendered into the
          // transcript by MarkdownBody; this is the same SVG, resized.
          dangerouslySetInnerHTML={{ __html: diagram.svg }}
        />
      ) : (
        <>
          <img
            ref={imgRef}
            src={src}
            alt=""
            draggable={false}
            // object-contain sizes the box from the decoded picture, so the
            // box before load is not the box after it.
            onLoad={onMediaLoad}
            // The scrim is the page's own colour, frosted, so a screenshot in
            // the same theme has no edge of its own and bleeds into it. The
            // theme's hairline gives it one in both, as the video has.
            // The top of the radius scale, because this is the largest
            // floating surface in the app and a card-sized corner on a
            // screen-sized photo reads as a crop rather than a shape.
            // Anything rounder would leave the scale, and it starts
            // clipping content that sits in a screenshot's own corner.
            {...stylex.props(
              styles.image,
              styles.viewTransition(viewTransitionName),
            )}
          />
          {commentMode && shownRegionBox && imageBox && (
            /* What you chose stays at full brightness and everything else
						   steps back, rather than the selection wearing a coloured wash.
						   One spread shadow paints the whole surround; the wrapper clips
						   it to the picture's own rounded box so it cannot leak over the
						   scrim and the chrome. */
            <div
              {...stylex.props(styles.surroundClip)}
              style={{
                left: imageBox.left,
                top: imageBox.top,
                width: imageBox.width,
                height: imageBox.height,
              }}
              aria-hidden="true"
            >
              <div
                {...stylex.props(styles.surround)}
                style={{
                  left: shownRegionBox.left - imageBox.left,
                  top: shownRegionBox.top - imageBox.top,
                  width: shownRegionBox.width,
                  height: shownRegionBox.height,
                }}
              />
            </div>
          )}
          {imageBox &&
            !zoomed &&
            annotations.map((annotation) => {
              const centerX = annotation.region.x + annotation.region.width / 2;
              const centerY =
                annotation.region.y + annotation.region.height / 2;
              const open = openAnnotation === annotation.id;
              const opensLeft = centerX > 0.62;
              return (
                <div
                  key={annotation.id}
                  {...stylex.props(styles.annotation, annotationMarker)}
                  style={{
                    left: imageBox.left + centerX * imageBox.width,
                    top: imageBox.top + centerY * imageBox.height,
                    transform: "translate(-50%, -50%)",
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                >
                  {/* The pin is the dot; the 40px around it is what the
                      pointer or finger gets. */}
                  <ListRow
                    variant="bare"
                    {...stylex.props(styles.pin, focusStyles.ring)}
                    onClick={() =>
                      setOpenAnnotation(open ? null : annotation.id)
                    }
                    aria-label={`Show annotation: ${annotation.text}`}
                    aria-expanded={open}
                  >
                    <Dot
                      tone="accent"
                      size="badge"
                      className={stylex.props(styles.pinDot).className}
                    />
                  </ListRow>
                  <div
                    {...stylex.props(
                      styles.note,
                      opensLeft ? styles.noteLeft : styles.noteRight,
                      // ui-audit-keep: an annotation's note opens over its pin, which stays visible.
                      open ? styles.noteOpen : styles.noteClosed,
                    )}
                  >
                    <span {...stylex.props(styles.noteText)}>
                      {annotation.text}
                    </span>
                    {onEditAnnotation && (
                      <Button
                        variant="overlay"
                        icon={<IconPencil size={20} />}
                        onClick={() => onEditAnnotation(annotation)}
                        aria-label="Edit annotation"
                      />
                    )}
                    {onDeleteAnnotation && (
                      <Button
                        variant="overlay"
                        icon={<IconTrash size={20} />}
                        onClick={() => onDeleteAnnotation(annotation)}
                        aria-label="Delete annotation"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          {commentMode && shownRegionBox && (
            <div
              // The region is a thing you can take hold of, not a mark:
              // press it to move it, press a handle to resize it.
              // Dragging bare picture still starts a new one.
              data-region-handle="move"
              // A hairline, not a coloured frame: the dimmed surround is
              // what says where the selection is, so the line only has to
              // trace it. The dark hairline under it keeps the white edge
              // legible on a white screenshot.
              {...stylex.props(styles.region, styles.box(shownRegionBox))}
              aria-hidden="true"
            >
              {REGION_HANDLES.filter(
                (handle) =>
                  // An edge handle needs a side long enough to hold one
                  // without crowding the corners it sits between, and
                  // a framed region has no room for one at all.
                  !handlesOutside &&
                  (handle.axis !== "x" || shownRegionBox.width >= 56) &&
                  (handle.axis !== "y" || shownRegionBox.height >= 56),
              )
                .concat(
                  handlesOutside
                    ? REGION_HANDLES.filter((handle) => !handle.axis)
                    : [],
                )
                .map((handle) => (
                  <span
                    key={handle.id}
                    data-region-handle={handle.id}
                    // The mark stays small so it cannot hide a small
                    // region; the square around it is what the finger
                    // gets.
                    {...stylex.props(
                      styles.handle,
                      HANDLE_PLACE[handle.id],
                      styles.handleHit(
                        handleHit,
                        `translate(calc(-50% + ${handle.sx * handleStep}px), calc(-50% + ${handle.sy * handleStep}px))`,
                      ),
                    )}
                  >
                    <span
                      {...stylex.props(
                        styles.mark,
                        handle.axis ? styles.edgeMark : styles.cornerMark,
                        HANDLE_MARK[handle.id],
                      )}
                    />
                  </span>
                ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

const styles = stylex.create({
  stage: {
    position: "relative",
    display: "flex",
    minHeight: 0,
    minWidth: 0,
    flex: 1,
    touchAction: "none",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
    WebkitUserSelect: "none",
    userSelect: "none",
  },
  crosshair: { cursor: "crosshair" },
  grab: { cursor: "grab" },
  zoomIn: { cursor: "zoom-in" },
  diagram: {
    boxSizing: "border-box",
    flexShrink: 0,
    transformOrigin: "0 0",
    borderRadius: radius.xxl,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    backgroundColor: lightbox.diagramCanvas,
    padding: space.s16,
  },
  image: {
    maxHeight: "100%",
    minHeight: 0,
    maxWidth: "100%",
    minWidth: 0,
    transformOrigin: "0 0",
    borderRadius: radius.xxl,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    objectFit: "contain",
  },
  viewTransition: (name: string | undefined) => ({
    viewTransitionName: name ?? null,
  }),
  surroundClip: {
    pointerEvents: "none",
    position: "absolute",
    overflow: "hidden",
    borderRadius: radius.xxl,
    ["cornerShape"]: corner.squircle,
  },
  /** One spread shadow dims everything around the selection. */
  surround: { position: "absolute", boxShadow: lightbox.surround },
  annotation: {
    position: "absolute",
    zIndex: lightbox.pinLayer,
    display: "flex",
    alignItems: "center",
  },
  /** The pin is the dot; the 40px around it is what the pointer or finger
   *  gets. */
  pin: {
    display: "grid",
    width: { default: controlHeight.xl, [media.phone]: controlHeight.touch },
    height: { default: controlHeight.xl, [media.phone]: controlHeight.touch },
    flexShrink: 0,
    cursor: "pointer",
    placeItems: "center",
    borderWidth: 0,
    borderStyle: "none",
    borderRadius: radius.pill,
    backgroundColor: color.transparent,
    padding: space.s0,
  },
  pinDot: {
    boxShadow: lightbox.onMedia,
    transitionProperty: {
      default: "transform, translate, scale, rotate",
      [media.reducedMotion]: "none",
    },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    scale: {
      default: null,
      [stylex.when.ancestor(":focus-within", annotationMarker)]:
        lightbox.pinGrow,
      [stylex.when.ancestor(":hover", annotationMarker)]: {
        default: null,
        [media.hover]: lightbox.pinGrow,
      },
    },
  },
  note: {
    position: "absolute",
    top: "50%",
    display: "flex",
    width: lightbox.noteWidth,
    translate: "0 -50%",
    alignItems: "center",
    gap: space.s4,
    borderRadius: radius.popup,
    ["cornerShape"]: corner.squircle,
    backgroundColor: tint.black70,
    padding: space.s6,
    paddingLeft: space.s12,
    color: color.onScrim,
    boxShadow: shadow.lg,
    WebkitBackdropFilter: blur.xl,
    backdropFilter: blur.xl,
    transitionProperty: {
      default: "opacity, scale",
      [media.reducedMotion]: "none",
    },
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  noteLeft: {
    right: "100%",
    marginRight: space.s4,
    transformOrigin: "right",
  },
  noteRight: {
    left: "100%",
    marginLeft: space.s4,
    transformOrigin: "left",
  },
  noteOpen: { pointerEvents: "auto", scale: "1", opacity: 1 },
  noteClosed: {
    pointerEvents: {
      default: "none",
      [stylex.when.ancestor(":focus-within", annotationMarker)]: "auto",
      [stylex.when.ancestor(":hover", annotationMarker)]: {
        default: null,
        [media.hover]: "auto",
      },
    },
    scale: {
      default: motion.pressScale,
      [stylex.when.ancestor(":focus-within", annotationMarker)]: "1",
      [stylex.when.ancestor(":hover", annotationMarker)]: {
        default: null,
        [media.hover]: "1",
      },
    },
    opacity: {
      default: 0,
      [stylex.when.ancestor(":focus-within", annotationMarker)]: 1,
      [stylex.when.ancestor(":hover", annotationMarker)]: {
        default: null,
        [media.hover]: 1,
      },
    },
  },
  noteText: {
    minWidth: 0,
    flex: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
  },
  /** A hairline, not a coloured frame; the dark ring under it keeps the white
   *  edge legible on a white screenshot. */
  region: {
    position: "absolute",
    cursor: "move",
    touchAction: "none",
    borderRadius: radius.xs,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.onScrim,
    boxShadow: lightbox.regionRing,
  },
  box: (box: { left: number; top: number; width: number; height: number }) => ({
    left: box.left,
    top: box.top,
    width: box.width,
    height: box.height,
  }),
  handle: {
    position: "absolute",
    display: "grid",
    touchAction: "none",
    placeItems: "center",
  },
  handleHit: (size: number, transform: string) => ({
    width: size,
    height: size,
    transform,
  }),
  /** What a handle draws, which is not what it catches: white with a soft
   *  dark halo, since the picture under it may be light or dark. */
  mark: {
    display: "block",
    borderColor: color.onScrim,
    filter: lightbox.dropOnMedia,
  },
  /** A corner is a bracket whose two bars run along the edges it resizes. */
  cornerMark: {
    position: "absolute",
    width: { default: space.s14, [media.phone]: space.s16 },
    height: { default: space.s14, [media.phone]: space.s16 },
    borderStyle: "solid",
    borderWidth: 0,
  },
  /** An edge is a short bar lying along the line it moves. */
  edgeMark: {
    borderRadius: radius.pill,
    backgroundColor: color.onScrim,
  },
});

const handleStyles = stylex.create({
  nw: { left: 0, top: 0, cursor: "nwse-resize" },
  ne: { left: "100%", top: 0, cursor: "nesw-resize" },
  se: { left: "100%", top: "100%", cursor: "nwse-resize" },
  sw: { left: 0, top: "100%", cursor: "nesw-resize" },
  n: { left: "50%", top: 0, cursor: "ns-resize" },
  s: { left: "50%", top: "100%", cursor: "ns-resize" },
  w: { left: 0, top: "50%", cursor: "ew-resize" },
  e: { left: "100%", top: "50%", cursor: "ew-resize" },
});

const markStyles = stylex.create({
  nw: {
    left: "50%",
    top: "50%",
    borderTopLeftRadius: radius.xs,
    borderLeftWidth: lightbox.handleStroke,
    borderTopWidth: lightbox.handleStroke,
  },
  ne: {
    right: "50%",
    top: "50%",
    borderTopRightRadius: radius.xs,
    borderRightWidth: lightbox.handleStroke,
    borderTopWidth: lightbox.handleStroke,
  },
  se: {
    right: "50%",
    bottom: "50%",
    borderBottomRightRadius: radius.xs,
    borderRightWidth: lightbox.handleStroke,
    borderBottomWidth: lightbox.handleStroke,
  },
  sw: {
    left: "50%",
    bottom: "50%",
    borderBottomLeftRadius: radius.xs,
    borderLeftWidth: lightbox.handleStroke,
    borderBottomWidth: lightbox.handleStroke,
  },
  horizontal: { height: lightbox.handleStroke, width: space.s20 },
  vertical: { height: space.s20, width: lightbox.handleStroke },
});

const HANDLE_PLACE: Record<EdgeHandle, stylex.StyleXStyles> = handleStyles;
const HANDLE_MARK: Record<EdgeHandle, stylex.StyleXStyles> = {
  nw: markStyles.nw,
  ne: markStyles.ne,
  se: markStyles.se,
  sw: markStyles.sw,
  n: markStyles.horizontal,
  s: markStyles.horizontal,
  w: markStyles.vertical,
  e: markStyles.vertical,
};
