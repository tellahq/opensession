import type { BlockIcon } from "../../lib/docs-editor/blocks";
import {
  IconChecklist,
  IconChevronRight,
  IconCodeBlock,
  IconFileText2,
  IconImage,
  IconLightbulb,
  IconLink,
  IconListBullet,
  IconListOrdered,
  IconMinus,
  IconPaperclip,
  IconBranches,
  IconQuote,
  IconViewGrid,
} from "../icons";

/** The glyph of a block kind in the `/` menu and "Turn into". */
export function BlockGlyph({ icon }: { icon: BlockIcon }) {
  switch (icon) {
    case "text":
      return <span aria-hidden>Aa</span>;
    case "h1":
      return <span aria-hidden>H1</span>;
    case "h2":
      return <span aria-hidden>H2</span>;
    case "h3":
      return <span aria-hidden>H3</span>;
    case "math":
      return <span aria-hidden>∑</span>;
    case "bullet":
      return <IconListBullet size={20} />;
    case "numbered":
      return <IconListOrdered size={20} />;
    case "todo":
      return <IconChecklist size={20} />;
    case "toggle":
      return <IconChevronRight size={20} />;
    case "quote":
      return <IconQuote size={20} />;
    case "callout":
      return <IconLightbulb size={20} />;
    case "divider":
      return <IconMinus size={20} />;
    case "code":
      return <IconCodeBlock size={20} />;
    case "table":
      return <IconViewGrid size={20} />;
    case "image":
      return <IconImage size={20} />;
    case "file":
      return <IconPaperclip size={20} />;
    case "page":
      return <IconFileText2 size={20} />;
    case "link":
      return <IconLink size={20} />;
    case "diagram":
      return <IconBranches size={20} />;
  }
}
