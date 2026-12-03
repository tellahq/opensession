import {
  IconInfoCircle,
  IconLightbulb,
  IconOctagonAlert,
  IconReport,
  IconWarningTriangle,
} from "../icons";

/** The glyph of a callout kind: the same ones the chat's callouts draw. */
export function CalloutGlyph({
  kind,
  className,
}: {
  kind: string;
  className?: string;
}) {
  switch (kind) {
    case "tip":
      return <IconLightbulb size={16} dense className={className} />;
    case "important":
      return <IconReport size={16} dense className={className} />;
    case "warning":
      return <IconWarningTriangle size={16} dense className={className} />;
    case "caution":
      return <IconOctagonAlert size={16} dense className={className} />;
    default:
      return <IconInfoCircle size={16} dense className={className} />;
  }
}
