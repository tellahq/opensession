import * as React from "react";
import * as stylex from "@stylexjs/stylex";
import { field } from "./field-styles";
import { SettingsOnboarding } from "./settings-onboarding";
import { sx, type Styles } from "./sx";
import {
  color,
  controlHeight,
  leading,
  media,
  space,
  text,
  weight,
} from "./tokens.stylex";

const styles = stylex.create({
  field: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    gap: space.s6,
  },
  label: { fontSize: text.label, fontWeight: weight.medium, color: color.dim },
  /** A draft typed straight onto its surface (a composer, a reply box):
   *  no well, no edge, no padding of its own, the body size. The surface it
   *  sits on is the field; the caller places it. */
  bare: {
    display: "block",
    width: "100%",
    resize: "none",
    borderStyle: "none",
    backgroundColor: "transparent",
    padding: space.s0,
    outlineStyle: "none",
    fontSize: { default: text.body, [media.phone]: text.inputPhone },
    lineHeight: leading.body,
    color: { default: color.fg, "::placeholder": color.faint },
  },
  // An Input's bare look: the size's height and type without the well.
  inputBare: {
    borderStyle: "none",
    backgroundColor: color.transparent,
    paddingInline: space.s0,
  },
  // First run (`SettingsOnboarding`): every field is 36px at body size. A
  // phone keeps a single-line field's 44px touch height over that floor, and
  // its no-zoom text size. Merged after the size, before the caller's xstyle.
  inputOnboarding: {
    height: { default: controlHeight.lg, [media.phone]: controlHeight.touch },
    minHeight: controlHeight.lg,
    paddingInline: space.s12,
    fontSize: { default: text.body, [media.phone]: text.inputPhone },
    lineHeight: leading.body,
  },
  multilineOnboarding: { minHeight: controlHeight.lg },
  grid: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      [media.phone]: "repeat(1, minmax(0, 1fr))",
    },
    gap: space.s12,
  },
});

/**
 * Field primitive — the shared optics for single-line inputs, multi-line
 * editors, and native selects.
 *
 * The app had no field primitive at all: 95 raw `<input>`s each carried their
 * own class list, and they had settled on `rounded-md` (7px) while every
 * button in the app is `rounded-control` (10px). A field and the button that
 * submits it therefore sat side by side with visibly different corners — the
 * single loudest reason a form here reads as assembled from parts rather than
 * designed.
 *
 * So the heights are deliberately Button's, step for step. The corner is not:
 * buttons are pills, and a field keeps the soft `rounded-control` rect, the
 * way macOS pairs a rounded text field with a capsule button. The shape is
 * what says which is a well you type into and which a plate you press.
 *
 * The well is filled, not outlined: translucent ink that deepens under the
 * pointer and while you type, with no border and no accent ring. See
 * `field.base` in field-styles.ts.
 */

/** `inline` renames a label in place: see `field.inline`. */
type Size = "sm" | "md" | "lg" | "inline";

/**
 * The field's classes as one string, for the few natively-styled controls
 * that cannot be one of the components below (a `<select>` needing its own
 * appearance reset, a contenteditable). The caller's hook classes land last.
 */
export function fieldClasses(size: Size = "md", className?: string) {
  return sx([field.base, field[size]], className).className;
}

// `ComponentProps` rather than `ComponentPropsWithoutRef`: under React 19 a ref
// is an ordinary prop, so this is all it takes for a caller to hold onto the
// element (focus it, measure it, autosize a textarea). Written without it, the
// four sites in the app that need a ref had to fall back to `fieldClasses()` on
// a raw element — the exact copy-the-classes pattern this primitive exists to
// end.
type InputProps = Omit<React.ComponentProps<"input">, "size"> & {
  size?: Size;
  /** `bare` drops the well (edge, fill, side padding) for a field set in a
   *  surface that already is one, like a picker's search line; the size's
   *  height and type stay. */
  appearance?: "field" | "bare";
  /** StyleX merged after the primitive's own styles in one call, so it wins
   *  by argument order. Never pass StyleX through `className`. */
  xstyle?: Styles;
};

export function Input({
  className,
  size = "md",
  appearance = "field",
  xstyle,
  ...props
}: InputProps) {
  const onboarding = React.useContext(SettingsOnboarding);
  return (
    <input
      {...sx(
        [
          field.base,
          field[size],
          appearance === "bare" && styles.inputBare,
          onboarding && styles.inputOnboarding,
          xstyle,
        ],
        className,
      )}
      {...props}
    />
  );
}

type TextareaProps = React.ComponentProps<"textarea"> & {
  size?: Size;
  /** `bare` drops the well for a draft typed straight onto its surface
   *  (a composer); `size` does not apply to it. */
  appearance?: "field" | "bare";
  /** StyleX styles merged after the appearance, for a surface that owns its
   *  field's metrics (the session composer's `composer.field`). */
  xstyle?: Styles;
};

/** Multi-line entry. Vertically resizable and padded like a paragraph rather
 *  than a single line, but the same well as `Input` in every other respect. */
export function Textarea({
  className,
  size = "md",
  appearance = "field",
  xstyle,
  ...props
}: TextareaProps) {
  const onboarding = React.useContext(SettingsOnboarding);
  return (
    <textarea
      {...sx(
        [
          appearance === "bare"
            ? styles.bare
            : [field.base, field[size], size !== "inline" && field.textarea],
          onboarding && styles.multilineOnboarding,
          xstyle,
        ],
        className,
      )}
      {...props}
    />
  );
}

type SelectProps = Omit<React.ComponentProps<"select">, "size"> & {
  size?: Size;
  /** StyleX merged after the primitive's own styles in one call, so it wins
   *  by argument order. Never pass StyleX through `className`. */
  xstyle?: Styles;
};

/** Native select in the field shape. `ui/select` is the default now: it wears
 *  the same field, and it opens the app's popup rather than the platform's
 *  dropdown. Reach for this one only when you specifically want the OS picker
 *  or a native select's own keyboard behaviour (see `PaletteSelect`,
 *  `SessionSearch`). */
export function Select({
  className,
  size = "md",
  xstyle,
  ...props
}: SelectProps) {
  const onboarding = React.useContext(SettingsOnboarding);
  return (
    <select
      {...sx(
        [
          field.base,
          field[size],
          field.select,
          onboarding && styles.multilineOnboarding,
          xstyle,
        ],
        className,
      )}
      {...props}
    />
  );
}

/**
 * A labelled field: the label sitting 6px above its control, wrapped in a
 * `<label>` so the text is part of the control's hit area and name.
 *
 * Four surfaces had each written this same recipe by hand (`SetupTeam`'s
 * `dialogFieldLabelClass`, `SpinOffMenu`'s `fieldLabelCls`, `ProjectsSection`'s
 * `labelCls`, settings' own `SettingsField`), which is how their labels drifted
 * apart. Field vocabulary rather than dialog vocabulary — a settings form and a
 * dialog form want the identical shape, so it lives here with the field itself.
 */
export function Field({
  label,
  className,
  children,
  ...props
}: Omit<React.ComponentPropsWithoutRef<"label">, "children"> & {
  label: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label {...sx(styles.field, className)} {...props}>
      <span {...stylex.props(styles.label)}>{label}</span>
      {children}
    </label>
  );
}

/** Two `Field`s side by side, stacking on a phone. Only for genuinely short
 *  values (an id, a login) — a column is ~half a dialog wide, so anything the
 *  length of an email address clips at every viewport. */
export function FieldGrid({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  return <div {...sx(styles.grid, className)} {...props} />;
}
