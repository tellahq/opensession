import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { useIsPhone } from "../hooks/useIsPhone";
import {
  RADIUS_SPECIMENS,
  SHADOW_SPECIMENS,
  SURFACE_SPECIMENS,
  TYPE_SPECIMENS,
  type RadiusToken,
  type ShadowToken,
  type SurfaceToken,
  type TypeToken,
} from "../lib/design-system-route";
import { gallery } from "../lib/onboarding.stylex";
import {
  effectiveTheme,
  onThemeChanged,
  setThemePref,
  type EffectiveTheme,
} from "../lib/theme";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card, CardList } from "../ui/card";
import { Checkbox } from "../ui/checkbox";
import { sx } from "../ui/sx";
import {
  color,
  controlHeight,
  corner,
  font,
  geometry,
  leading,
  media,
  radius,
  shadow,
  space,
  stroke,
  text,
  tracking,
  weight,
} from "../ui/tokens.stylex";
import { Field, Input, Textarea } from "../ui/input";
import { Menu } from "../ui/menu";
import { PageLayout } from "../ui/page";
import { Popover } from "../ui/popover";
import { Segmented, SegmentedOption } from "../ui/segmented";
import { OptionSelect } from "../ui/select";
import {
  SettingCard,
  SettingGroup,
  SettingRow,
  SettingRowControl,
  SettingRowDescription,
  SettingRowText,
  SettingRowTitle,
  SettingCardSkeleton,
  SettingsField,
  SettingsForm,
  SettingsFormActions,
  SettingsFormRow,
  SettingsFormTitle,
  SettingsGroupLabel,
  SettingsHint,
  StatusChip,
  RowMenuButton,
} from "../ui/settings";
import { ResponsiveDialog } from "../ui/sheet";
import { Spinner } from "../ui/spinner";
import { dismissToast, toast, ToastHost } from "../ui/toast";
import {
  EmptyState,
  InlineAlert,
  ListSkeleton,
  LoadingState,
  TranscriptSkeleton,
} from "../ui/state";
import { PulseDot, WorkingPill } from "../ui/status";
import { OVERLAY_ACTION_HOST, OverlayAction } from "../ui/overlay-action";
import { DeckDone, SwipeCard } from "../ui/swipe-deck";
import { Switch } from "../ui/switch";
import { PlateTabs, UnderlineTabs } from "../ui/tabs";
import {
  IconBolt,
  IconCheck,
  IconChecklist,
  IconFilter,
  IconPlus,
  IconRepo,
  IconSliders,
} from "./icons";

/** A stack of every toast shape, held long enough to look at. */
function showToasts() {
  const duration = 60_000;
  toast("Session archived", {
    duration,
    action: { label: "Undo", onClick: () => undefined },
  });
  toast("Couldn't reach the runner", { duration });
  toast("Link copied", { duration });
}

let ongoingToast: number | null = null;

function toggleOngoing() {
  if (ongoingToast !== null) {
    dismissToast(ongoingToast);
    ongoingToast = null;
    return;
  }
  ongoingToast = toast("Starting preview", { ongoing: true });
}

function SectionLabel({ children }: { children: string }) {
  return <h2 {...stylex.props(styles.sectionLabel)}>{children}</h2>;
}

