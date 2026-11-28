import { useState, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { useIsPhone } from "../../hooks/useIsPhone";
import { useVoiceAudioDevices } from "../../hooks/useVoiceAudioDevices";
import type { VoiceAudioDevice } from "../../lib/os1-shell";
import { voiceAudioDeviceRows } from "../../lib/voice-audio-menu";
import {
  readVoiceAudioSettings,
  resolveVoiceAudioDevice,
  voiceAudioBridge,
  writeVoiceAudioSettings,
  type VoiceAudioSettings,
} from "../../lib/voice-audio-settings";
import { Button } from "../../ui/button";
import { Menu } from "../../ui/menu";
import { color, leading, space, text, weight } from "../../ui/tokens.stylex";
import { Tooltip } from "../../ui/tooltip";
import { IconChevronDown } from "../icons";

/**
 * Audio routing on the Mac desktop shell: which microphone (and, for a
 * call, which output) the next dictation or call uses, and whether other
 * apps' audio is lowered while someone speaks. The choices are one shared
 * preference, set in Settings (settings/VoiceAudioSection) and reachable
 * during a call from a small chevron, so the idle composer carries no extra
 * button. Dictation's pill has no chevron.
 *
 * Nothing here renders unless the shell
 * exposes `window.os1.voiceAudio`, so the web, phone and older shells are
 * untouched. Devices come from the native bridge, which lists names without
 * opening the microphone, and are only asked for while the menu is open.
 */

const DUCKING_LABEL = "Lower other audio during speech";
// Off is not a promise of silence from the system: macOS keeps the least
// fade it allows, so the copy says "least", not "none".
const DUCKING_OFF_NOTE = "Off keeps the least fade macOS allows.";
const DUCKING_REQUIREMENT = "Requires macOS 14 or later.";
const SAVE_FAILED = "Couldn't save. Applies in this window only.";
const SHARED_HINT = "Shared by dictation and calls. Applies next time.";

const styles = stylex.create({
  /** The toolbar squeezes its children; this circle keeps its size. */
  trigger: { flexShrink: 0 },
  /** A line of guidance between rows, aligned with their labels. */
  note: {
    margin: 0,
    paddingInline: space.s8,
    paddingBlock: space.s4,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.dim,
  },
  warn: { color: color.yellow },
  /** A device row: its name, and a note under it when there is one. */
  device: {
    display: "flex",
    flexGrow: 1,
    minWidth: 0,
    flexDirection: "column",
  },
  deviceNote: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  /** The picked output, trailing the submenu row's label. */
  value: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    color: color.dim,
  },
});

function MenuNote({
  tone = "dim",
  children,
}: {
  tone?: "dim" | "warn";
  children: ReactNode;
}) {
  return (
    <p {...stylex.props(styles.note, tone === "warn" && styles.warn)}>
      {children}
    </p>
  );
}

function DeviceRadioGroup({
  kind,
  value,
  devices,
  onChange,
}: {
  kind: "microphone" | "output";
  value: string;
  devices: VoiceAudioDevice[] | null;
  onChange: (id: string) => void;
}) {
  return (
    <Menu.RadioGroup
      value={value}
      onValueChange={(next) => onChange(String(next))}
    >
      {voiceAudioDeviceRows(value, devices, kind).map((row) => (
        <Menu.RadioItem key={row.id} value={row.id} disabled={row.disabled}>
          <span {...stylex.props(styles.device)}>
            <Menu.Label>{row.label}</Menu.Label>
            {row.note && (
              <span {...stylex.props(styles.deviceNote)}>{row.note}</span>
            )}
          </span>
          <Menu.Check on={row.id === value} />
        </Menu.RadioItem>
      ))}
    </Menu.RadioGroup>
  );
}

/** The menu's rows. Mounted only while the menu is open, so each opening
 *  reads the stored choice afresh (a change made from the other menu
 *  shows here) and asks the shell for its devices only then. */
