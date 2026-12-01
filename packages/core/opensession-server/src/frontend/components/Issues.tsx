import * as stylex from "@stylexjs/stylex";
import { issuesScale } from "../lib/pages.stylex";
import {
  color,
  controlHeight,
  geometry,
  leading,
  media,
  space,
  stroke,
  text,
  tracking,
  weight,
} from "../ui/tokens.stylex";
import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { UnifiedSession } from "../lib/types";
import {
  fetchOpenIssues,
  relativeTime,
  startIssueSession,
  type OpenIssue,
} from "../lib/api";
import { compactAge, dateGroup, personLabel } from "../lib/pr-rows";
import { renderPrCommentMarkdown } from "../lib/markdown";
import {
  PR_GROUP_LABEL,
  PR_LIST,
  LIST_PAGE_SCROLL,
  PR_PAGE_COLUMN,
  PR_PAGE_PADDING,
  PR_ROW,
  PR_SECTION_LABEL,
} from "../lib/pr-list-classes";
import { Button } from "../ui/button";
import { useIsPhone } from "../hooks/useIsPhone";
import { ResponsiveDialog } from "../ui/sheet";
import { toast } from "../ui/toast";
import { Menu, MenuLabel } from "../ui/menu";
import { Badge } from "../ui/badge";
import { ListRow } from "../ui/list-row";
import { ExpandingSearch } from "./ExpandingSearch";
import { EmptyState, LoadingState } from "../ui/state";
import { cn } from "../ui/cn";
import { MarkdownBody } from "./MarkdownBody";
import { useCurrentUser } from "./UserPicker";
import { UserAvatar } from "./UserAvatar";
import { RepoTile, repoLabel } from "./RepoTile";
import { IconIssue, IconRepo, IconX } from "./icons";

interface Props {
  sessions: UnifiedSession[];
  onOpenSession: (id: string) => void;
  /** The pane's top bar, where this page's controls go. */
  topbarActionsEl?: HTMLElement | null;
}

const POLL_MS = 60_000;

/** What the row says about the issue's session, if anything. */
function sessionState(
  issue: OpenIssue,
  session: UnifiedSession | undefined,
  starting: boolean,
): { label: string; tone: "accent" | "dim" } | null {
  if (session?.isRunning) return { label: "Running", tone: "accent" };
  if (session) return { label: "Session", tone: "dim" };
  if (starting || issue.assigned) return { label: "Starting", tone: "dim" };
  return null;
}