export function DesignSystemGallery() {
  const isPhone = useIsPhone();
  const [theme, setTheme] = useState<EffectiveTheme>(() => effectiveTheme());
  const [range, setRange] = useState("14d");
  const [density, setDensity] = useState("default");
  const [underlineTab, setUnderlineTab] = useState("overview");
  const [plateTab, setPlateTab] = useState("threads");
  const [switchOn, setSwitchOn] = useState(true);
  const [checked, setChecked] = useState(true);
  const [mode, setMode] = useState("balanced");
  const [nameInput, setNameInput] = useState("Open Session");
  const [notesInput, setNotesInput] = useState(
    "Quiet, borderless surfaces separated by elevation, spacing, and squircle radii.",
  );
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    document.getElementById("splash")?.remove();
    return onThemeChanged(() => setTheme(effectiveTheme()));
  }, []);

  const handleThemeChange = (next: string) => {
    if (next === "dark" || next === "light") {
      setThemePref(next);
      setTheme(next);
    }
  };

  return (
    <main {...stylex.props(styles.main)}>
      <PageLayout
        title="Design system"
        description="Live reference for Open Session surfaces, type scale, radii, shadows, and Base UI primitives. Available in dev and demo builds."
        contentWidth="wide"
        actions={
          <Segmented
            label="Theme"
            value={theme}
            onValueChange={handleThemeChange}
          >
            <SegmentedOption value="dark">Dark</SegmentedOption>
            <SegmentedOption value="light">Light</SegmentedOption>
          </Segmented>
        }
      >
        <section aria-label="Surfaces and elevation">
          <SectionLabel>Surfaces and elevation</SectionLabel>
          <div {...stylex.props(styles.surfaces)}>
            {SURFACE_SPECIMENS.map((item) => (
              <div key={item.token} {...stylex.props(styles.specimen)}>
                <div
                  {...stylex.props(styles.swatch, SURFACE_SWATCH[item.token])}
                >
                  <span {...stylex.props(styles.swatchToken)}>
                    {item.token}
                  </span>
                </div>
                <span {...stylex.props(styles.role)}>{item.role}</span>
              </div>
            ))}
          </div>
        </section>

        <section aria-label="Type scale">
          <SectionLabel>Type scale</SectionLabel>
          <CardList>
            {TYPE_SPECIMENS.map((item) => (
              <div key={item.token} {...stylex.props(styles.typeRow)}>
                <div {...stylex.props(styles.grow)}>
                  <div {...stylex.props(TYPE_SAMPLE[item.token])}>
                    {item.sample}
                  </div>
                </div>
                <div {...stylex.props(styles.typeToken)}>
                  <span>{item.token}</span>
                  <span>·</span>
                  <span>{item.sizes}</span>
                </div>
              </div>
            ))}
          </CardList>
        </section>

        <section aria-label="Buttons and badges">
          <SectionLabel>Buttons and badges</SectionLabel>
          <Card className={CARD_COLUMN}>
            <div {...stylex.props(styles.row)}>
              <Button variant="primary" icon={<IconPlus size={20} />}>
                Create session
              </Button>
              <Button variant="default">Default</Button>
              <Button variant="soft">Soft</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="success" icon={<IconCheck size={20} />}>
                Approve
              </Button>
              <Button variant="warning">Caution</Button>
              <Button variant="danger">Delete</Button>
              <Button variant="default" caret>
                Filter
              </Button>
              <Button
                variant="default"
                icon={<IconSliders size={20} />}
                aria-label="Adjust filters"
              />
              <Button variant="default" disabled>
                Disabled
              </Button>
            </div>

            <div {...stylex.props(styles.row)}>
              <Button size="sm">Small</Button>
              <Button size="md">Medium</Button>
              <Button size="lg">Large</Button>
              <WorkingPill />
              <span {...stylex.props(styles.live)}>
                <PulseDot />
                Live
              </span>
            </div>

            <div {...stylex.props(styles.row, styles.ruled)}>
              <Badge tone="neutral">Neutral</Badge>
              <Badge tone="accent" dot>
                Accent
              </Badge>
              <Badge tone="success" dot>
                Merged
              </Badge>
              <Badge tone="warning" dot>
                Pending
              </Badge>
              <Badge tone="danger" dot>
                Failed
              </Badge>
              <Badge tone="info" dot>
                Running
              </Badge>
              <Badge tone="neutral" variant="outline">
                main
              </Badge>
              <Badge tone="accent" variant="outline">
                Preview
              </Badge>
            </div>
          </Card>
        </section>

        <section aria-label="Navigation and switching">
          <SectionLabel>Navigation and switching</SectionLabel>
          <Card className={CARD_COLUMN}>
            <div {...stylex.props(styles.row, styles.rowWide)}>
              <Segmented
                label="Time range"
                value={range}
                onValueChange={setRange}
              >
                <SegmentedOption value="7d">7d</SegmentedOption>
                <SegmentedOption value="14d">14d</SegmentedOption>
                <SegmentedOption value="30d">30d</SegmentedOption>
              </Segmented>
              <Segmented
                label="Density"
                size="sm"
                value={density}
                onValueChange={setDensity}
              >
                <SegmentedOption value="default">Default</SegmentedOption>
                <SegmentedOption value="compact">Compact</SegmentedOption>
              </Segmented>
            </div>

            <div {...stylex.props(styles.underlined)}>
              <UnderlineTabs.Root
                label="Pull request views"
                value={underlineTab}
                onValueChange={setUnderlineTab}
              >
                <UnderlineTabs.Tab
                  value="overview"
                  icon={<IconChecklist size={20} />}
                >
                  Overview
                </UnderlineTabs.Tab>
                <UnderlineTabs.Tab
                  value="files"
                  icon={<IconRepo size={20} />}
                  count={8}
                >
                  Files changed
                </UnderlineTabs.Tab>
              </UnderlineTabs.Root>
            </div>

            <div>
              <PlateTabs.Root
                label="Side panel tabs"
                value={plateTab}
                onValueChange={setPlateTab}
              >
                <PlateTabs.Tab
                  value="threads"
                  icon={<IconBolt size={20} />}
                  attention
                >
                  Threads
                </PlateTabs.Tab>
                <PlateTabs.Tab value="filters" icon={<IconFilter size={20} />}>
                  Filters
                </PlateTabs.Tab>
              </PlateTabs.Root>
            </div>
          </Card>
        </section>

        <section aria-label="Settings plate and form controls">
          <SettingsGroupLabel>
            Settings plate and form controls
          </SettingsGroupLabel>
          <SettingCard>
            <SettingGroup>
              <SettingRow>
                <SettingRowText>
                  <SettingRowTitle>Automatic previews</SettingRowTitle>
                  <SettingRowDescription>
                    Start an isolated preview whenever a branch pushes changes.
                  </SettingRowDescription>
                </SettingRowText>
                <SettingRowControl>
                  <Switch
                    checked={switchOn}
                    onCheckedChange={setSwitchOn}
                    aria-label="Automatic previews"
                  />
                </SettingRowControl>
              </SettingRow>
            </SettingGroup>

            <SettingRow>
              <SettingRowText>
                <SettingRowTitle>Review cadence</SettingRowTitle>
                <SettingRowDescription>
                  Select uses the same popup surface as menus across the app.
                </SettingRowDescription>
              </SettingRowText>
              <SettingRowControl>
                <OptionSelect
                  label="Review cadence"
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: "quiet", label: "Quiet" },
                    { value: "balanced", label: "Balanced" },
                    { value: "strict", label: "Strict" },
                  ]}
                />
              </SettingRowControl>
            </SettingRow>

            <div {...stylex.props(styles.fields)}>
              <Field label="Display name" htmlFor="ds-name">
                <Input
                  id="ds-name"
                  value={nameInput}
                  onChange={(event) => setNameInput(event.target.value)}
                />
              </Field>
              <Field label="Design notes" htmlFor="ds-notes">
                <Textarea
                  id="ds-notes"
                  rows={2}
                  value={notesInput}
                  onChange={(event) => setNotesInput(event.target.value)}
                />
              </Field>
              <label {...stylex.props(styles.check)}>
                <Checkbox
                  checked={checked}
                  onCheckedChange={setChecked}
                  aria-label="Verify both themes before shipping"
                />
                <span>Verify desktop and phone in both themes</span>
              </label>
            </div>
          </SettingCard>
        </section>

        <section aria-label="Smooth shadows and overlays">
          <SectionLabel>Smooth shadows and overlays</SectionLabel>
          <div {...stylex.props(styles.shadows)}>
            {SHADOW_SPECIMENS.map((item) => (
              <div
                key={item.token}
                {...stylex.props(styles.shadow, SHADOW_SWATCH[item.token])}
              >
                <span {...stylex.props(styles.shadowToken)}>{item.token}</span>
                <span {...stylex.props(styles.shadowRole)}>{item.role}</span>
              </div>
            ))}
          </div>

          <div {...stylex.props(styles.row, styles.spaced)}>
            <Menu.Root>
              <Menu.Trigger
                render={
                  <Button variant="default" caret>
                    Open menu
                  </Button>
                }
              />
              <Menu.Popup align="start">
                <Menu.Item>Duplicate workspace</Menu.Item>
                <Menu.Item>Copy session link</Menu.Item>
                <Menu.Separator />
                <Menu.Item tone="danger">Archive session</Menu.Item>
              </Menu.Popup>
            </Menu.Root>

            <Popover.Root>
              <Popover.Trigger
                render={<Button variant="default">Open popover</Button>}
              />
              <Popover.Popup
                align="start"
                className={stylex.props(styles.popover).className}
              >
                <div {...stylex.props(styles.popoverTitle)}>
                  Floating surface
                </div>
                <p {...stylex.props(styles.popoverBody)}>
                  Popovers use popup glass and smooth-shadow-ring-md with no
                  extra border.
                </p>
              </Popover.Popup>
            </Popover.Root>

            <Button variant="default" onClick={() => setDialogOpen(true)}>
              Open responsive dialog
            </Button>
          </div>

          <ResponsiveDialog
            open={dialogOpen}
            onClose={() => setDialogOpen(false)}
            phone={isPhone}
            label="Sample responsive dialog"
            // The dialog takes ResponsiveDialog's own width; its padding
            // sits on the content, clear of the sheet's safe-area padding.
          >
            {(dismiss) => (
              <div {...stylex.props(styles.dialogBody)}>
                <h3 {...stylex.props(styles.dialogTitle)}>Responsive dialog</h3>
                <p {...stylex.props(styles.dialogText)}>
                  Renders as a centered modal on desktop and a bottom sheet with
                  safe-area clearance on phone.
                </p>
                <div {...stylex.props(styles.dialogActions)}>
                  <Button variant="ghost" onClick={dismiss}>
                    Cancel
                  </Button>
                  <Button variant="primary" onClick={dismiss}>
                    Done
                  </Button>
                </div>
              </div>
            )}
          </ResponsiveDialog>
        </section>

        <section aria-label="States and feedback">
          <SectionLabel>States and feedback</SectionLabel>
          <div {...stylex.props(styles.toastActions)}>
            <Button size="sm" onClick={showToasts}>
              Show toasts
            </Button>
            <Button size="sm" variant="ghost" onClick={toggleOngoing}>
              Toggle live status
            </Button>
          </div>
          <div {...stylex.props(styles.stack)}>
            <InlineAlert variant="info" title="Info">
              New semantic tokens live in styles/tailwind.css.
            </InlineAlert>
            <InlineAlert variant="warn" title="Warning">
              Never pair smooth-shadow-ring-* with an extra border utility.
            </InlineAlert>
            <InlineAlert variant="error" title="Error">
              Unknown color tokens fail bun scripts/ui-audit.ts.
            </InlineAlert>
          </div>

          <div {...stylex.props(styles.pair, styles.spaced)}>
            <EmptyState
              placement="card"
              title="No open reviews"
              action={<Button size="sm">Refresh</Button>}
            >
              Empty states reuse shared spacing and surface tokens.
            </EmptyState>
            <Card className={stylex.props(styles.clip).className}>
              <LoadingState placement="row">Checking preview…</LoadingState>
              <div {...stylex.props(styles.spinners)}>
                <Spinner size="sm" />
                <Spinner size="md" />
                <Spinner size="lg" />
                <Spinner
                  size="lg"
                  className={stylex.props(styles.accent).className}
                />
              </div>
              <div {...stylex.props(styles.lined)}>
                <ListSkeleton variant="rows" rows={2} />
              </div>
            </Card>
          </div>

          <div {...stylex.props(styles.stack, styles.spaced)}>
            <InlineAlert
              variant="info"
              title="Box with actions"
              onRetry={() => undefined}
              onDismiss={() => undefined}
            >
              Clicking the box dismisses it, like the ×.
            </InlineAlert>
            <InlineAlert
              appearance="plain"
              variant="error"
              title="Not sent."
              onRetry={() => undefined}
              onDismiss={() => undefined}
            >
              The plain line sits under a control.
            </InlineAlert>
          </div>

          <div {...stylex.props(styles.pair, styles.spaced)}>
            <EmptyState
              icon={<IconChecklist size={22} />}
              title="Nothing archived yet"
              action={<Button size="sm">Open sessions</Button>}
            >
              A block stands in for a whole region.
            </EmptyState>
            <EmptyState
              placement="page"
              icon={<IconChecklist size={22} />}
              title="No reports yet"
            >
              A page stands in for the whole page: higher, with a picture.
            </EmptyState>
            <div {...stylex.props(styles.skeletons)}>
              <ListSkeleton rows={2} />
              <ListSkeleton variant="bare" rows={2} />
            </div>
            <SettingCardSkeleton rows={2} icon={28} />
            <TranscriptSkeleton />
          </div>

          <SettingCard className={stylex.props(styles.spaced).className}>
            <SettingRow>
              <SettingRowText>
                <SettingRowTitle>acme/web</SettingRowTitle>
                <SettingRowDescription>
                  A connected row carries its state and a quiet menu.
                </SettingRowDescription>
              </SettingRowText>
              <SettingRowControl
                className={stylex.props(styles.rowControls).className}
              >
                <StatusChip label="Connected" dot="var(--green)" />
                <Menu.Root>
                  <Menu.Trigger
                    aria-label="Manage acme/web"
                    render={<RowMenuButton />}
                  />
                  <Menu.Popup align="end" sideOffset={4}>
                    <Menu.Item>Disconnect</Menu.Item>
                  </Menu.Popup>
                </Menu.Root>
              </SettingRowControl>
            </SettingRow>
          </SettingCard>

          <SettingsForm className={stylex.props(styles.spaced).className}>
            <SettingsFormTitle>New runner</SettingsFormTitle>
            <SettingsFormRow>
              <SettingsField>
                Name
                <Input placeholder="mac-mini" />
              </SettingsField>
              <SettingsField>
                Host
                <Input placeholder="runner.example.test" />
              </SettingsField>
            </SettingsFormRow>
            <SettingsFormActions>
              <Button variant="ghost">Cancel</Button>
              <Button>Add runner</Button>
            </SettingsFormActions>
          </SettingsForm>
          <SettingsHint>
            Forms use the same plate as a group of rows.
          </SettingsHint>
        </section>

        <section aria-label="Overlay action">
          <SectionLabel>Overlay action</SectionLabel>
          <div
            data-overlay-demo=""
            {...sx(styles.overlayDemo, OVERLAY_ACTION_HOST)}
          >
            <div {...stylex.props(styles.overlayPreview)} />
            <OverlayAction
              aria-label="Remove preview"
              icon={<IconPlus size={20} />}
            />
          </div>
        </section>

        <section aria-label="Swipe decks">
          <SectionLabel>Swipe decks</SectionLabel>
          <div {...stylex.props(styles.pair)}>
            <div {...stylex.props(styles.deck)}>
              <SwipeCard
                className={stylex.props(styles.fill).className}
                custom={null}
                exitFor={() => null}
                exitDistance={400}
                stampLeft="SKIP"
                stampRight="KEEP"
                onSwipeLeft={() => undefined}
                onSwipeRight={() => undefined}
              >
                <div {...stylex.props(styles.swipeText)}>
                  Drag the card to see its intent stamps.
                </div>
              </SwipeCard>
            </div>
            <Card className={stylex.props(styles.done).className}>
              <DeckDone
                emoji="🎉"
                title="All caught up"
                message="12 threads handled, 3 kept for later."
                secondary={{ label: "Deal kept", onClick: () => undefined }}
                onExit={() => undefined}
              />
            </Card>
          </div>
        </section>

        <section aria-label="Squircle radius scale">
          <SectionLabel>Squircle radius scale</SectionLabel>
          <div {...stylex.props(styles.radii)}>
            {RADIUS_SPECIMENS.map((item) => (
              <div key={item.token} {...stylex.props(styles.radiusSpecimen)}>
                <div
                  {...stylex.props(styles.radius, RADIUS_SWATCH[item.token])}
                >
                  {item.px}
                </div>
                <span {...stylex.props(styles.radiusToken)}>{item.token}</span>
              </div>
            ))}
          </div>
        </section>
      </PageLayout>
      {/* The gallery renders outside the app shell, so it hosts its own. */}
      <ToastHost />
    </main>
  );
}

