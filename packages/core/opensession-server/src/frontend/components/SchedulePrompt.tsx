import * as stylex from "@stylexjs/stylex";
import { popup } from "../ui/popup-styles";
import { CountBadge } from "../ui/badge";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchScheduledPrompts,
  createScheduledPromptApi,
  deleteScheduledPromptApi,
  type ScheduledPrompt,
} from "../lib/api";
import { getCurrentUser } from "./UserPicker";
import { IconClock, IconX } from "./icons";
import { composer } from "../ui/composer-styles";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Modal } from "../ui/modal";
import { ComposerPressButton } from "../ui/composer-press-button";
import { errorMessage } from "../lib/error-message";
import { InlineAlert } from "../ui/state";
import { clockOptions } from "../lib/time";
import { schedule as scheduleGeometry } from "../lib/composer.stylex";
import { color, media, space, stroke, text, weight } from "../ui/tokens.stylex";

const styles = stylex.create({
  /** Positioned: the send-later menu below hangs off it. */
  root: { position: "relative", display: "block", width: "100%" },
  /** `relative` anchors the pending count. */
  row: { position: "relative" },
  pendingList: {
    marginBottom: space.s2,
    display: "flex",
    flexDirection: "column",
    gap: stroke.hairline,
    borderBottomStyle: "solid",
    borderBottomWidth: stroke.hairline,
    borderBottomColor: color.line,
    paddingBottom: space.s4,
  },
  pending: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s8,
    paddingInline: space.s8,
    paddingBlock: space.s2,
    fontSize: text.meta,
  },
  when: { flexShrink: 0, fontWeight: weight.strong, color: color.yellow },
  prompt: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.dim,
  },
  cancel: { marginInlineStart: "auto" },
  error: {
    paddingInline: space.s8,
    paddingTop: space.s4,
    paddingBottom: space.s2,
  },
  fields: { display: "flex", gap: space.s8 },
  date: { minWidth: 0, flex: "1 1 0%" },
  time: {
    width: {
      default: scheduleGeometry.time,
      [media.phone]: scheduleGeometry.timePhone,
    },
    flex: "none",
  },
});

/** "in 45m" / "in 3h" / "in 2d" for a future instant (short form). */
function inTime(iso: string): string {
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return "now";
  if (diff < 3_600_000) return `in ${Math.max(1, Math.round(diff / 60_000))}m`;
  if (diff < 86_400_000) return `in ${Math.round(diff / 3_600_000)}h`;
  return `in ${Math.round(diff / 86_400_000)}d`;
}

const pad = (n: number) => String(n).padStart(2, "0");
const fmtTime = (d: Date) =>
  d.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    ...clockOptions(),
  });
const toDateInput = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * Composer "send later": schedules the *current composer draft* for this
 * session at a chosen time (Slack-style). Due prompts are delivered
 * server-side through the normal prompt path (steer / queue / fresh turn), so
 * they behave exactly like typing at that moment.
 *
 * Renders as a row in the send button's menu that opens a small menu of
 * contextual quick picks ("Tomorrow at 9:00 AM", …) plus a "Custom time"
 * entry that opens a date/time dialog. The picks are disabled while the draft
 * is empty: there is nothing to schedule.
 */
