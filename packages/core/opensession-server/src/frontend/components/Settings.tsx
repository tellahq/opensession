import React, { useEffect, useState } from "react";
import { useIsPhone } from "../hooks/useIsPhone";
import { useScrollEdge } from "../hooks/useScrollEdge";
import { cn } from "../ui/cn";
import {
  SETTINGS_CONTENT_SHEET,
  SETTINGS_CARDS,
  SETTINGS_MODAL,
  SETTINGS_NAV,
  SETTINGS_NAV_CAPTION,
  SETTINGS_NAV_GROUP,
  SETTINGS_NAV_ICON,
  SETTINGS_NAV_LIST,
  SETTINGS_NAV_ROW,
  SETTINGS_NAV_SEARCH,
  SETTINGS_PAGE,
  SETTINGS_CLOSE,
  SETTINGS_PANEL,
  SETTINGS_PANEL_CLOSING,
  SETTINGS_PANEL_FRAME,
  SETTINGS_PANEL_FRAME_GALLERY,
  SETTINGS_PANEL_FRAME_SHEET,
  SETTINGS_SHEET_CAPTION,
  SETTINGS_SHEET_EMPTY,
  SETTINGS_SHEET_GLYPH,
  SETTINGS_SHEET_HINT,
  SETTINGS_SHEET_LABEL,
  SETTINGS_SHEET_LIST,
  SETTINGS_SHEET_ROW,
  SETTINGS_SHEET_SEARCH_BAR,
  SETTINGS_SCRIM,
  SETTINGS_SCRIM_CLOSING,
  settingsContent,
} from "../lib/settings-classes";
import { matchSections, type SectionHit } from "../lib/settings-search";
import {
  SECTIONS,
  TOOL_SECTIONS,
  scopeLabel,
  type SettingsSectionKey,
  type ToolSectionKey,
} from "../lib/settings-sections";
import { useNewLayoutPref } from "../lib/new-layout-pref";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { ModalCloseButton } from "../ui/modal";
import { ListRow } from "../ui/list-row";
import {
  SETTINGS_PLATE,
  SettingsInSheet,
  SettingsTitleMark,
} from "../ui/settings";
import { PhonePage, SheetIconButton } from "../ui/sheet";
import { GlyphTile } from "./GlyphTile";
import { PhoneTopBar, PhoneTopBarTitle } from "../ui/top-bar";
import { Connections } from "./Connections";
import { IconChevronLeft, IconChevronRight, IconSearch, IconX } from "./icons";
import { KeychainPanel } from "./settings/KeychainPanel";
import { RepoPage } from "./settings/RepoPage";
import { MyAccountsPanel } from "./MyAccounts";
import { AuditPanel } from "./settings/AuditPanel";
import { DeploysPanel } from "./settings/DeploysPanel";
import { GeneralPanel } from "./settings/GeneralPanel";
import { IngressPanel } from "./settings/IngressPanel";
import { LibraryPanel } from "./settings/LibraryPanel";
import { MembersPanel } from "./settings/MembersPanel";
import { MemoryPanel } from "./settings/MemoryPanel";
import { ProvidersPanel } from "./settings/ProvidersPanel";
import { NotificationsPanel } from "./settings/NotificationsPanel";
import { PapercutsPanel } from "./settings/PapercutsPanel";
import { AppearancePanel, PreferencesPanel } from "./settings/PreferencesPanel";
import { ShortcutsPanel } from "./settings/ShortcutsPanel";
import { ReposPanel } from "./settings/ReposPanel";
import { SandboxesPanel } from "./settings/SandboxesPanel";
import { StoragePanel } from "./settings/StoragePanel";
import { RunnersPanel } from "./settings/RunnersPanel";
import { SettingsAccountCard, SettingsAccountFooter } from "./SettingsAccount";

// Settings: on desktop a modal over the page it was opened from, with
// Personal, Organization and Server tabs across the top, the tab's sections in
// a side nav and a scrolling body; on phones a sheet. Each area is an entry in
// SECTIONS (lib/settings-sections) and a panel below. In the old layout the
// Automation group holds the tool surfaces (Automations, Goals, Security),
// which render at their own routes with this surface as chrome, so the section
// is controlled by the router, not local state.