const styles = stylex.create({
  sectionLabel: {
    margin: 0,
    marginTop: space.s40,
    marginBottom: space.s12,
    fontSize: text.sectionTitle,
    fontWeight: weight.title,
    color: color.fg,
  },
  main: {
    display: "flex",
    height: geometry.fullHeight,
    flexDirection: "column",
    overflow: "hidden",
    backgroundColor: color.page,
    color: color.fg,
  },
  grow: { minWidth: 0, flex: 1 },
  surfaces: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      [media.desktop]: "repeat(5, minmax(0, 1fr))",
    },
    gap: space.s12,
  },
  specimen: { display: "flex", flexDirection: "column", gap: space.s6 },
  swatch: {
    display: "flex",
    height: gallery.swatchHeight,
    alignItems: "flex-end",
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    padding: space.s12,
  },
  swatchToken: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  role: {
    paddingInline: space.s4,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  typeRow: {
    display: "flex",
    flexDirection: { default: "column", [media.desktop]: "row" },
    alignItems: { default: null, [media.desktop]: "baseline" },
    justifyContent: { default: null, [media.desktop]: "space-between" },
    gap: { default: space.s4, [media.desktop]: space.s16 },
    paddingInline: space.s20,
    paddingBlock: space.s14,
  },
  typeToken: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
  cardColumn: {
    display: "flex",
    flexDirection: "column",
    gap: space.s20,
    padding: space.s20,
  },
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
  },
  rowWide: { gap: space.s16 },
  ruled: {
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.divider,
    paddingTop: space.s16,
  },
  live: {
    display: "inline-flex",
    alignItems: "center",
    gap: space.s6,
    fontSize: text.label,
    color: color.dim,
  },
  underlined: {
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.divider,
  },
  fields: {
    display: "flex",
    flexDirection: "column",
    gap: space.s16,
    paddingInline: space.s20,
    paddingBlock: space.s16,
  },
  check: {
    display: "inline-flex",
    cursor: "pointer",
    alignItems: "center",
    gap: space.s10,
    fontSize: text.label,
    color: color.fg,
  },
  shadows: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(1, minmax(0, 1fr))",
      [media.desktop]: "repeat(4, minmax(0, 1fr))",
    },
    gap: space.s16,
  },
  shadow: {
    display: "flex",
    minHeight: gallery.shadowMinHeight,
    flexDirection: "column",
    justifyContent: "space-between",
    padding: space.s16,
  },
  shadowToken: {
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.fg,
  },
  shadowRole: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  spaced: { marginTop: space.s16 },
  popover: { width: gallery.popoverWidth, padding: space.s14 },
  popoverTitle: {
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  popoverBody: {
    margin: 0,
    marginTop: space.s4,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  dialogBody: {
    display: "flex",
    flexDirection: "column",
    gap: space.s12,
    padding: space.s20,
  },
  dialogTitle: {
    margin: 0,
    fontSize: text.dialogTitle,
    fontWeight: weight.title,
    color: color.fg,
  },
  dialogText: {
    margin: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  dialogActions: {
    marginTop: space.s8,
    display: "flex",
    justifyContent: "flex-end",
    gap: space.s8,
  },
  toastActions: {
    marginBottom: space.s16,
    display: "flex",
    flexWrap: "wrap",
    gap: space.s8,
  },
  stack: { display: "flex", flexDirection: "column", gap: space.s12 },
  pair: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(1, minmax(0, 1fr))",
      [media.desktop]: "repeat(2, minmax(0, 1fr))",
    },
    gap: space.s16,
  },
  clip: { overflow: "hidden" },
  spinners: {
    display: "flex",
    alignItems: "center",
    gap: space.s16,
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.line,
    paddingInline: space.s16,
    paddingBlock: space.s12,
    color: color.dim,
  },
  accent: { color: color.accent },
  lined: {
    borderTopStyle: "solid",
    borderTopWidth: stroke.hairline,
    borderTopColor: color.line,
  },
  skeletons: { display: "flex", flexDirection: "column", gap: space.s16 },
  rowControls: { display: "flex", alignItems: "center", gap: space.s12 },
  overlayDemo: {
    position: "relative",
    height: gallery.overlayHeight,
    width: gallery.overlayWidth,
  },
  overlayPreview: {
    width: "100%",
    height: "100%",
    borderRadius: radius.md,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.accentSoft,
  },
  deck: { position: "relative", height: gallery.deckHeight },
  fill: { position: "absolute", inset: 0 },
  swipeText: { padding: space.s20, fontSize: text.itemTitle, color: color.fg },
  done: { display: "flex", height: gallery.deckHeight },
  radii: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(3, minmax(0, 1fr))",
      [media.desktop]: "repeat(9, minmax(0, 1fr))",
    },
    gap: space.s12,
  },
  radiusSpecimen: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: space.s6,
  },
  radius: {
    display: "grid",
    height: controlHeight.fab,
    width: "100%",
    placeItems: "center",
    backgroundColor: color.panel,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.dim,
  },
  radiusToken: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: font.mono,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
});

