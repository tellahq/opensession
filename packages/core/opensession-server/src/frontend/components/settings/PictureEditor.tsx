import * as stylex from "@stylexjs/stylex";
import type { CSSProperties, ReactNode } from "react";
import { pickFiles } from "../../lib/file-picker";
import { settingsSize, uploadMarker } from "../../lib/settings.stylex";
import { focusStyles } from "../../ui/focus-styles";
import { ListRow } from "../../ui/list-row";
import { overlayActionMarker } from "../../ui/markers.stylex";
import { OverlayAction } from "../../ui/overlay-action";
import {
  color,
  corner,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../../ui/tokens.stylex";
import { IconArrowUpToLine, IconTrash } from "../icons";

/**
 * A square picture a setting stores (the organization icon, the agent's
 * picture): click to pick a file, an upload hint on hover, and a remove
 * action while a custom one is set. With no `src` it shows `fallback` on
 * `fallbackStyle`.
 */
export function PictureEditor({
  src,
  fallback,
  fallbackStyle,
  noun,
  removable,
  busy,
  large = false,
  onPick,
  onRemove,
  onImageError,
}: {
  src: string | null;
  fallback?: ReactNode;
  fallbackStyle?: CSSProperties;
  /** What the picture is, for its labels: "organization icon". */
  noun: string;
  removable: boolean;
  busy: boolean;
  /** Onboarding's larger tile. */
  large?: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
  onImageError?: () => void;
}) {
  return (
    <div {...stylex.props(overlayActionMarker, styles.editor)}>
      <ListRow
        variant="bare"
        disabled={busy}
        onClick={() =>
          void pickFiles({ multiple: false, accept: "image/*" }).then(
            ([file]) => {
              if (file) onPick(file);
            },
          )
        }
        aria-label={`${removable ? "Change" : "Upload"} ${noun}`}
        xstyle={[
          focusStyles.ring,
          uploadMarker,
          styles.button,
          large ? styles.large : styles.size,
        ]}
        style={src ? undefined : fallbackStyle}
      >
        {src ? (
          <img
            src={src}
            alt=""
            {...stylex.props(styles.image)}
            onError={onImageError}
          />
        ) : (
          fallback
        )}
        <span {...stylex.props(styles.uploadHint)}>
          <IconArrowUpToLine size={20} />
        </span>
      </ListRow>
      {removable && (
        <OverlayAction
          icon={<IconTrash {...stylex.props(styles.removeGlyph)} size={20} />}
          disabled={busy}
          onClick={onRemove}
          aria-label={`Remove ${noun}`}
          title="Remove"
        />
      )}
    </div>
  );
}

const styles = stylex.create({
  editor: {
    position: "relative",
    display: "flex",
    flexShrink: 0,
    flexDirection: "column",
    alignItems: "center",
    gap: space.s6,
  },
  button: {
    lineHeight: leading.title,
    position: "relative",
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radius.lg,
    fontSize: text.sectionTitle,
    fontWeight: weight.strong,
    outlineStyle: "solid",
    outlineWidth: stroke.hairline,
    outlineColor: color.divider,
    pointerEvents: {
      default: null,
      ":disabled": "none",
    },
    ["cornerShape"]: corner.squircle,
  },
  large: {
    width: settingsSize.orgIconOnboarding,
    height: settingsSize.orgIconOnboarding,
  },
  size: {
    width: settingsSize.orgIcon,
    height: settingsSize.orgIcon,
  },
  image: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
  },
  uploadHint: {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    display: "grid",
    placeItems: "center",
    borderRadius: "inherit",
    backgroundColor: tint.black50,
    color: color.onScrim,
    // ui-audit-keep: the upload hint over an avatar that is itself the button.
    opacity: {
      default: 0,
      [stylex.when.ancestor(":hover", uploadMarker)]: {
        default: null,
        [media.hover]: 1,
      },
      [stylex.when.ancestor(":focus-visible", uploadMarker)]: 1,
    },
    transitionProperty: "opacity",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
    ["cornerShape"]: corner.squircle,
  },
  removeGlyph: {
    color: color.red,
  },
});