// The nav table itself lives in lib/settings-sections, because the command
// palette needs the same list and importing this whole component tree to read
// it would be absurd. Re-exported here so existing callers keep their import.
export type { SettingsSectionKey, ToolSectionKey };

/** Sections that are browsed rather than read down, and take the wider
 *  column for it (see SETTINGS_PANEL_FRAME_GALLERY). */
const GALLERY_SECTIONS = new Set<SettingsSectionKey>(["library"]);

// Settings is a dense mix of headings, row titles, labels, descriptions,
// fields, and tool panels. Body roles share 150% leading; heading and title
// roles stay compact at 110%. The descendant rules deliberately beat local
// one-off leading utilities so every section follows the page-level rhythm.
// `data-setting-title` and `data-top-bar-title` are how StyleX row, form and
// phone bar titles are named here, since they carry no title class.
const SETTINGS_LEADING =
  "leading-body [&_*]:!leading-body " +
  "[&_[data-setting-title]]:!leading-title [&_[data-top-bar-title]]:!leading-title " +
  "[&_.settings-title]:!leading-title " +
  "[&_h1]:!leading-title [&_h2]:!leading-title [&_h3]:!leading-title " +
  "[&_h4]:!leading-title [&_h5]:!leading-title [&_h6]:!leading-title " +
  "[&_.font-title]:!leading-title [&_.text-item-title]:!leading-title " +
  "[&_.text-dialog-title]:!leading-title [&_.text-section-title]:!leading-title " +
  "[&_.text-page-title]:!leading-title [&_.text-stat]:!leading-title";

type Section = (typeof SECTIONS)[number];
type SectionGroup = { group?: string; items: Section[] };
type FilteredGroup = { group?: string; hits: SectionHit<Section>[] };

/** Runs of sections under a caption, in table order. `captionOf` names the
 *  run a section belongs to; an undefined caption is a run with none. */
function groupSections(
  sections: Section[],
  captionOf: (section: Section) => string | undefined,
): SectionGroup[] {
  const groups: SectionGroup[] = [];
  for (const section of sections) {
    const caption = captionOf(section);
    let group = groups.find((entry) => entry.group === caption);
    if (!group) groups.push((group = { group: caption, items: [] }));
    group.items.push(section);
  }
  return groups;
}

/** Groups with their non-matching rows dropped, and empty groups gone with
 *  them. An empty query filters nothing, so both surfaces render one list. */
function filterGroups(groups: SectionGroup[], query: string): FilteredGroup[] {
  const out: FilteredGroup[] = [];
  for (const g of groups) {
    const hits = matchSections(g.items, query);
    if (hits.length) out.push({ group: g.group, hits });
  }
  return out;
}

/**
 * The nav's filter field. Settings spans many sections across five groups,
 * and the group a setting sits in is a judgement call the person hasn't made
 * — so the query also matches per-section keywords ("vim", "cron", "dark
 * mode"), and a row that matched on one says which under its label.
 *
 * Enter opens the first result and Escape clears, so a search can be run and
 * undone without leaving the keyboard.
 */
/** A section's coloured tile: the sidebar rail's 22px on desktop, and the
 *  sheet's 28px glyph slot on a phone, as macOS and iOS settings draw them. */
const NAV_TILE = 22;
const SHEET_TILE = 28;

/** The tile a page's title leads with: its nav row's, a size up. */
const TITLE_TILE = 30;

function titleMark(key: SettingsSectionKey): React.ReactNode {
  const section = SECTIONS.find((entry) => entry.key === key);
  return section ? (
    <GlyphTile tone={section.tone} size={TITLE_TILE} glyph={section.icon} />
  ) : null;
}

/** One row of the desktop nav. */
function NavRow({
  icon,
  active,
  onClick,
  children,
}: {
  icon: React.ReactNode;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <ListRow
      variant="bare"
      className={SETTINGS_NAV_ROW}
      data-active={active || undefined}
      onClick={onClick}
    >
      <span className={SETTINGS_NAV_ICON}>{icon}</span>
      {children}
    </ListRow>
  );
}

