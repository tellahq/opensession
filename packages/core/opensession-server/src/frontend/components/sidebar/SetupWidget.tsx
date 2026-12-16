import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import { useSetupStatus } from "../../hooks/useSetupStatus";
import type { SettingsSectionKey } from "../../lib/settings-sections";
import {
  dismissSetupWidget,
  setupWidgetDismissed,
  setupWidgetItems,
  visibleSetupWidgetItems,
  type SetupWidgetItem,
} from "../../lib/setup-widget";
import { Button } from "../../ui/button";
import { SELECTABLE } from "../../ui/dialog-styles";
import { focusStyles } from "../../ui/focus-styles";
import { sx } from "../../ui/sx";
import { Tooltip } from "../../ui/tooltip";
import {
  IconBranches,
  IconCheck,
  IconCheckCircleFilled,
  IconChevronRight,
  IconConnections,
  IconGlobe,
  IconMessage,
  IconPeople,
  IconPlug,
  IconServer,
  "IconShapes" as IconModels,
  IconX,
} from "../icons";
import { ListRow } from "../../ui/list-row";
import {
  color,
  controlHeight,
  corner,
  geometry,
  layer,
  leading,
  media,
  motion,
  radius,
  shadow,
  space,
  stroke,
  text,
  weight,
} from "../../ui/tokens.stylex";
import { sidebarClearance } from "../../lib/sidebar.stylex";
import { useManagesOrganization } from "../UserPicker";

const pressable = {
  transitionProperty: "background-color, color, scale",
  transitionTimingFunction: motion.ease,
  transitionDuration: motion.micro,
  backgroundColor: {
    default: null,
    ":hover": { default: null, [media.hover]: color.hover },
  },
  scale: { default: null, ":active": motion.pressScale },
} as const;

const styles = stylex.create({
  step: {
    display: "flex",
    minHeight: {
      default: controlHeight.lg,
      [media.phone]: controlHeight.touch,
    },
    width: "100%",
    alignItems: "center",
    gap: space.s6,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s6,
    textAlign: "left",
    fontSize: text.label,
    fontWeight: weight.medium,
    ...pressable,
  },
  dim: { color: color.dim },
  fg: { color: color.fg },
  stepIcon: {
    display: "flex",
    width: geometry.popupRow,
    height: geometry.popupRow,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    color: color.dim,
  },
  label: {
    minWidth: 0,
    flex: "1 1 0%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  checkDone: { marginRight: space.s4, flexShrink: 0, color: color.accentInk },
  checkTodo: {
    marginRight: space.s4,
    display: "flex",
    width: controlHeight.xs,
    height: controlHeight.xs,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.line,
    color: color.transparent,
  },
  plate: {
    borderStyle: "solid",
    borderWidth: stroke.hairline,
    borderColor: color.dividerSoft,
    backgroundColor: color.popupGlass,
    backdropFilter: "var(--popup-blur)",
    boxShadow: shadow.sm,
    ["cornerShape"]: corner.squircle,
  },
  pill: {
    marginInline: space.s8,
    marginBottom: space.s8,
    display: "flex",
    flex: "none",
    alignItems: "center",
    gap: space.s8,
    borderRadius: radius.card,
    paddingBlock: space.s6,
    paddingRight: space.s6,
    paddingLeft: space.s12,
  },
  pillText: {
    display: "flex",
    minWidth: 0,
    flex: "1 1 0%",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: space.s2,
  },
  pillTitle: {
    maxWidth: "100%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.medium,
    lineHeight: leading.tight,
    color: color.fg,
  },
  pillCount: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.tight,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  pillActions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s4,
  },
  panel: {
    zIndex: layer.shellOverlay,
    flex: "none",
    borderRadius: radius.card,
    padding: space.s8,
  },
  panelDesktop: { marginInline: space.s8, marginBottom: space.s8 },
  panelPhone: {
    marginInline: space.s12,
    marginTop: space.s12,
    marginBottom: sidebarClearance.fab,
  },
  head: {
    display: "flex",
    minHeight: controlHeight.xl,
    alignItems: "center",
    gap: space.s8,
    paddingLeft: space.s8,
  },
  title: {
    margin: 0,
    flexShrink: 0,
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  progress: {
    marginLeft: "auto",
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: space.s8,
  },
  track: {
    height: space.s4,
    width: controlHeight.md,
    overflow: "hidden",
    borderRadius: radius.capsule,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.active,
  },
  fill: {
    height: "100%",
    borderRadius: radius.capsule,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.accent,
  },
  count: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
    fontVariantNumeric: "tabular-nums",
  },
  shrink0: { flexShrink: 0 },
  completed: {
    display: "flex",
    minHeight: {
      default: controlHeight.xl,
      [media.phone]: controlHeight.touch,
    },
    width: "100%",
    alignItems: "center",
    gap: space.s8,
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    paddingInline: space.s8,
    textAlign: "left",
    fontSize: text.label,
    fontWeight: weight.medium,
    color: {
      default: color.dim,
      ":hover": { default: null, [media.hover]: color.fg },
    },
    ...pressable,
  },
  completedCheck: {
    marginLeft: space.s4,
    flexShrink: 0,
    color: color.accentInk,
  },
  chevron: {
    marginRight: space.s2,
    flexShrink: 0,
    transitionProperty: "transform, translate, scale, rotate",
    transitionTimingFunction: motion.ease,
    transitionDuration: motion.micro,
  },
  chevronOpen: { rotate: "90deg" },
  column: { display: "flex", flexDirection: "column" },
});

