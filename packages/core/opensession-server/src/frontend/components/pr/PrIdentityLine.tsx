import * as stylex from "@stylexjs/stylex";
import type { PrStatusMark } from "../../lib/pr-status";
import { prScale } from "../../lib/prs.stylex";
import { SELECTABLE } from "../../ui/dialog-styles";
import { sx } from "../../ui/sx";
import {
  color,
  corner,
  font,
  radius,
  space,
  text,
  weight,
} from "../../ui/tokens.stylex";
import type { Provider } from "../../lib/provider";
import type { PrDetails } from "../../lib/types";
import { DiffStat } from "../DiffStat";
import { UserAvatar } from "../UserAvatar";
import { CopyTextButton } from "./CopyTextButton";
import { PrStateIcon } from "./PrStateIcon";

const STATE_LABEL = {
  OPEN: "Open",
  MERGED: "Merged",
  CLOSED: "Closed",
} as const;

/**
 * The facts GitHub puts under a pull request's title, on one wrapping line:
 * state, who wants to merge it, which branch lands where, and its size.
 */
export function PrIdentityLine({
  pr,
  provider,
  statusMark,
  showSize = true,
}: {
  pr: PrDetails;
  provider: Provider;
  statusMark: PrStatusMark;
  /** Leave the size out where the tab row already carries it. */
  showSize?: boolean;
}) {
  const fileCount = pr.changedFiles || pr.files?.length || 0;
  return (
    <div {...sx(styles.line, SELECTABLE)}>
      <span
        {...stylex.props(styles.state, statusMark.wash, statusMark.ink)}
        title={statusMark.label}
      >
        <PrStateIcon state={pr.state} isDraft={pr.isDraft} />
        {pr.isDraft && pr.state === "OPEN" ? "Draft" : STATE_LABEL[pr.state]}
      </span>
      {pr.author && (
        <span {...stylex.props(styles.group, styles.dim)}>
          <UserAvatar
            name={pr.author}
            login={provider.key === "github" ? pr.author : null}
            size={20}
            edge={false}
          />
          <span {...stylex.props(styles.author)}>{pr.author}</span>
          {pr.state === "MERGED" ? "merged into" : "wants to merge into"}
        </span>
      )}
      {pr.headRefName && pr.baseRefName && (
        <span {...stylex.props(styles.group)}>
          <BranchChip name={pr.baseRefName} />
          <span {...stylex.props(styles.faint)}>from</span>
          <BranchChip name={pr.headRefName} copyable />
        </span>
      )}
      {showSize && (
        <span {...stylex.props(styles.size)}>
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
        </span>
      )}
    </div>
  );
}

function BranchChip({ name, copyable }: { name: string; copyable?: boolean }) {
  return (
    <span {...stylex.props(styles.branch)}>
      <span {...stylex.props(styles.branchName, !copyable && styles.branchPad)}>
        {name}
      </span>
      {copyable && <CopyTextButton text={name} label="Copy branch name" />}
    </span>
  );
}

const styles = stylex.create({
  /** Supporting copy, selectable (`SELECTABLE`). */
  line: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s12,
    rowGap: space.s8,
    fontSize: text.label,
    fontWeight: weight.regular,
  },
  state: {
    display: "flex",
    height: prScale.stateChip,
    alignItems: "center",
    gap: space.s6,
    borderRadius: radius.capsule,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s10,
    fontWeight: weight.medium,
  },
  group: { display: "flex", minWidth: 0, alignItems: "center", gap: space.s6 },
  dim: { color: color.dim },
  faint: { color: color.faint },
  tabular: { fontVariantNumeric: "tabular-nums" },
  author: { fontWeight: weight.medium, color: color.fg },
  size: { display: "flex", alignItems: "center", gap: space.s8 },
  branch: {
    display: "inline-flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s2,
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.control,
    paddingBlock: space.s2,
    paddingLeft: space.s8,
    paddingRight: space.s2,
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.link,
  },
  branchName: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  branchPad: { paddingRight: space.s6 },
});
