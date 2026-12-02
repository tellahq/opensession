import { prCheckGroups } from "../../lib/pr-commit-days";
import { checkClass, formatCheckDuration } from "../../lib/pr-status-derive";
import * as stylex from "@stylexjs/stylex";
import { CHECK_TEXT, pulseStyles } from "../../lib/pr-tone-classes";
import { checkRowMarker } from "../../lib/prs.stylex";
import { SELECTABLE } from "../../ui/dialog-styles";
import { focusStyles } from "../../ui/focus-styles";
import { sx } from "../../ui/sx";
import {
  color,
  controlHeight,
  media,
  radius,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import type { PrCheck } from "../../lib/types";
import { Button } from "../../ui/button";
import { Dot } from "../../ui/status";
import { IconArrowUpRight, IconCheck, IconSparkle, IconX } from "../icons";

interface Summary {
  passed: number;
  failed: number;
  pending: number;
  total: number;
  deployments: PrCheck[];
  checks: PrCheck[];
}

/**
 * A pull request's Checks tab: where it stands in one line, then every check
 * under its workflow, failing and running ones first, each linking out to
 * its run.
 */
export function PrChecksPage({
  summary,
  onFixChecks,
}: {
  summary: Summary;
  /** Ask the session's agent to fix the failing checks. */
  onFixChecks?: () => void;
}) {
  const groups = [
    ...(summary.deployments.length
      ? [{ name: "Deployments", checks: summary.deployments }]
      : []),
    ...prCheckGroups(summary.checks).map((group) => ({
      name: group.name || "Other checks",
      checks: group.checks,
    })),
  ];
  const tone =
    summary.failed > 0
      ? "check-failure"
      : summary.pending > 0
        ? "check-pending"
        : "check-success";
  const headline =
    summary.total === 0
      ? "No checks on this pull request"
      : summary.failed > 0
        ? "Some checks were not successful"
        : summary.pending > 0
          ? "Some checks haven't completed yet"
          : "All checks have passed";
  const counts = [
    summary.failed > 0 && `${summary.failed} failing`,
    summary.pending > 0 && `${summary.pending} in progress`,
    summary.passed > 0 && `${summary.passed} successful`,
  ].filter(Boolean);

  return (
    <main {...stylex.props(styles.main)}>
      <div {...stylex.props(styles.column)}>
        <header {...stylex.props(styles.header)}>
          {summary.total > 0 && (
            <span {...stylex.props(styles.badge, CHECK_TEXT[tone])}>
              <StatusGlyph rank={tone} />
            </span>
          )}
          <div {...stylex.props(styles.grow)}>
            <h2 {...stylex.props(styles.headline)}>{headline}</h2>
            {counts.length > 0 && (
              <p {...sx(styles.counts, SELECTABLE)}>{counts.join(", ")}</p>
            )}
          </div>
          {summary.failed > 0 && onFixChecks && (
            <Button
              variant="default"
              icon={<IconSparkle size={20} />}
              onClick={onFixChecks}
            >
              Fix checks
            </Button>
          )}
        </header>
        {groups.map((group) => (
          <section key={group.name} {...stylex.props(styles.group)}>
            <h3 {...sx(styles.groupName, SELECTABLE)}>{group.name}</h3>
            <ul {...stylex.props(styles.list)}>
              {group.checks.map((check, index) => (
                <CheckItem key={`${check.name}:${index}`} check={check} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}

function StatusGlyph({ rank }: { rank: string }) {
  if (rank === "check-success") return <IconCheck size={20} aria-hidden />;
  if (rank === "check-failure") return <IconX size={20} aria-hidden />;
  // A running check breathes, and keeps breathing under reduced motion
  // (`data-pulse`, base-theme.css).
  return rank === "check-pending" ? (
    <span data-pulse {...stylex.props(styles.pulseHost, pulseStyles.live)}>
      <Dot tone="current" />
    </span>
  ) : (
    <Dot tone="current" />
  );
}

const RANK_LABEL = {
  "check-success": "Successful",
  "check-failure": "Failing",
  "check-pending": "In progress",
  "check-neutral": "Skipped",
} as const;

function CheckItem({ check }: { check: PrCheck }) {
  const rank = checkClass(check.status, check.conclusion);
  const duration = formatCheckDuration(check);
  const detail =
    rank === "check-success" && duration
      ? `Successful in ${duration}`
      : RANK_LABEL[rank];
  const row = (
    <>
      <span {...stylex.props(styles.mark, CHECK_TEXT[rank] ?? styles.faint)}>
        <StatusGlyph rank={rank} />
      </span>
      <span {...stylex.props(styles.grow)}>
        <span {...stylex.props(styles.name)}>{check.name}</span>
        <span {...stylex.props(styles.detail)}>{detail}</span>
      </span>
      {check.url && (
        <span {...stylex.props(styles.out)}>
          Details
          <IconArrowUpRight dense size={14} aria-hidden />
        </span>
      )}
    </>
  );
  return (
    <li {...stylex.props(styles.item)}>
      {check.url ? (
        <a
          {...stylex.props(
            styles.row,
            styles.link,
            focusStyles.ringInset,
            checkRowMarker,
          )}
          href={check.url}
          target="_blank"
          rel="noopener"
        >
          {row}
        </a>
      ) : (
        <div {...stylex.props(styles.row)}>{row}</div>
      )}
    </li>
  );
}

const truncate = {
  display: "block",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

const styles = stylex.create({
  main: {
    minHeight: 0,
    flex: 1,
    overflowY: "auto",
    backgroundColor: color.page,
  },
  column: {
    display: "flex",
    width: "100%",
    flexDirection: "column",
    gap: space.s24,
    paddingBlock: space.s24,
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: space.s12,
    paddingInline: space.s24,
  },
  badge: {
    display: "grid",
    width: controlHeight.lg,
    height: controlHeight.lg,
    flexShrink: 0,
    placeItems: "center",
    borderRadius: radius.pill,
    backgroundColor: color.control,
  },
  grow: { minWidth: 0, flex: 1 },
  headline: {
    margin: 0,
    fontSize: text.itemTitle,
    fontWeight: weight.strong,
    color: color.fg,
  },
  counts: {
    margin: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  group: { display: "flex", flexDirection: "column", gap: space.s8 },
  groupName: {
    margin: 0,
    paddingInline: space.s24,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.dim,
  },
  list: {
    margin: 0,
    listStyle: "none",
    overflow: "hidden",
    borderBlockStyle: "solid",
    borderBlockWidth: stroke.hairline,
    borderBlockColor: color.divider,
    padding: 0,
  },
  /** The rule between two checks. */
  item: {
    borderTopStyle: "solid",
    borderTopWidth: { default: stroke.hairline, ":first-child": 0 },
    borderTopColor: color.divider,
  },
  pulseHost: { display: "inline-flex" },
  mark: {
    display: "grid",
    width: space.s20,
    height: space.s20,
    flexShrink: 0,
    placeItems: "center",
  },
  faint: { color: color.faint },
  name: {
    ...truncate,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  detail: {
    ...truncate,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  out: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s2,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: {
      default: color.faint,
      [stylex.when.ancestor(":hover", checkRowMarker)]: color.fg,
    },
  },
  row: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s12,
    paddingInline: space.s24,
    paddingBlock: space.s10,
  },
  link: {
    color: "inherit",
    textDecorationLine: "none",
    backgroundColor: {
      default: null,
      ":hover": { default: null, [media.hover]: color.hover },
    },
  },
});
