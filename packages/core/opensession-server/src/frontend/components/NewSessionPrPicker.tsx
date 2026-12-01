import React, { useEffect, useRef, useState } from "react";
import { fetchOpenPrs, type OpenPr } from "../lib/api";
import { matchingPullRequests } from "../lib/new-session-prs";
import { NO_REPO } from "../lib/session-repo";
import * as stylex from "@stylexjs/stylex";
import { picker } from "../lib/composer.stylex";
import { color, space, text, weight } from "../ui/tokens.stylex";
import { RowCheck } from "./composer/RowCheck";
import { Input } from "../ui/input";
import { Menu } from "../ui/menu";
import {
  IconChevronRight,
  IconNewBranch,
  IconPullRequest,
  IconSearch,
} from "./icons";
import { RepoTile, repoLabel } from "./RepoTile";

interface Props {
  repo: string;
  selected: OpenPr | null;
  onSelect: (pullRequest: OpenPr) => void;
  onClear: () => void;
}

/**
 * The new-session composer's PR source picker, a submenu of the footer's
 * overflow menu. The parent owns the selected start point; this component only
 * owns the cached open-PR list and its search.
 */
const styles = stylex.create({
  between: { justifyContent: "space-between" },
  lead: {
    display: "flex",
    flex: "none",
    alignItems: "center",
    gap: space.s8,
    marginInlineEnd: space.s4,
  },
  value: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s4,
    color: color.dim,
  },
  truncate: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  grow: { flexGrow: 1 },
  glyph: { flexShrink: 0, color: color.dim },
  chevron: { flexShrink: 0, color: color.faint },
  popup: { width: picker.prWidth },
  searchRow: { paddingInline: space.s6, paddingBottom: space.s6 },
  search: { position: "relative" },
  searchGlyph: {
    pointerEvents: "none",
    position: "absolute",
    left: space.s10,
    top: "50%",
    transform: "translateY(-50%)",
    color: color.faint,
  },
  searchField: { paddingLeft: space.s40 },
  faint: { color: color.faint },
  /* A pull request's row: tile and tick hang from the top beside its two
     lines, 4px deeper than a plain row and 2px wider apart. The item owns the
     row's own padding and gap, so the room is added on the children. */
  tile: {
    display: "flex",
    alignSelf: "flex-start",
    marginTop: space.s4,
    marginInlineEnd: space.s2,
  },
  lines: {
    display: "flex",
    minWidth: 0,
    flexGrow: 1,
    flexDirection: "column",
    gap: space.s2,
    paddingBlock: space.s4,
    marginInlineEnd: space.s2,
  },
  title: { fontSize: text.label, color: color.fg },
  detail: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.faint,
  },
  selected: { backgroundColor: color.hover },
});

/** One StyleX class string, for a primitive that takes `className`. */
const cx = (...s: stylex.StyleXStyles[]) => stylex.props(...s).className;

export function NewSessionPrPicker({
  repo,
  selected,
  onSelect,
  onClear,
}: Props) {
  const [pullRequests, setPullRequests] = useState<OpenPr[] | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const firstResultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    fetchOpenPrs()
      .then((items) => {
        if (live) setPullRequests(items);
      })
      .catch(() => {
        if (live) setPullRequests([]);
      });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    setQuery("");
  }, [repo]);

  useEffect(() => {
    if (!open || repo === NO_REPO) return;
    let frame = 0;
    let attempts = 0;
    const focusSearch = () => {
      if (searchRef.current) {
        searchRef.current.focus();
        return;
      }
      attempts += 1;
      if (attempts < 5) frame = requestAnimationFrame(focusSearch);
    };
    frame = requestAnimationFrame(focusSearch);
    return () => cancelAnimationFrame(frame);
  }, [open, repo]);

  const matches = matchingPullRequests(pullRequests || [], repo, query);
  const hasRepo = repo !== NO_REPO;

  function choose(pullRequest: OpenPr) {
    onSelect(pullRequest);
    setOpen(false);
  }

  return (
    <Menu.SubmenuRoot
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <Menu.SubmenuTrigger xstyle={[styles.between]}>
        <span {...stylex.props(styles.lead)}>
          <IconPullRequest className={cx(styles.glyph)} size={20} />
          <span>Pull request</span>
        </span>
        <span {...stylex.props(styles.value)}>
          <span {...stylex.props(styles.truncate)}>
            {selected ? `#${selected.number}` : "None"}
          </span>
          <IconChevronRight className={cx(styles.chevron)} size={20} />
        </span>
      </Menu.SubmenuTrigger>
      <Menu.Popup xstyle={[styles.popup]}>
        <Menu.Group>
          <Menu.GroupLabel>Start from</Menu.GroupLabel>
          <Menu.Item onClick={onClear}>
            <IconNewBranch className={cx(styles.glyph)} size={20} />
            <span {...stylex.props(styles.truncate, styles.grow)}>
              New branch
            </span>
            <RowCheck on={!selected} />
          </Menu.Item>
        </Menu.Group>
        <Menu.Separator />
        {hasRepo && (
          <div {...stylex.props(styles.searchRow)}>
            <div {...stylex.props(styles.search)}>
              <IconSearch
                aria-hidden
                size={20}
                className={cx(styles.searchGlyph)}
              />
              <Input
                ref={searchRef}
                type="search"
                enterKeyHint="search"
                aria-label="Search pull requests"
                placeholder="Search pull requests…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    event.stopPropagation();
                    firstResultRef.current?.focus();
                  } else if (
                    event.key === "Enter" &&
                    query.trim() &&
                    matches[0]
                  ) {
                    event.preventDefault();
                    event.stopPropagation();
                    choose(matches[0]);
                  } else if (event.key !== "Escape" && event.key !== "Tab") {
                    event.stopPropagation();
                  }
                }}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                xstyle={styles.searchField}
              />
            </div>
          </div>
        )}
        {pullRequests === null ? (
          <Menu.Item disabled>
            <span {...stylex.props(styles.faint)}>Loading pull requests…</span>
          </Menu.Item>
        ) : !hasRepo ? (
          <Menu.Item disabled>
            <span {...stylex.props(styles.faint)}>Choose a project first</span>
          </Menu.Item>
        ) : matches.length === 0 ? (
          <Menu.Item disabled>
            <span {...stylex.props(styles.faint)}>
              {query.trim()
                ? "No matching pull requests"
                : "No open pull requests"}
            </span>
          </Menu.Item>
        ) : (
          matches.map((pullRequest, index) => {
            const active =
              selected?.repo === pullRequest.repo &&
              selected.number === pullRequest.number;
            return (
              <Menu.Item
                key={`${pullRequest.repo}:${pullRequest.number}`}
                ref={index === 0 ? firstResultRef : undefined}
                onClick={() => choose(pullRequest)}
                xstyle={[active && styles.selected]}
              >
                <span {...stylex.props(styles.tile)}>
                  <RepoTile name={pullRequest.repo} size={20} />
                </span>
                <span {...stylex.props(styles.lines)}>
                  <span {...stylex.props(styles.truncate, styles.title)}>
                    {repoLabel(pullRequest.repo)} #{pullRequest.number}
                  </span>
                  <span {...stylex.props(styles.truncate, styles.detail)}>
                    {pullRequest.title}
                  </span>
                </span>
                <RowCheck on={active} top="deep" />
              </Menu.Item>
            );
          })
        )}
      </Menu.Popup>
    </Menu.SubmenuRoot>
  );
}