export function Issues({ sessions, onOpenSession, topbarActionsEl }: Props) {
  const currentUser = useCurrentUser();
  const isPhone = useIsPhone();
  const [issues, setIssues] = useState<OpenIssue[] | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [repo, setRepo] = useState("all");
  const [preview, setPreview] = useState<OpenIssue | null>(null);
  // Sessions asked for from this page whose row has not caught up yet.
  const [started, setStarted] = useState<Set<string>>(() => new Set());
  const [starting, setStarting] = useState(false);

  const load = React.useCallback(() => {
    return fetchOpenIssues()
      .then((rows) => {
        setIssues(rows);
        setError(false);
      })
      .catch(() => setError(true));
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  const sessionById = useMemo(
    () => new Map(sessions.map((s) => [s.id, s])),
    [sessions],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (issues || []).filter((issue) => {
      if (repo !== "all" && issue.repo !== repo) return false;
      if (!needle) return true;
      return [
        issue.title,
        `#${issue.number}`,
        issue.author,
        issue.repo,
        ...issue.labels,
      ]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [issues, query, repo]);

  const groups = useMemo(() => {
    const byDay = new Map<string, OpenIssue[]>();
    for (const issue of filtered) {
      const label = dateGroup(issue.updatedAt);
      byDay.set(label, [...(byDay.get(label) || []), issue]);
    }
    return [...byDay.entries()];
  }, [filtered]);

  const repoOptions = [
    ...new Set((issues || []).map((issue) => issue.repo)),
  ].sort();

  async function start(issue: OpenIssue) {
    if (starting) return;
    setStarting(true);
    // No `finally`: the React Compiler does not lower one yet.
    const outcome = await startIssueSession({
      repo: issue.repo,
      number: issue.number,
      user: currentUser,
    }).then(
      () => null,
      // ApiError from the request helper, or a network failure.
      (e: Error) => e.message || "Couldn't start the session",
    );
    setStarting(false);
    if (outcome) {
      toast(outcome);
      return;
    }
    setStarted((prev) => new Set(prev).add(issue.sessionId));
    toast("Session started");
    // The label lands on GitHub a moment later; pick it up.
    setTimeout(() => void load(), 3000);
  }

  // Search beside the page name, the repo scope trailing: the same row the
  // pull request list puts in the top bar.
  const actions = (
    <>
      <ExpandingSearch
        label="Search issues"
        query={query}
        onQueryChange={setQuery}
      />

      {repoOptions.length > 1 && (
        <div {...stylex.props(styles.issuesRow)}>
          <Menu.Root>
            <Menu.Trigger
              render={
                <Button variant="ghost" icon={<IconRepo size={20} />} caret>
                  <span {...stylex.props(styles.issuesText)}>
                    {repo === "all" ? "All repos" : repoLabel(repo)}
                  </span>
                </Button>
              }
            />
            <Menu.Popup align="end">
              <Menu.RadioGroup
                value={repo}
                onValueChange={(value) => setRepo(String(value))}
              >
                <Menu.RadioItem value="all" closeOnClick>
                  <span {...stylex.props(styles.issuesIcon)} />
                  <MenuLabel>All repos</MenuLabel>
                  <Menu.Check on={repo === "all"} />
                </Menu.RadioItem>
                {repoOptions.map((name) => (
                  <Menu.RadioItem key={name} value={name} closeOnClick>
                    <RepoTile name={name} size={18} />
                    <MenuLabel>{repoLabel(name)}</MenuLabel>
                    <Menu.Check on={repo === name} />
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
            </Menu.Popup>
          </Menu.Root>
        </div>
      )}
    </>
  );

  const previewSession = preview
    ? sessionById.get(preview.sessionId)
    : undefined;
  const previewStarting = preview ? started.has(preview.sessionId) : false;

  return (
    <div data-page-scroll className={LIST_PAGE_SCROLL}>
      {topbarActionsEl && !isPhone
        ? createPortal(actions, topbarActionsEl)
        : null}
      <div className={cn(PR_PAGE_COLUMN, PR_PAGE_PADDING)}>
        {/* The phone's bar has no actions slot, and a pane without a bar has
            none either: the controls sit above the list instead. */}
        {(!topbarActionsEl || isPhone) && (
          <div {...stylex.props(styles.issuesRow2)}>{actions}</div>
        )}
        {issues === null ? (
          error ? (
            <EmptyState
              title="Couldn't load issues"
              action={
                <Button size="sm" onClick={() => void load()}>
                  Try again
                </Button>
              }
            >
              Check the GitHub App connection for this workspace.
            </EmptyState>
          ) : (
            <LoadingState>Loading issues…</LoadingState>
          )
        ) : groups.length === 0 ? (
          <EmptyState
            placement={EMPTY_PLACEMENT[query ? "searched" : "all"]}
            icon={<IconIssue size={22} />}
            title={query ? "No matching issues" : "No open issues"}
          >
            {query
              ? "Try another search or filter."
              : "Open issues from the registered repos appear here."}
          </EmptyState>
        ) : (
          <div className={PR_LIST}>
            <section {...stylex.props(styles.issuesBox)}>
              <h2 className={PR_SECTION_LABEL}>
                Open
                <span {...stylex.props(styles.issuesMuted)}>
                  {filtered.length}
                </span>
              </h2>
              {groups.map(([label, rows]) => (
                <div key={label} {...stylex.props(styles.issuesBox2)}>
                  <h3 className={PR_GROUP_LABEL}>
                    {label}
                    <span {...stylex.props(styles.issuesText2)}>
                      {rows.length}
                    </span>
                  </h3>
                  <div>
                    {rows.map((issue) => {
                      const state = sessionState(
                        issue,
                        sessionById.get(issue.sessionId),
                        started.has(issue.sessionId),
                      );
                      return (
                        <ListRow
                          key={`${issue.repo}#${issue.number}`}
                          className={PR_ROW}
                          onClick={() => setPreview(issue)}
                          title={`${repoLabel(issue.repo)} · #${issue.number}`}
                        >
                          <span {...stylex.props(styles.issuesRow3)}>
                            <IconIssue size={20} />
                          </span>
                          {issue.person ? (
                            <UserAvatar
                              name={personLabel(issue.person)}
                              size={20}
                              title={personLabel(issue.person)}
                            />
                          ) : (
                            <RepoTile name={issue.repo} size={20} />
                          )}
                          <span {...stylex.props(styles.issuesRow4)}>
                            <span {...stylex.props(styles.issuesTitle)}>
                              {issue.title}
                            </span>
                            <span {...stylex.props(styles.issuesMeta)}>
                              #{issue.number}
                            </span>
                          </span>
                          <span
                            {...stylex.props(
                              styles.rowState,
                              state ? toneStyles[state.tone] : styles.faint,
                            )}
                          >
                            {state
                              ? state.label
                              : issue.comments > 0
                                ? `${issue.comments} ${issue.comments === 1 ? "comment" : "comments"}`
                                : ""}
                          </span>
                          <span {...stylex.props(styles.issuesMeta2)}>
                            {compactAge(issue.updatedAt)}
                          </span>
                        </ListRow>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>
          </div>
        )}
      </div>

      <ResponsiveDialog
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        phone={isPhone}
        label={preview ? `Issue: ${preview.title}` : "Issue"}
        showPhoneGrabber={false}
        modalXstyle={styles.previewModal}
        sheetXstyle={styles.previewSheet}
      >
        {preview && (
          <>
            <div {...stylex.props(styles.issuesRow5)}>
              <div {...stylex.props(styles.issuesRow6)}>
                <IconIssue
                  size={20}
                  className={stylex.props(styles.previewGlyph).className}
                />
                <span {...stylex.props(styles.issuesText3)}>
                  {repoLabel(preview.repo)}
                </span>
                <span {...stylex.props(styles.issuesMuted2)}>
                  #{preview.number}
                </span>
              </div>
              <Button
                size="lg"
                variant="ghost"
                xstyle={styles.noShrink}
                render={
                  <a href={preview.url} target="_blank" rel="noreferrer" />
                }
              >
                GitHub
              </Button>
              {previewSession ? (
                <Button
                  size="lg"
                  variant="primary"
                  xstyle={styles.noShrink}
                  onClick={() => {
                    onOpenSession(previewSession.id);
                    setPreview(null);
                  }}
                >
                  Open session
                </Button>
              ) : (
                <Button
                  size="lg"
                  variant="primary"
                  xstyle={styles.noShrink}
                  disabled={starting || previewStarting || preview.assigned}
                  onClick={() => void start(preview)}
                >
                  {previewStarting || preview.assigned
                    ? "Starting"
                    : "Start session"}
                </Button>
              )}
              <Button
                size="lg"
                variant="ghost"
                xstyle={styles.noShrink}
                icon={<IconX size={20} />}
                aria-label="Close issue"
                onClick={() => setPreview(null)}
              />
            </div>
            <div {...stylex.props(styles.issuesBox3)}>
              <h2 {...stylex.props(styles.issuesHeading)}>{preview.title}</h2>
              <div {...stylex.props(styles.issuesRow7)}>
                <span {...stylex.props(styles.issuesRow8)}>
                  {preview.person && (
                    <UserAvatar name={personLabel(preview.person)} size={16} />
                  )}
                  {preview.author}
                </span>
                <span
                  {...stylex.props(styles.issuesMuted3)}
                  title={new Date(preview.createdAt).toLocaleString()}
                >
                  opened {relativeTime(preview.createdAt)}
                </span>
                {preview.labels.map((label) => (
                  <Badge key={label}>{label}</Badge>
                ))}
              </div>
              {preview.body ? (
                <MarkdownBody
                  // `markdown`: base-markdown.css styles the body by it.
                  className={cn(
                    "markdown",
                    stylex.props(styles.body).className,
                  )}
                  html={renderPrCommentMarkdown(preview.body)}
                />
              ) : (
                <div {...stylex.props(styles.issuesMuted4)}>
                  No description.
                </div>
              )}
            </div>
          </>
        )}
      </ResponsiveDialog>
    </div>
  );
}

/** No match for a search is an answer in the page; no issues is the page. */
const EMPTY_PLACEMENT = { searched: "block", all: "page" } as const;

const toneStyles = stylex.create({
  accent: { color: color.accent },
  dim: { color: color.dim },
});

const styles = stylex.create({
  rowState: {
    justifySelf: "end",
    display: { default: null, [media.phone]: "none" },
    fontSize: text.meta,
    fontWeight: weight.regular,
  },
  faint: { color: color.faint },
  // A full page on a phone: square, flat, the whole screen.
  previewSheet: {
    top: 0,
    height: geometry.fullHeight,
    maxHeight: "none",
    borderRadius: 0,
    backgroundColor: color.page,
    boxShadow: "none",
  },
  previewModal: {
    height: issuesScale.previewHeight,
    width: issuesScale.previewWidth,
    maxWidth: "none",
    backgroundColor: color.page,
  },
  previewGlyph: { flexShrink: 0, color: color.dim },
  noShrink: { flexShrink: 0 },
  body: { marginTop: space.s20 },
  issuesRow: {
    marginLeft: "auto",
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
  },
  issuesText: {
    maxWidth: issuesScale.repoMax,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  issuesIcon: {
    width: geometry.countBadgePhone,
    height: geometry.countBadgePhone,
    flexShrink: 0,
  },
  issuesRow2: {
    marginBottom: space.s16,
    display: "flex",
    minHeight: controlHeight.touch,
    alignItems: "center",
    gap: space.s8,
  },
  issuesBox: {
    marginBottom: space.s32,
  },
  issuesMuted: {
    fontSize: text.label,
    fontWeight: weight.medium,
    color: color.faint,
  },
  issuesBox2: {
    marginBottom: space.s20,
  },
  issuesText2: {
    fontWeight: weight.medium,
  },
  issuesRow3: {
    display: "flex",
    alignItems: "center",
    color: color.green,
  },
  issuesRow4: {
    display: "flex",
    minWidth: 0,
    alignItems: "baseline",
    gap: space.s8,
  },
  issuesTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.itemTitle,
    lineHeight: leading.tight,
    fontWeight: weight.medium,
    color: color.fg,
  },
  issuesMeta: {
    flexShrink: 0,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  issuesMeta2: {
    justifySelf: "flex-end",
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  issuesRow5: {
    display: "flex",
    minHeight: {
      default: geometry.headerSegmentWidth,
      [media.phone]: controlHeight.fab,
    },
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderColor: color.line,
    backgroundColor: color.panel,
    paddingInline: space.s12,
  },
  issuesRow6: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s4,
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  issuesText3: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  issuesMuted2: {
    flexShrink: 0,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  issuesBox3: {
    minHeight: 0,
    flex: 1,
    overflowY: "auto",
    paddingInline: {
      default: space.s24,
      [media.phone]: space.s16,
    },
    paddingBlock: space.s20,
  },
  issuesHeading: {
    margin: 0,
    fontSize: text.sectionTitle,
    fontWeight: weight.title,
    letterSpacing: tracking.tight,
    color: color.fg,
  },
  issuesRow7: {
    marginTop: space.s8,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s12,
    rowGap: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  issuesRow8: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s6,
  },
  issuesMuted3: {
    color: color.faint,
  },
  issuesMuted4: {
    marginTop: space.s20,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
});