function NavSearch({
  value,
  onChange,
  onSubmit,
  className,
  sheet,
  ref,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  className?: string;
  /** The desktop nav marks this box when the list scrolls under it. */
  ref?: React.Ref<HTMLDivElement>;
  /** Phone sheet: the field sits in a page of grouped cards rather than in
   *  the desktop sidebar's chrome, so it takes the cards' own fill instead of
   *  an outlined well, and a touch-sized box with a 16px value — anything
   *  smaller and iOS zooms the page when the field takes focus (the command
   *  palette hardcodes 16px for the same reason). */
  sheet?: boolean;
}) {
  // The positioned box wraps the field only, so a caller's className can pad
  // or stick the strip around it without moving the icons off the field.
  return (
    <div className={className} ref={ref}>
      <div className="relative">
        <IconSearch
          size={20}
          className={cn(
            // z-1: the glass field blurs what is under it, the glyph included.
            "pointer-events-none absolute top-1/2 left-3 z-1 -translate-y-1/2 text-faint",
          )}
        />
        <Input
          value={value}
          // type=search for the phone keyboard's Search key; the native
          // cancel button goes, since the field renders its own (bigger,
          // and present at both widths).
          type="search"
          enterKeyHint="search"
          placeholder="Search settings"
          aria-label="Search settings"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          size={sheet ? "lg" : "md"}
          className={cn(
            "[&::-webkit-search-cancel-button]:hidden",
            // `rounded-full`, not the app's squircle corner: a capsule is what
            // iOS puts a search field in, and base.css grants the squircle to
            // every `rounded-*` EXCEPT this one, so it is also the spelling
            // that gets true round ends rather than a superellipse.
            sheet
              ? cn(
                  "h-10 rounded-full border-transparent bg-raised pl-10 text-input-phone",
                  value && "pr-10",
                )
              : // Glass on the tinted window: a frosted capsule with no
                // outline, firming up when it takes focus instead of
                // drawing an accent border around itself.
                cn(
                  "rounded-full border-transparent bg-bg/55 pl-10 smooth-shadow-xs backdrop-blur-md focus:border-transparent focus:bg-bg/90",
                  value && "pr-8",
                ),
          )}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onSubmit();
            else if (e.key === "Escape" && value) {
              // Escape belongs to the field while it has something to clear —
              // unhandled, it would dismiss the whole phone sheet instead.
              e.stopPropagation();
              e.preventDefault();
              onChange("");
            }
          }}
        />
        {value && (
          // A small icon Button: a squircle in the desktop field, and on a
          // phone a 44px circle centered on the capsule's round end, so it
          // overhangs the 40px field without showing a plate of its own.
          <Button
            variant="quiet"
            size="sm"
            icon={<IconX size={20} />}
            aria-label="Clear search"
            className={cn(
              "absolute top-1/2 -translate-y-1/2",
              sheet ? "right-0" : "right-1",
            )}
            onClick={() => onChange("")}
          />
        )}
      </div>
    </div>
  );
}

/** The active section's panel — shared by the desktop split and the phone
 * sheet's detail page. Tool panels come in via children (App owns them). */
function SectionPanel({
  section,
  repo,
  onOpenRepo,
  children,
}: {
  section: SettingsSectionKey;
  /** On the repos section, the repository whose page is open. */
  repo?: string;
  onOpenRepo: (id?: string) => void;
  children?: React.ReactNode;
}) {
  return (
    <>
      {TOOL_SECTIONS.has(section) && children}
      {section === "notifications" && <NotificationsPanel />}
      {section === "preferences" && <PreferencesPanel />}
      {section === "appearance" && <AppearancePanel />}
      {section === "shortcuts" && <ShortcutsPanel />}
      {section === "general" && <GeneralPanel />}
      {section === "repos" &&
        (repo ? (
          <RepoPage
            key={repo}
            repoId={repo}
            onBack={() => onOpenRepo()}
            onRemoved={() => onOpenRepo()}
          />
        ) : (
          <ReposPanel onOpenRepo={onOpenRepo} />
        ))}
      {section === "members" && <MembersPanel />}
      {section === "library" && <LibraryPanel />}
      {section === "audit" && <AuditPanel />}
      {section === "providers" && <ProvidersPanel />}
      {section === "sandboxes" && <SandboxesPanel />}
      {section === "runners" && <RunnersPanel />}
      {section === "connections" && <Connections />}
      {section === "myAccounts" && <MyAccountsPanel />}
      {section === "keychain" && <KeychainPanel />}
      {section === "memory" && <MemoryPanel />}
      {section === "ingress" && <IngressPanel />}
      {section === "storage" && <StoragePanel />}
      {section === "papercuts" && <PapercutsPanel />}
      {section === "deploys" && <DeploysPanel />}
    </>
  );
}

