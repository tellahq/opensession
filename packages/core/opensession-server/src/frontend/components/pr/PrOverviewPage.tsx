import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { a11y } from "../../ui/visually-hidden";
import type { PrStatusMark } from "../../lib/pr-status";
import { prScale } from "../../lib/prs.stylex";
import { SELECTABLE } from "../../ui/dialog-styles";
import { appBodyMarker } from "../../ui/markers.stylex";
import { sx } from "../../ui/sx";
import {
  color,
  corner,
  font,
  geometry,
  leading,
  media,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import type { Provider } from "../../lib/provider";
import type {
  PrComment,
  PrDetails,
  SessionWalkthrough,
  WSClientMessage,
} from "../../lib/types";
import { DiffStat } from "../DiffStat";
import { IconArrowRight } from "../icons";
import { PrIdentityLine } from "./PrIdentityLine";
import { SelectionToSession } from "../SelectionToSession";
import { UserAvatar } from "../UserAvatar";
import { WalkthroughCard } from "../WalkthroughCard";
import { PrStateIcon } from "./PrStateIcon";
import { ConversationView } from "./PrViews";

interface Props {
  compactToolbar: boolean;
  sessionId: string;
  provider: Provider;
  pr: PrDetails;
  send?: (message: WSClientMessage) => void;
  railStacked: boolean;
  rail: ReactNode;
  /** The merge box, leading the conversation while the rail sits beside it. */
  mergeBox?: ReactNode;
  statusMark: PrStatusMark;
  hideWideOverviewRail: boolean;
  walkthrough?: SessionWalkthrough;
  bodyHtml: string;
  comments: PrComment[];
  markdownRepo?: string;
  onAddToInput?: (text: string) => void;
}

/** The conversation and metadata page of a pull request review. */
export function PrOverviewPage({
  compactToolbar,
  sessionId,
  provider,
  pr,
  send,
  railStacked,
  rail,
  mergeBox,
  statusMark,
  hideWideOverviewRail,
  walkthrough,
  bodyHtml,
  comments,
  markdownRepo,
  onAddToInput,
}: Props) {
  return (
    <div {...stylex.props(styles.frame, compactToolbar && styles.frameCompact)}>
      <main
        {...stylex.props(
          styles.main,
          compactToolbar ? styles.mainVisible : styles.mainScroll,
        )}
      >
        <SelectionToSession
          sessionId={sessionId}
          label={`${provider.changeAbbr} #${pr.number}`}
          send={send}
        >
          <div
            {...stylex.props(
              styles.column,
              railStacked ? styles.stacked : styles.beside,
            )}
          >
            <div {...stylex.props(styles.content)}>
              {/* Phone only: the bar above names the PR by number, so the
                  page opens on everything a reviewer checks first. */}
              <PhoneIdentity
                pr={pr}
                provider={provider}
                statusMark={statusMark}
              />
              {/* Desktop: the title as the page's heading, and the facts
                  GitHub puts under it: state, author, branches, size. */}
              <DesktopIdentity
                pr={pr}
                provider={provider}
                statusMark={statusMark}
              />
              {/* Stacked, the status rail leads: whether it is green,
                  approved and mergeable answers more than the description.
                  Beside it, the merge box does that job. */}
              {railStacked ? rail : mergeBox}
              {walkthrough && <WalkthroughCard walkthrough={walkthrough} />}
              <ConversationView
                descriptionHtml={bodyHtml}
                comments={comments}
                provider={provider}
                repo={markdownRepo}
                onAddToInput={onAddToInput}
                pr={pr}
              />
            </div>
            {!railStacked && !hideWideOverviewRail && rail}
          </div>
        </SelectionToSession>
      </main>
    </div>
  );
}

const STATE_LABEL = {
  OPEN: "Open",
  MERGED: "Merged",
  CLOSED: "Closed",
} as const;

/**
 * The phone overview's opening block: state and size, the full title, who
 * opened it, and which branch lands where. The desktop identity bar carries
 * the same facts on one line.
 */
function PhoneIdentity({
  pr,
  provider,
  statusMark,
}: {
  pr: PrDetails;
  provider: Provider;
  statusMark: PrStatusMark;
}) {
  const fileCount = pr.changedFiles || pr.files?.length || 0;
  return (
    <header {...stylex.props(styles.phoneIdentity)}>
      <div {...sx(styles.phoneFacts, SELECTABLE)}>
        <span
          {...stylex.props(styles.phoneState, statusMark.wash, statusMark.ink)}
          title={statusMark.label}
        >
          <PrStateIcon state={pr.state} isDraft={pr.isDraft} />
          {pr.isDraft && pr.state === "OPEN" ? "Draft" : STATE_LABEL[pr.state]}
        </span>
        <DiffStat
          files={pr.files ?? []}
          additions={pr.additions}
          deletions={pr.deletions}
        />
        {fileCount > 0 && (
          <span {...stylex.props(styles.dim, styles.tabular)}>
            {fileCount} {fileCount === 1 ? "file" : "files"}
          </span>
        )}
      </div>
      <h1 {...stylex.props(styles.phoneTitle)}>{pr.title}</h1>
      {pr.author && (
        <div {...sx(styles.phoneAuthor, SELECTABLE)}>
          <UserAvatar
            name={pr.author}
            login={provider.key === "github" ? pr.author : null}
            size={20}
            edge={false}
          />
          <span {...stylex.props(styles.truncate)}>{pr.author}</span>
        </div>
      )}
      {/* Its own line, wrapping rather than truncating: a branch name's
          distinguishing part is usually its end. */}
      {pr.headRefName && pr.baseRefName && (
        <p {...stylex.props(styles.branches)}>
          {pr.headRefName}
          <IconArrowRight size={20} {...stylex.props(styles.arrow)} />
          <span {...stylex.props(a11y.visuallyHidden)}> into </span>
          {pr.baseRefName}
        </p>
      )}
    </header>
  );
}

/**
 * The desktop overview's heading block, in GitHub's shape: the title large,
 * then one wrapping line of state, author, branches and size. The toolbar
 * above keeps the same identity on one line for both pages.
 */
function DesktopIdentity({
  pr,
  provider,
  statusMark,
}: {
  pr: PrDetails;
  provider: Provider;
  statusMark: PrStatusMark;
}) {
  return (
    // The new layout's Review top bar carries the title and these facts.
    <header {...stylex.props(styles.desktopIdentity)}>
      <h1 {...stylex.props(styles.desktopTitle)}>
        {pr.title}{" "}
        <a
          {...stylex.props(styles.number)}
          href={pr.url}
          target="_blank"
          rel="noopener"
        >
          #{pr.number}
        </a>
      </h1>
      <PrIdentityLine pr={pr} provider={provider} statusMark={statusMark} />
    </header>
  );
}

/** The new layout's Review top bar carries the title and its facts, and the
 *  page runs to the pane's width. */
// (StyleX compiles `stylex.when.ancestor` only inline, so each key below
// spells out the new-layout condition.)

const styles = stylex.create({
  frame: { display: "flex", minHeight: 0, flex: 1 },
  /** Beside the standing summary card: clear it, and pin the file tree under
   *  the toolbar. */
  frameCompact: {
    marginRight: { default: null, [media.desktop]: prScale.canvasClearance },
    flex: { default: 1, [media.desktop]: "none" },
    "--review-file-tree-gap": { default: null, [media.desktop]: space.s0 },
    "--review-file-tree-top": {
      default: null,
      [media.desktop]: prScale.fileTreeTop,
    },
  },
  main: {
    minWidth: 0,
    flex: 1,
    backgroundColor: color.page,
    paddingBottom: space.s16,
  },
  mainVisible: { overflowY: "visible" },
  mainScroll: { overflowY: "auto" },
  column: {
    marginInline: "auto",
    width: "100%",
    maxWidth: {
      default: prScale.overviewMax,
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "none",
    },
    paddingInline: { default: space.s24, [media.phone]: space.s12 },
    paddingBlock: space.s24,
    display: "flex",
  },
  stacked: { flexDirection: "column", gap: space.s24 },
  beside: { gap: space.s32 },
  content: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
    gap: space.s20,
  },
  /** 10px under the facts and the author; the title sits tight on the
   *  author line under it. */
  phoneIdentity: {
    display: { default: "none", [media.phone]: "flex" },
    flexDirection: "column",
  },
  phoneFacts: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s10,
    rowGap: space.s4,
    marginBottom: space.s10,
    fontSize: text.label,
    fontWeight: weight.regular,
  },
  phoneState: {
    display: "flex",
    height: space.s24,
    alignItems: "center",
    gap: space.s6,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    fontWeight: weight.medium,
  },
  dim: { color: color.dim },
  tabular: { fontVariantNumeric: "tabular-nums" },
  phoneTitle: {
    margin: 0,
    overflowWrap: "break-word",
    fontSize: prScale.phoneTitle,
    fontWeight: weight.strong,
    lineHeight: leading.snug,
    color: color.fg,
  },
  phoneAuthor: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    marginBottom: { default: space.s10, ":last-child": 0 },
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.fg,
  },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  branches: {
    margin: 0,
    wordBreak: "break-all",
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  arrow: {
    marginInline: space.s4,
    display: "inline-block",
    verticalAlign: prScale.arrowDrop,
    color: color.faint,
  },
  desktopIdentity: {
    marginInline: "auto",
    width: "100%",
    maxWidth: geometry.pageNarrow,
    display: {
      default: "flex",
      [media.phone]: "none",
      [stylex.when.ancestor(":is([data-new-layout])", appBodyMarker)]: "none",
    },
    flexDirection: "column",
    gap: space.s12,
    paddingBottom: space.s4,
  },
  desktopTitle: {
    margin: 0,
    overflowWrap: "break-word",
    fontSize: text.pageTitle,
    fontWeight: weight.strong,
    lineHeight: leading.tight,
    color: color.fg,
  },
  number: {
    fontWeight: weight.regular,
    textDecorationLine: "none",
    color: {
      default: color.faint,
      ":hover": { default: color.faint, [media.hover]: color.link },
    },
  },
});