const CARD_COLUMN = stylex.props(styles.cardColumn).className;

const edge = {
  borderStyle: "solid",
  borderWidth: stroke.hairline,
} as const;

const surfaceSwatch = stylex.create({
  page: { ...edge, backgroundColor: color.page, borderColor: color.divider },
  raised: { backgroundColor: color.raised },
  panel: { backgroundColor: color.panel },
  panelSurface: {
    ...edge,
    backgroundColor: color.panelSurface,
    borderColor: color.dividerSoft,
  },
  settingsPlate: {
    ...edge,
    backgroundColor: color.settingsPlate,
    borderColor: color.dividerSoft,
  },
  control: { ...edge, backgroundColor: color.control, borderColor: color.line },
  popup: {
    backgroundColor: color.popup,
    "--smooth-ring-color": color.popupRing,
    boxShadow: shadow.ringMd,
  },
  popupGlass: {
    backgroundColor: color.popupGlass,
    backdropFilter: gallery.popupBlur,
    "--smooth-ring-color": color.popupRing,
    boxShadow: shadow.ringMd,
  },
  bubbleUser: { backgroundColor: color.bubbleUser },
  codeWell: {
    ...edge,
    backgroundColor: gallery.codeWell,
    borderColor: gallery.codeWellLine,
    color: gallery.codeWellInk,
  },
});