export function Settings({
  onBack,
  section,
  repo,
  onSelect,
  onSelectRepo,
  onShowRoot,
  children,
}: {
  onBack: () => void;
  /** Active section, derived from the route (tools have their own URLs).
   * Undefined = no explicit section: desktop defaults to Account, while the
   * phone sheet stays on its root list of sections. */
  section?: SettingsSectionKey;
  /** On the repos section, the repository whose page is open. */
  repo?: string;
  /** Navigate to a section — App maps tool keys to their own routes. */
  onSelect: (key: SettingsSectionKey) => void;
  /** Open a repository's page, or the list of them without an id. */
  onSelectRepo: (id?: string) => void;
  /** Phone sheet's back-to-root (navigate to sectionless /settings). */
  onShowRoot?: () => void;
  /** The active tool's panel (App owns the tool components and their props). */
  children?: React.ReactNode;
}) {
  const isPhone = useIsPhone();
  // The new layout (desktop only) makes Automations, Goals and Security
  // pages of the app, so Settings stops listing them there.
  const toolPages = useNewLayoutPref() && !isPhone;
  const offered = SECTIONS.filter(
    (entry) => !(toolPages && TOOL_SECTIONS.has(entry.key)),
  );

  const [query, setQuery] = useState("");
  // The search field is a sibling above the section list, not its parent, so
  // it cannot know on its own when rows have started travelling under it. The
  // app's own chrome rows ask the same question the same way.
  const [searchBar, setSearchBar] = useState<HTMLDivElement | null>(null);
  useScrollEdge(searchBar, "[data-settings-nav-scroll]");

  // Closing plays the modal's exit, then leaves. The timer covers a browser
  // that runs no animation, so Settings always closes.
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(onBack, 400);
    return () => window.clearTimeout(timer);
  }, [closing, onBack]);
  const close = () => setClosing(true);

  // Esc closes the modal from anywhere in it, fields included, unless a menu
  // or dialog opened from Settings is up (that Esc closes the popup), or the
  // search has text to clear. It listens in the capture phase: a popover left
  // open in the inert page beneath still dismisses on Esc from the document,
  // and stops the key there, so a bubbling listener never heard it. Popups in
  // that page do not count either, nor a kept-mounted one while hidden.
  useEffect(() => {
    if (isPhone) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target;
      if (
        target instanceof HTMLInputElement &&
        target.type === "search" &&
        target.value
      )
        return;
      const popupOpen = [
        ...document.querySelectorAll(
          '[role="dialog"]:not([data-settings-modal]), [role="alertdialog"], [role="menu"], [role="listbox"]',
        ),
      ].some(
        (popup) => !popup.closest("[inert]") && popup.getClientRects().length,
      );
      if (popupOpen) return;
      event.preventDefault();
      event.stopPropagation();
      setClosing(true);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [isPhone]);

  const panel = (key: SettingsSectionKey) => (
    <SectionPanel section={key} repo={repo} onOpenRepo={onSelectRepo}>
      {children}
    </SectionPanel>
  );

  if (isPhone)
    return (
      <MobileSettings
        groups={groupSections(
          offered,
          (entry) => entry.group ?? scopeLabel(entry.scope),
        )}
        section={section}
        onSelect={onSelect}
        onShowRoot={onShowRoot}
        onBack={onBack}
        panel={panel}
      />
    );

  // A bare /settings lands on Account, the first personal section, on desktop.
  // Keep the section out of the URL so phones can stay at the nav root.
  const active = section ?? "myAccounts";
  // One sidebar: Personal, Organization, Server. Repositories is one row; each
  // repository's own page opens from its list.
  const shown = filterGroups(
    groupSections(offered, (entry) => entry.group ?? scopeLabel(entry.scope)),
    query,
  );
  const firstHit = shown[0]?.hits[0]?.item;
  const renderGroup = (g: FilteredGroup, index: number) => (
    <div className={SETTINGS_NAV_GROUP} key={g.group ?? index}>
      {g.group && <div className={SETTINGS_NAV_CAPTION}>{g.group}</div>}
      {g.hits.map(({ item: s, hint }) => (
        <NavRow
          key={s.key}
          icon={<GlyphTile tone={s.tone} size={NAV_TILE} glyph={s.icon} />}
          active={active === s.key}
          onClick={() => onSelect(s.key)}
        >
          <span className="min-w-0 flex-1">
            {s.label}
            {hint && (
              <span className="block truncate text-meta font-normal text-faint">
                {hint}
              </span>
            )}
          </span>
        </NavRow>
      ))}
    </div>
  );

  return (
    <div className={cn(SETTINGS_MODAL, SETTINGS_LEADING)}>
      <div
        aria-hidden="true"
        className={closing ? SETTINGS_SCRIM_CLOSING : SETTINGS_SCRIM}
        onClick={close}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        data-settings-modal
        className={closing ? SETTINGS_PANEL_CLOSING : SETTINGS_PANEL}
        onAnimationEnd={(event) => {
          if (closing && event.target === event.currentTarget) onBack();
        }}
      >
        <div className={SETTINGS_CLOSE}>
          <ModalCloseButton onClick={close} />
        </div>
        <div className={SETTINGS_PAGE}>
          {/* Search stays put; only the section list scrolls, so neither it
              nor the account footer is lost once the list outgrows the nav. */}
          <aside className={SETTINGS_NAV}>
            <NavSearch
              ref={setSearchBar}
              value={query}
              onChange={setQuery}
              onSubmit={() => firstHit && onSelect(firstHit.key)}
              className={SETTINGS_NAV_SEARCH}
            />
            {/* The attribute is what useScrollEdge finds the scrollport by. */}
            <div data-settings-nav-scroll className={SETTINGS_NAV_LIST}>
              {shown.map(renderGroup)}
              {shown.length === 0 && (
                <div className="px-2.5 py-3 text-meta text-faint">
                  Nothing matches “{query}”.
                </div>
              )}
            </div>
            <SettingsAccountFooter />
          </aside>

          {/* Tool sections fill the whole content area edge-to-edge (they
              carry their own layout and scrolling); settings panels keep the
              centered reading column, a card per group. */}
          <div
            data-settings-scroll
            className={cn(
              settingsContent(TOOL_SECTIONS.has(active)),
              SETTINGS_CARDS,
            )}
          >
            {TOOL_SECTIONS.has(active) ? (
              panel(active)
            ) : (
              <div
                className={
                  GALLERY_SECTIONS.has(active)
                    ? SETTINGS_PANEL_FRAME_GALLERY
                    : SETTINGS_PANEL_FRAME
                }
              >
                <SettingsTitleMark.Provider value={titleMark(active)}>
                  {panel(active)}
                </SettingsTitleMark.Provider>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Phone Settings: a bottom sheet sliding up over the root page, with iOS-style
 * paging inside — the root page lists the sections as grouped tappable rows,
 * and picking one slides its panel in from the right (Back slides it out).
 * Which page shows is route-driven: a section in the URL = detail page.
 */
function MobileSettings({
  groups,
  section,
  onSelect,
  onShowRoot,
  onBack,
  panel,
}: {
  groups: SectionGroup[];
  section?: SettingsSectionKey;
  onSelect: (key: SettingsSectionKey) => void;
  onShowRoot?: () => void;
  onBack: () => void;
  panel: (key: SettingsSectionKey) => React.ReactNode;
}) {
  const [query, setQuery] = useState("");
  const shown = filterGroups(groups, query);
  const firstHit = shown[0]?.hits[0]?.item;
  // Keep the last opened section mounted while popping back to the root, so
  // the detail page has content during its slide-out.
  const [lastSection, setLastSection] = useState<SettingsSectionKey | null>(
    section ?? null,
  );
  useEffect(() => {
    if (section) setLastSection(section);
  }, [section]);

  const detail = section ?? null;
  const shownSection = detail ?? lastSection;
  const shownLabel = SECTIONS.find((s) => s.key === shownSection)?.label;
  const pageEase = "transition-transform duration-long ease-standard";

  return (
    <PhonePage
      onClose={onBack}
      label="Settings"
      className={cn("settings-sheet", SETTINGS_LEADING)}
    >
      {(dismiss) => (
        <SettingsInSheet.Provider value>
          <PhoneTopBar>
            {detail && (
              <SheetIconButton
                className="absolute left-3"
                onClick={() => onShowRoot?.()}
                aria-label="Back to settings"
              >
                <IconChevronLeft size={24} />
              </SheetIconButton>
            )}
            {/* The sheet's own title, and the only one on phones: the panel
						    h1 stays out in here (`SettingsInSheet` in ui/settings).
						    This compact navigation chrome uses the 17px body step instead of
						    the larger desktop page-heading scale. */}
            <PhoneTopBarTitle>
              {detail ? shownLabel : "Settings"}
            </PhoneTopBarTitle>
            <SheetIconButton
              className="absolute right-3"
              onClick={dismiss}
              aria-label="Close settings"
            >
              <IconX size={24} />
            </SheetIconButton>
          </PhoneTopBar>

          <div className="relative min-h-0 flex-1 overflow-hidden">
            {/* Root page: grouped section list over a bottom search bar.
						    Parked slightly left while a detail page covers it, iOS-style. */}
            <div
              className={cn(
                "absolute inset-0",
                pageEase,
                detail && "-translate-x-1/3",
              )}
              aria-hidden={!!detail}
            >
              <div className={SETTINGS_SHEET_LIST}>
                {shown.map((g) => (
                  <div key={g.group}>
                    <div className={SETTINGS_SHEET_CAPTION}>{g.group}</div>
                    <div className={SETTINGS_PLATE}>
                      {g.hits.map(({ item: s, hint }) => (
                        <ListRow
                          variant="bare"
                          key={s.key}
                          className={SETTINGS_SHEET_ROW}
                          onClick={() => onSelect(s.key)}
                        >
                          <span className={SETTINGS_SHEET_GLYPH}>
                            <GlyphTile
                              tone={s.tone}
                              size={SHEET_TILE}
                              glyph={s.icon}
                            />
                          </span>
                          <span className={SETTINGS_SHEET_LABEL}>
                            {s.label}
                            {hint && (
                              <span className={SETTINGS_SHEET_HINT}>
                                {hint}
                              </span>
                            )}
                          </span>
                          <IconChevronRight
                            size={20}
                            className="shrink-0 text-faint"
                          />
                        </ListRow>
                      ))}
                    </div>
                  </div>
                ))}
                {shown.length === 0 && (
                  <div className={SETTINGS_SHEET_EMPTY}>
                    Nothing matches “{query}”.
                  </div>
                )}
                {!query && <SettingsAccountCard />}
              </div>

              {/* Search sits at the bottom edge, where the thumb is and where
							    iOS 26 puts it (the native app's sessions list does the same),
							    on glass — so the list stays legible passing behind it and the
							    way out of a long section list is always in reach. */}
              <NavSearch
                sheet
                value={query}
                onChange={setQuery}
                onSubmit={() => firstHit && onSelect(firstHit.key)}
                className={SETTINGS_SHEET_SEARCH_BAR}
              />
            </div>

            {/* Detail page: the picked section's panel, slid in from the right. */}
            <div
              className={cn(
                "absolute inset-0 flex flex-col bg-surface",
                pageEase,
                detail ? "translate-x-0" : "translate-x-full",
              )}
              aria-hidden={!detail}
            >
              {shownSection && (
                <div data-settings-scroll className={SETTINGS_CONTENT_SHEET}>
                  {TOOL_SECTIONS.has(shownSection) ? (
                    panel(shownSection)
                  ) : (
                    <div className={SETTINGS_PANEL_FRAME_SHEET}>
                      {panel(shownSection)}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </SettingsInSheet.Provider>
      )}
    </PhonePage>
  );
}
