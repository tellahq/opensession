import React, { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import {
  DEFAULT_APP_ICON_URL,
  useOrganizationIcon,
} from "../hooks/useOrganizationIcon";
import { controlHeight, corner, radius } from "../ui/tokens.stylex";

const styles = stylex.create({
  icon: {
    display: "block",
    width: controlHeight.touch,
    height: controlHeight.touch,
  },
  organization: {
    borderRadius: radius.control,
    objectFit: "cover",
    ["cornerShape"]: corner.squircle,
  },
});

/** The organization mark when configured, with the bundled app mark as fallback. */
export function OrganizationAppIcon({ xstyle }: { xstyle?: StyleXStyles }) {
  const configuredSrc = useOrganizationIcon();
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const usesOrganizationIcon =
    configuredSrc !== DEFAULT_APP_ICON_URL && failedSrc !== configuredSrc;
  const src = usesOrganizationIcon ? configuredSrc : DEFAULT_APP_ICON_URL;

  return (
    <img
      {...stylex.props(
        styles.icon,
        usesOrganizationIcon && styles.organization,
        xstyle,
      )}
      src={src}
      alt=""
      onError={() => {
        if (src !== DEFAULT_APP_ICON_URL) setFailedSrc(src);
      }}
    />
  );
}