const SURFACE_SWATCH: Record<SurfaceToken, stylex.StyleXStyles> = {
  "color.page": surfaceSwatch.page,
  "color.raised": surfaceSwatch.raised,
  "color.panel": surfaceSwatch.panel,
  "color.panelSurface": surfaceSwatch.panelSurface,
  "color.settingsPlate": surfaceSwatch.settingsPlate,
  "color.control": surfaceSwatch.control,
  "color.popup": surfaceSwatch.popup,
  "color.popupGlass": surfaceSwatch.popupGlass,
  "color.bubbleUser": surfaceSwatch.bubbleUser,
  "code well": surfaceSwatch.codeWell,
};

const typeSample = stylex.create({
  stat: {
    fontSize: text.stat,
    lineHeight: gallery.statLine,
    letterSpacing: gallery.statTracking,
    fontWeight: weight.title,
    fontVariantNumeric: "tabular-nums",
    color: color.fg,
  },
  pageDisplay: {
    fontSize: text.pageDisplay,
    fontWeight: weight.title,
    letterSpacing: tracking.title,
    color: color.fg,
  },
  pageTitle: {
    fontSize: text.pageTitle,
    fontWeight: weight.title,
    letterSpacing: tracking.title,
    color: color.fg,
  },
  sectionTitle: {
    fontSize: text.sectionTitle,
    fontWeight: weight.title,
    color: color.fg,
  },
  dialogTitle: {
    fontSize: text.dialogTitle,
    fontWeight: weight.title,
    color: color.fg,
  },
  body: { fontSize: text.body, color: color.fg },
  itemTitle: {
    fontSize: text.itemTitle,
    fontWeight: weight.medium,
    color: color.fg,
  },
  label: { fontSize: text.label, color: color.dim },
  meta: { fontSize: text.meta, fontWeight: weight.regular, color: color.faint },
});

