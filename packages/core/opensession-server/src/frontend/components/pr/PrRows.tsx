import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { prScale } from "../../lib/prs.stylex";
import { focusStyles } from "../../ui/focus-styles";
import {
  color,
  controlHeight,
  corner,
  leading,
  media,
  motion,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { avatarUrl, type Provider } from "../../lib/provider";
import { reviewerVerdict } from "../../lib/review-lines";
import type { PrFile, PrReviewer } from "../../lib/types";
import { IconCheck, IconClock, IconFile, IconMessage, IconX } from "../icons";
import { ListRow } from "../../ui/list-row";

export function ReviewerRow({
  reviewer,
  provider,
}: {
  reviewer: PrReviewer;
  provider: Provider;
}) {
  const src = reviewer.isTeam ? null : avatarUrl(reviewer.login, provider, 40);
  // Offline or rate-limited avatars fall back to the initial, not a broken image.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const meta = reviewerStateMeta(reviewer.state);
  const tone =
    meta.tone === "green"
      ? styles.green
      : meta.tone === "red"
        ? styles.red
        : meta.tone === "yellow"
          ? styles.yellow
          : styles.faint;
  return (
    <div {...stylex.props(styles.reviewer)}>
      {src && failedSrc !== src ? (
        <img
          {...stylex.props(styles.avatar)}
          src={src}
          alt=""
          loading="lazy"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <span {...stylex.props(styles.avatar, styles.initial)} aria-hidden>
          {reviewer.login.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span {...stylex.props(styles.login)}>{reviewer.login}</span>
      <span {...stylex.props(styles.keep, tone)} title={meta.label}>
        {meta.icon}
      </span>
    </div>
  );
}

export function reviewerStateMeta(state: PrReviewer["state"]) {
  switch (state) {
    case "APPROVED":
      return { ...reviewerVerdict(state), icon: <IconCheck size={20} /> };
    case "CHANGES_REQUESTED":
      return { ...reviewerVerdict(state), icon: <IconX size={20} /> };
    case "COMMENTED":
      return { ...reviewerVerdict(state), icon: <IconMessage size={20} /> };
    default:
      return { ...reviewerVerdict(state), icon: <IconClock size={20} /> };
  }
}

/**
 * One changed file, sized for a narrow column: the file name and its diff
 * counts, with the full path on hover.
 *
 * The directory is deliberately absent. A path truncated to fit a 264px rail
 * leaves every row reading `packages/core/webapp/…`, which is the half that
 * tells you nothing, and the name is what a reviewer scans for. The whole path
 * is a click away, on the file's own diff header.
 */
export function FileRow({
  file,
  onClick,
}: {
  file: PrFile;
  onClick?: () => void;
}) {
  const slash = file.path.lastIndexOf("/");
  const base = slash >= 0 ? file.path.slice(slash + 1) : file.path;
  return (
    <ListRow
      variant="bare"
      {...stylex.props(styles.file, focusStyles.ringInset)}
      onClick={onClick}
      disabled={!onClick}
      title={file.path}
    >
      <IconFile size={20} {...stylex.props(styles.keep, styles.faint)} />
      <span {...stylex.props(styles.fileName)}>{base}</span>
      <span {...stylex.props(styles.counts)}>
        {file.additions > 0 && (
          <span {...stylex.props(styles.green)}>+{file.additions}</span>
        )}
        {file.deletions > 0 && (
          <span {...stylex.props(styles.red)}>−{file.deletions}</span>
        )}
      </span>
    </ListRow>
  );
}

const truncate = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

const styles = stylex.create({
  reviewer: {
    display: "flex",
    alignItems: "center",
    gap: space.s12,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: {
      default: color.transparent,
      ":hover": { default: color.transparent, [media.hover]: color.line },
    },
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: prScale.hoverHalf },
    },
    paddingInline: space.s6,
    paddingBlock: space.s6,
  },
  avatar: {
    width: prScale.reviewerFace,
    height: prScale.reviewerFace,
    borderRadius: radius.pill,
    objectFit: "cover",
  },
  initial: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    backgroundColor: color.page,
    fontSize: text.meta,
    fontWeight: weight.strong,
    color: color.faint,
  },
  login: {
    minWidth: 0,
    flex: 1,
    ...truncate,
    fontSize: text.label,
    lineHeight: leading.label,
    color: color.fg,
  },
  keep: { flexShrink: 0 },
  green: { color: color.green },
  red: { color: color.red },
  yellow: { color: color.yellow },
  faint: { color: color.faint },
  /** A file: ListRow's plain row, centred, a step tighter. */
  file: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    minHeight: { default: null, [media.phone]: controlHeight.touch },
    alignItems: "center",
    gap: space.s8,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s6,
    paddingBlock: space.s4,
    textAlign: "left",
    cursor: { default: null, ":disabled": "default" },
    backgroundColor: {
      default: null,
      ":enabled:hover": { default: null, [media.hover]: color.hover },
    },
    transitionProperty:
      "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionDuration: motion.micro,
    transitionTimingFunction: motion.ease,
  },
  fileName: {
    minWidth: 0,
    flex: 1,
    ...truncate,
    fontSize: text.label,
    color: color.fg,
  },
  counts: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
  },
});