export function SchedulePromptButton({
  sessionId,
  text,
  disabled,
  onScheduled,
}: {
  sessionId: string;
  /** Current composer draft — the message that gets scheduled. */
  text: string;
  disabled?: boolean;
  /** Called after a successful schedule so the composer can clear its draft. */
  onScheduled?: () => void;
  /** The one form: a row in the send button's menu. */
  variant?: "menu-item";
}) {
  const [open, setOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [pending, setPending] = useState<ScheduledPrompt[]>([]);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const hasText = text.trim().length > 0;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  // Stable per session: setters + module fns otherwise.
  const load = useCallback(
    () =>
      fetchScheduledPrompts(sessionId)
        .then(setPending)
        .catch(() => {}),
    [sessionId],
  );

  useEffect(() => {
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [load]);

  // Close the menu on an outside click or Escape. The dialog closes itself.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (
        open &&
        rootRef.current &&
        !rootRef.current.contains(e.target instanceof Node ? e.target : null)
      )
        setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Contextual quick picks (Slack-style): later today, tomorrow, next Monday —
  // all at sensible hours, de-duped and always in the future.
  function quickOptions(): { label: string; at: Date }[] {
    const now = new Date();
    const out: { label: string; at: Date }[] = [];
    const seen = new Set<string>();
    const add = (label: string, at: Date) => {
      const k = at.toISOString();
      if (at.getTime() > now.getTime() + 30_000 && !seen.has(k)) {
        seen.add(k);
        out.push({ label, at });
      }
    };
    const today6pm = new Date(now);
    today6pm.setHours(18, 0, 0, 0);
    add(`Today at ${fmtTime(today6pm)}`, today6pm);
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
    add(`Tomorrow at ${fmtTime(tomorrow)}`, tomorrow);
    const monday = new Date(now);
    monday.setDate(now.getDate() + ((8 - monday.getDay()) % 7 || 7));
    monday.setHours(9, 0, 0, 0);
    add(
      `${monday.toLocaleDateString([], { weekday: "long" })} at ${fmtTime(monday)}`,
      monday,
    );
    return out.slice(0, 3);
  }

  async function schedule(at: Date) {
    const prompt = text.trim();
    if (!prompt || saving) return;
    setSaving(true);
    setError(null);
    await (async () => {
      await createScheduledPromptApi(sessionId, {
        prompt,
        at: at.toISOString(),
        user: getCurrentUser(),
      });
      setOpen(false);
      setCustomOpen(false);
      onScheduled?.();
      await load();
    })().catch(async (error) => {
      setError(errorMessage(error, "Failed to schedule prompt"));
    });
    setSaving(false);
  }

  function openCustom() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    setDate(toDateInput(d));
    setTime("09:00");
    setError(null);
    setOpen(false);
    setCustomOpen(true);
  }

  function scheduleCustom() {
    if (!date || !time) return;
    const at = new Date(`${date}T${time}`);
    if (isNaN(at.getTime())) {
      setError("Pick a valid date and time.");
      return;
    }
    if (at.getTime() <= Date.now()) {
      setError("Pick a time in the future.");
      return;
    }
    void schedule(at);
  }

  return (
    // Positioned: the send-later menu below hangs off it.
    <div ref={rootRef} {...stylex.props(styles.root)}>
      {/* The menu's own rows are composer press buttons: hand-built rather
          than a Base UI menu, so opening them keeps the phone keyboard up. */}
      <ComposerPressButton
        type="button"
        // The shared menu row; `relative` anchors the pending count.
        {...stylex.props(popup.item, popup.plainItem, styles.row)}
        onPress={() => setOpen(!open)}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Schedule for later"
        aria-label="Schedule for later"
      >
        <span {...stylex.props(popup.itemGlyph)}>
          <IconClock size={20} />
        </span>
        <span>Schedule message</span>
        {pending.length > 0 && (
          <CountBadge count={pending.length} tone="warning" />
        )}
      </ComposerPressButton>

      {open && (
        <div
          {...stylex.props(
            popup.surface,
            popup.scroll,
            composer.menu,
            composer.menuRight,
          )}
          role="menu"
        >
          {/* Pending scheduled messages, listed above the picks with a cancel. */}
          {pending.length > 0 && (
            <div {...stylex.props(styles.pendingList)}>
              {pending.map((p) => (
                <div key={p.id} {...stylex.props(styles.pending)}>
                  <span
                    {...stylex.props(styles.when)}
                    title={new Date(p.at).toLocaleString()}
                  >
                    {inTime(p.at)}
                  </span>
                  <span {...stylex.props(styles.prompt)} title={p.prompt}>
                    {p.prompt}
                  </span>
                  <Button
                    variant="quiet"
                    size="sm"
                    xstyle={styles.cancel}
                    title="Cancel this scheduled message"
                    aria-label="Cancel this scheduled message"
                    icon={<IconX size={20} />}
                    onClick={async () => {
                      await (async () => {
                        await deleteScheduledPromptApi(p.id);
                        load();
                      })().catch(async () => {});
                    }}
                  />
                </div>
              ))}
            </div>
          )}

          <div {...stylex.props(popup.groupLabel, popup.groupLabelSpaced)}>
            Schedule message
          </div>
          {quickOptions().map((o) => (
            <ComposerPressButton
              key={o.at.toISOString()}
              type="button"
              role="menuitem"
              {...stylex.props(popup.item, popup.plainItem)}
              onPress={() => void schedule(o.at)}
              disabled={saving || !hasText}
            >
              {o.label}
            </ComposerPressButton>
          ))}
          <div role="separator" {...stylex.props(popup.separator)} />
          <ComposerPressButton
            type="button"
            role="menuitem"
            {...stylex.props(popup.item, popup.plainItem)}
            onPress={openCustom}
            disabled={!hasText}
          >
            Custom time
          </ComposerPressButton>
          {error && !customOpen && (
            <div {...stylex.props(styles.error)}>
              <InlineAlert appearance="plain">{error}</InlineAlert>
            </div>
          )}
        </div>
      )}

      <Modal.Root open={customOpen} onOpenChange={setCustomOpen}>
        {/* The class name stays: SessionViewer and Sidebar look for an open
            overlay by this selector before taking a global key. */}
        <Modal.Content className="composer-schedule-modal-backdrop">
          <Modal.Header
            title="Schedule message"
            description={`Time zone: ${tz}`}
          />
          <div {...stylex.props(styles.fields)}>
            <Input
              type="date"
              aria-label="Date"
              value={date}
              min={toDateInput(new Date())}
              onChange={(e) => setDate(e.target.value)}
              xstyle={styles.date}
            />
            <Input
              type="time"
              aria-label="Time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              xstyle={styles.time}
            />
          </div>
          {error && <InlineAlert appearance="plain">{error}</InlineAlert>}
          <Modal.Footer>
            <Modal.Close render={<Button variant="ghost">Cancel</Button>} />
            <Button
              variant="primary"
              onClick={scheduleCustom}
              disabled={saving || !date || !time}
            >
              {saving ? "Scheduling…" : "Schedule message"}
            </Button>
          </Modal.Footer>
        </Modal.Content>
      </Modal.Root>
    </div>
  );
}