const TYPE_SAMPLE: Record<TypeToken, stylex.StyleXStyles> = {
  "text.stat": typeSample.stat,
  "text.pageDisplay": typeSample.pageDisplay,
  "text.pageTitle": typeSample.pageTitle,
  "text.sectionTitle": typeSample.sectionTitle,
  "text.dialogTitle": typeSample.dialogTitle,
  "text.body": typeSample.body,
  "text.itemTitle": typeSample.itemTitle,
  "text.label": typeSample.label,
  "text.meta": typeSample.meta,
};

const shadowSwatch = stylex.create({
  xs: {
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    ...edge,
    borderColor: color.line,
    backgroundColor: color.button,
    boxShadow: shadow.xs,
  },
  sm: {
    borderRadius: radius.popup,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.popup,
    boxShadow: shadow.sm,
  },
  ringMd: {
    borderRadius: radius.popup,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.popup,
    "--smooth-ring-color": color.popupRing,
    boxShadow: shadow.ringMd,
  },
  ringLg: {
    borderRadius: radius.xxl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.popup,
    "--smooth-ring-color": color.dialogRing,
    boxShadow: shadow.ringLg,
  },
});

const SHADOW_SWATCH: Record<ShadowToken, stylex.StyleXStyles> = {
  "shadow.xs": shadowSwatch.xs,
  "shadow.sm": shadowSwatch.sm,
  "shadow.ringMd": shadowSwatch.ringMd,
  "shadow.ringLg": shadowSwatch.ringLg,
};

