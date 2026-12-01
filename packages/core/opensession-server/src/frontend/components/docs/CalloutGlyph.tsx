import {
  IconInfoCircle,
  IconLightbulb,
  IconOctagonAlert,
  IconReport,
  IconWarningTriangle,
} from "../icons";

/** The glyph of a callout kind: the same ones the chat's callouts draw. */
export function CalloutGlyph({ kind }: { kind: string }) {
  switch (kind) {
    case "tip":
      return <IconLightbulb size={16} dense />;
    case "important":
      return <IconReport size={16} dense />;
    case "warning":
      return <IconWarningTriangle size={16} dense />;
    case "caution":
      return <IconOctagonAlert size={16} dense />;
    default:
      return <IconInfoCircle size={16} dense />;
  }
}