function SetupStepIcon({ id }: { id: SetupWidgetItem["id"] }) {
  switch (id) {
    case "server":
      return <IconServer size={20} />;
    case "github":
      return <IconConnections size={20} />;
    case "models":
      return <IconModels size={20} />;
    case "repository":
      return <IconBranches size={20} />;
    case "domain":
      return <IconGlobe size={20} />;
    case "tools":
      return <IconPlug size={20} />;
    case "members":
      return <IconPeople size={20} />;
    case "session":
      return <IconMessage size={20} />;
  }
}

function SetupStep({
  item,
  complete,
  onOpenSettings,
  onNewSession,
}: {
  item: SetupWidgetItem;
  complete: boolean;
  onOpenSettings: (section?: SettingsSectionKey) => void;
  onNewSession: () => void;
}) {
  return (
    <ListRow
      variant="bare"
      type="button"
      xstyle={[
        styles.step,
        complete ? styles.dim : styles.fg,
        focusStyles.ring,
      ]}
      onClick={() =>
        item.target === "new-session"
          ? onNewSession()
          : onOpenSettings(item.target)
      }
    >
      <span {...stylex.props(styles.stepIcon)} aria-hidden="true">
        <SetupStepIcon id={item.id} />
      </span>
      <span {...stylex.props(styles.label)}>{item.label}</span>
      {complete ? (
        <IconCheckCircleFilled
          size={20}
          {...stylex.props(styles.checkDone)}
          aria-hidden="true"
        />
      ) : (
        <span {...stylex.props(styles.checkTodo)} aria-hidden="true">
          <IconCheck size={20} />
        </span>
      )}
    </ListRow>
  );
}