const radiusSwatch = stylex.create({
  sm: { borderRadius: radius.sm, ["cornerShape"]: corner.squircle },
  md: { borderRadius: radius.md, ["cornerShape"]: corner.squircle },
  control: { borderRadius: radius.control, ["cornerShape"]: corner.squircle },
  lg: { borderRadius: radius.lg, ["cornerShape"]: corner.squircle },
  popup: { borderRadius: radius.popup, ["cornerShape"]: corner.squircle },
  xl: { borderRadius: radius.xl, ["cornerShape"]: corner.squircle },
  xxl: { borderRadius: radius.xxl, ["cornerShape"]: corner.squircle },
  capsule: { borderRadius: radius.capsule, ["cornerShape"]: corner.squircle },
  pill: { borderRadius: radius.pill },
});

const RADIUS_SWATCH: Record<RadiusToken, stylex.StyleXStyles> = {
  "radius.sm": radiusSwatch.sm,
  "radius.md": radiusSwatch.md,
  "radius.control": radiusSwatch.control,
  "radius.lg": radiusSwatch.lg,
  "radius.popup": radiusSwatch.popup,
  "radius.xl": radiusSwatch.xl,
  "radius.xxl": radiusSwatch.xxl,
  "radius.capsule": radiusSwatch.capsule,
  "radius.pill": radiusSwatch.pill,
};