function VoiceAudioMenuContent({
  mode,
}: {
  mode: "dictation" | "conversation";
}) {
  const [settings, setSettings] = useState(readVoiceAudioSettings);
  const [saveFailed, setSaveFailed] = useState(false);
  const { state, refresh } = useVoiceAudioDevices();
  // A phone-width window gets the output list as a submenu so the menu
  // stays one screen tall.
  const compact = useIsPhone();
  const list = state.devices;
  // Unknown until the list arrives; only a known "no" disables the row, so
  // it does not flicker off and on while loading.
  const duckingSupported = list ? list.advancedDucking : true;
  const loading = state.status === "loading";
  function update(next: VoiceAudioSettings) {
    setSettings(next);
    setSaveFailed(!writeVoiceAudioSettings(next));
  }
  const output = (
    <DeviceRadioGroup
      kind="output"
      value={settings.outputDeviceId}
      devices={list?.outputs ?? null}
      onChange={(outputDeviceId) => update({ ...settings, outputDeviceId })}
    />
  );
  return (
    <>
      <Menu.Group>
        <Menu.GroupLabel>Microphone</Menu.GroupLabel>
        <DeviceRadioGroup
          kind="microphone"
          value={settings.inputDeviceId}
          devices={list?.inputs ?? null}
          onChange={(inputDeviceId) => update({ ...settings, inputDeviceId })}
        />
      </Menu.Group>
      {mode === "conversation" && (
        <>
          <Menu.Separator />
          {compact ? (
            <Menu.SubmenuRoot>
              <Menu.SubmenuTrigger>
                <Menu.Label>Output</Menu.Label>
                <span {...stylex.props(styles.value)}>
                  {
                    resolveVoiceAudioDevice(
                      settings.outputDeviceId,
                      list?.outputs ?? null,
                      "output",
                    ).label
                  }
                </span>
                <Menu.SubmenuArrow />
              </Menu.SubmenuTrigger>
              <Menu.Popup>{output}</Menu.Popup>
            </Menu.SubmenuRoot>
          ) : (
            <Menu.Group>
              <Menu.GroupLabel>Output</Menu.GroupLabel>
              {output}
            </Menu.Group>
          )}
        </>
      )}
      <Menu.Separator />
      <Menu.CheckboxItem
        checked={duckingSupported && settings.ducking}
        disabled={!duckingSupported}
        onCheckedChange={(ducking) => update({ ...settings, ducking })}
      >
        <Menu.Label>{DUCKING_LABEL}</Menu.Label>
        <Menu.Check on={duckingSupported && settings.ducking} />
      </Menu.CheckboxItem>
      <MenuNote>
        {duckingSupported ? DUCKING_OFF_NOTE : DUCKING_REQUIREMENT}
      </MenuNote>
      <Menu.Separator />
      {state.status === "error" ? (
        <>
          <MenuNote tone="warn">
            Couldn't list audio devices. Your saved choices are kept.
          </MenuNote>
          <Menu.Item closeOnClick={false} onClick={refresh}>
            Try again
          </Menu.Item>
        </>
      ) : (
        <Menu.Item closeOnClick={false} disabled={loading} onClick={refresh}>
          {loading ? "Checking devices…" : "Refresh devices"}
        </Menu.Item>
      )}
      {saveFailed && <MenuNote tone="warn">{SAVE_FAILED}</MenuNote>}
      <MenuNote>{SHARED_HINT}</MenuNote>
    </>
  );
}

/**
 * The audio options menu for a live dictation (`mode="dictation"`) or call
 * (`mode="conversation"`, which also offers the output). It renders nothing
 * unless the Mac shell exposes the native bridge, so the web, phone and older
 * shells draw no button.
 */
export function VoiceAudioOptions({
  mode,
}: {
  mode: "dictation" | "conversation";
}) {
  if (!voiceAudioBridge()) return null;
  const label =
    mode === "dictation" ? "Dictation audio options" : "Call audio options";
  return (
    <Menu.Root modal={false}>
      <Tooltip label={label}>
        {/* It only exists while dictation or a call is live, so it sits
            beside the controls that end them rather than on the idle mic. */}
        <Menu.Trigger
          render={
            <Button
              variant="ghost"
              size="md"
              icon={<IconChevronDown size={20} />}
              xstyle={styles.trigger}
            />
          }
          aria-label={label}
          // The composer toolbar cancels pointerdown at phone width so a tap
          // does not blur the textarea, which also suppresses the mousedown
          // Base UI opens this menu on. Keep this press out of that guard.
          onPointerDown={(event) => event.stopPropagation()}
        />
      </Tooltip>
      <Menu.Popup align="end">
        <VoiceAudioMenuContent mode={mode} />
      </Menu.Popup>
    </Menu.Root>
  );
}