export function SetupWidget({
  placement,
  hasCreatedSession,
  onOpenSettings,
  onNewSession,
}: {
  placement: "desktop" | "phone";
  hasCreatedSession: boolean;
  onOpenSettings: (section?: SettingsSectionKey) => void;
  onNewSession: () => void;
}) {
  const [dismissed, setDismissed] = useState(setupWidgetDismissed);
  const [completedOpen, setCompletedOpen] = useState(false);
  const [desktopOpen, setDesktopOpen] = useState(false);
  const setup = useSetupStatus();
  // Every step sets up the organization, which is an admin's to do.
  const manages = useManagesOrganization();
  if (dismissed || !manages || !setup.status) return null;

  const items = setupWidgetItems(setup.status, hasCreatedSession);
  const completed = items.filter((item) => item.complete);
  if (completed.length === items.length) return null;
  const visibleItems = visibleSetupWidgetItems(items);

  const progress = (completed.length / items.length) * 100;
  const completedLabel = `${completed.length} ${completed.length === 1 ? "step" : "steps"} checked`;

  if (placement === "desktop" && !desktopOpen) {
    return (
      <aside
        aria-label="Get started"
        {...stylex.props(styles.plate, styles.pill)}
        onPointerEnter={() => void setup.refetch()}
        onFocusCapture={() => void setup.refetch()}
      >
        <div {...stylex.props(styles.pillText)}>
          <span {...sx(styles.pillTitle, SELECTABLE)}>Get started</span>
          <span {...stylex.props(styles.pillCount)}>
            {completed.length} of {items.length}
          </span>
        </div>
        <div {...stylex.props(styles.pillActions)}>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setDesktopOpen(true)}
          >
            Open
          </Button>
          <Tooltip label="Dismiss" side="top">
            <Button
              variant="ghost"
              size="sm"
              icon={<IconX size={20} />}
              aria-label="Dismiss setup checklist"
              onClick={() => {
                dismissSetupWidget();
                setDismissed(true);
              }}
            />
          </Tooltip>
        </div>
      </aside>
    );
  }

  return (
    <aside
      aria-labelledby="sidebar-setup-title"
      {...stylex.props(
        styles.plate,
        styles.panel,
        placement === "desktop" ? styles.panelDesktop : styles.panelPhone,
      )}
      style={placement === "phone" ? { order: 100 } : undefined}
      onPointerEnter={() => void setup.refetch()}
      onFocusCapture={() => void setup.refetch()}
    >
      <div {...stylex.props(styles.head)}>
        <h2 id="sidebar-setup-title" {...stylex.props(styles.title)}>
          Get started
        </h2>
        <div {...stylex.props(styles.progress)}>
          <div
            role="progressbar"
            aria-label="Setup progress"
            aria-valuemin={0}
            aria-valuemax={items.length}
            aria-valuenow={completed.length}
            {...stylex.props(styles.track)}
          >
            <div
              {...stylex.props(styles.fill)}
              style={{ width: `${progress}%` }}
            />
          </div>
          <span {...stylex.props(styles.count)}>
            {completed.length} of {items.length}
          </span>
        </div>
        <Tooltip label="Dismiss">
          <Button
            variant="quiet"
            size="xl"
            xstyle={styles.shrink0}
            aria-label="Dismiss setup checklist"
            icon={<IconX size={20} />}
            onClick={() => {
              dismissSetupWidget();
              setDismissed(true);
            }}
          />
        </Tooltip>
      </div>

      {completed.length > 0 && (
        <div>
          <ListRow
            variant="bare"
            type="button"
            aria-expanded={completedOpen}
            xstyle={[styles.completed, focusStyles.ring]}
            onClick={() => setCompletedOpen((open) => !open)}
          >
            <IconCheckCircleFilled
              size={20}
              {...stylex.props(styles.completedCheck)}
            />
            <span {...stylex.props(styles.label)}>{completedLabel}</span>
            <IconChevronRight
              size={20}
              {...stylex.props(
                styles.chevron,
                completedOpen && styles.chevronOpen,
              )}
            />
          </ListRow>
          {completedOpen && (
            <div {...stylex.props(styles.column)}>
              {completed.map((item) => (
                <SetupStep
                  key={item.id}
                  item={item}
                  complete
                  onOpenSettings={onOpenSettings}
                  onNewSession={onNewSession}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <div {...stylex.props(styles.column)}>
        {visibleItems.map((item) => (
          <SetupStep
            key={item.id}
            item={item}
            complete={false}
            onOpenSettings={onOpenSettings}
            onNewSession={onNewSession}
          />
        ))}
      </div>
    </aside>
  );
}
