import * as stylex from "@stylexjs/stylex";
import React, { useEffect, useState } from "react";
import {
  fetchInstanceIdentity,
  removeAgentIcon,
  saveInstanceIdentity,
  uploadAgentIcon,
  type InstanceIdentityDto,
} from "../lib/api";
import { AGENT_NAME, DEFAULT_AGENT_ICON_URL, PRODUCT_NAME } from "../lib/brand";
import { pngFromImageFile } from "../lib/icon-image";
import { PictureEditor } from "./settings/PictureEditor";
import { errorMessage } from "../lib/error-message";
import { Field, Input } from "../ui/input";
import {
  SettingRow,
  SettingRowControl,
  SettingRowDescription,
  SettingRowText,
  SettingRowTitle,
} from "../ui/settings";
import { toast } from "../ui/toast";
import {
  color,
  geometry,
  leading,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";

// What this instance and its agent are called. These rows sit inside the
// organization card, so Setup and Workspace > General both show one section.

/** One identity field: saves on blur or Enter, reverts on Escape or failure. */
function IdentityInput({
  label,
  value,
  placeholder,
  onSave,
  wide = false,
}: {
  label: string;
  value: string;
  placeholder: string;
  onSave: (next: string) => Promise<void>;
  /** Fill the field's column (onboarding) rather than the settings width. */
  wide?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(value), [value]);
  const commit = async () => {
    const next = draft.trim();
    if (saving) return;
    if (next === value) {
      setDraft(value);
      return;
    }
    setSaving(true);
    try {
      await onSave(next);
    } catch {
      // The owning save handler shows the error; this boundary only restores
      // the last persisted value.
      setDraft(value);
    }
    setSaving(false);
  };
  const input = (
    <Input
      // Onboarding's large full-width field, over the step's own 36px.
      xstyle={wide ? styles.inputLarge : undefined}
      value={draft}
      disabled={saving}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        else if (e.key === "Escape") setDraft(value);
      }}
      placeholder={placeholder}
      aria-label={label}
    />
  );
  // The settings width is a box around the field rather than a class on it:
  // the field's own width is 100%, and two StyleX widths on one element
  // would be settled by stylesheet order.
  return wide ? input : <div {...stylex.props(styles.input)}>{input}</div>;
}

/** The instance's own names, as rows. They live inside the organization card
 *  so setup and settings show one section rather than two near-identical ones. */
export function IdentityRows({
  showProductName = true,
  rowClassName,
  compact = false,
}: {
  showProductName?: boolean;
  rowClassName?: string;
  compact?: boolean;
} = {}) {
  const [identity, setIdentity] = useState<InstanceIdentityDto | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const dto = await fetchInstanceIdentity();
        if (!cancelled) setIdentity(dto);
      } catch (error) {
        if (!cancelled) {
          toast(errorMessage(error, "Failed to load identity"), {
            variant: "error",
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const save = async (patch: {
    personaName?: string;
    productName?: string;
  }) => {
    try {
      setIdentity(await saveInstanceIdentity(patch));
      toast("Saved. Open tabs update after the next rebuild.", {
        variant: "success",
      });
    } catch (error) {
      toast(errorMessage(error, "Failed to save"), { variant: "error" });
      throw error;
    }
  };

  const [pictureBusy, setPictureBusy] = useState(false);
  const changePicture = async (
    work: () => Promise<InstanceIdentityDto>,
    message: string,
  ) => {
    if (pictureBusy) return;
    setPictureBusy(true);
    try {
      setIdentity(await work());
      toast(message, { variant: "success" });
    } catch (error) {
      toast(errorMessage(error, "Couldn’t save the agent picture"), {
        variant: "error",
      });
    }
    setPictureBusy(false);
  };

  if (compact) {
    return (
      <Field label={<span {...stylex.props(styles.label)}>Agent name</span>}>
        <IdentityInput
          label="Agent name"
          value={identity?.personaName ?? AGENT_NAME}
          placeholder="Assistant"
          onSave={(next) => save({ personaName: next })}
          wide
        />
        <span {...stylex.props(styles.caption, styles.captionOnboarding)}>
          Shown in prompts, Slack messages, and the app.
        </span>
      </Field>
    );
  }

  return (
    <>
      <SettingRow className={rowClassName}>
        <SettingRowText>
          <SettingRowTitle>Agent name</SettingRowTitle>
          <SettingRowDescription>
            Shown in prompts, Slack messages, and the app.
          </SettingRowDescription>
        </SettingRowText>
        <IdentityInput
          label="Agent name"
          value={identity?.personaName ?? AGENT_NAME}
          placeholder="Assistant"
          onSave={(next) => save({ personaName: next })}
        />
      </SettingRow>
      <SettingRow className={rowClassName}>
        <SettingRowText>
          <SettingRowTitle>Agent picture</SettingRowTitle>
          <SettingRowDescription>
            Shown on the agent’s pull requests and reviews.
          </SettingRowDescription>
        </SettingRowText>
        <SettingRowControl>
          <PictureEditor
            src={identity?.agentIconUrl || DEFAULT_AGENT_ICON_URL}
            noun="agent picture"
            removable={!!identity?.agentIconUrl}
            busy={pictureBusy || !identity}
            onPick={(file) =>
              void changePicture(
                async () => uploadAgentIcon(await pngFromImageFile(file)),
                "Agent picture updated.",
              )
            }
            onRemove={() =>
              void changePicture(removeAgentIcon, "Agent picture removed.")
            }
          />
        </SettingRowControl>
      </SettingRow>
      {showProductName && (
        <SettingRow className={rowClassName}>
          <SettingRowText>
            <SettingRowTitle>Product name</SettingRowTitle>
            <SettingRowDescription>
              Shown in titles and headings.
            </SettingRowDescription>
          </SettingRowText>
          <IdentityInput
            label="Product name"
            value={identity?.productName ?? PRODUCT_NAME}
            placeholder="Open Session"
            onSave={(next) => save({ productName: next })}
          />
        </SettingRow>
      )}
    </>
  );
}

const styles = stylex.create({
  /** The width every name field in a settings row takes (the organization
   *  name beside these is the same), so their edges line up down the card. */
  input: { width: geometry.popupMinWidth, maxWidth: "100%" },
  inputLarge: {
    height: space.s48,
    minHeight: space.s48,
    width: "100%",
    paddingInline: space.s14,
  },
  label: { color: color.fg },
  caption: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  // Compact is first run's step, where the caption opens up.
  captionOnboarding: { lineHeight: leading.body },
});
