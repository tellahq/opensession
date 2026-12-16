import { Button } from "../ui/button";
import { CopyCheck, useCopy } from "../ui/copy";
import { Disclosure } from "../ui/disclosure";
import { PRODUCT_NAME, PUBLIC_BASE_URL, WEBHOOK_BASE_URL } from "../lib/brand";
import { slackCreateAppUrl, slackManifestJson } from "../lib/slack-manifest";
import { IconCopy } from "./icons";
import * as stylex from "@stylexjs/stylex";
import { SELECTABLE } from "../ui/dialog-styles";
import { sx } from "../ui/sx";
import {
  color,
  corner,
  font,
  leading,
  radius,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { slackManifest } from "../lib/integrations.stylex";

const styles = stylex.create({
  guide: {
    display: "flex",
    flexDirection: "column",
    gap: space.s12,
    borderRadius: radius.control,
    backgroundColor: color.page,
    padding: space.s12,
    ["cornerShape"]: corner.squircle,
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
  },
  note: {
    margin: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  panel: { paddingTop: space.s8 },
  json: {
    margin: 0,
    maxHeight: slackManifest.maxHeight,
    overflow: "auto",
    borderRadius: radius.control,
    backgroundColor: color.panel,
    padding: space.s10,
    fontFamily: font.mono,
    fontSize: text.meta,
    lineHeight: leading.relaxed,
    color: color.dim,
    ["cornerShape"]: corner.squircle,
  },
});

/**
 * Creates the Slack app from generated configuration instead of asking the
 * person to transcribe scopes, subscriptions, and request URLs.
 */
export function SlackManifestGuide() {
  const options = {
    publicBaseUrl: PUBLIC_BASE_URL,
    webhookBaseUrl: WEBHOOK_BASE_URL,
    appName: PRODUCT_NAME,
  };
  const json = slackManifestJson(options);
  const { copied, copy } = useCopy();

  return (
    <div {...stylex.props(styles.guide)}>
      <div {...stylex.props(styles.actions)}>
        <Button
          variant="primary"
          size="sm"
          render={
            <a
              href={slackCreateAppUrl(options)}
              target="_blank"
              rel="noreferrer"
            />
          }
        >
          Create Slack app
        </Button>
        <Button
          size="sm"
          onClick={() => copy(json, { toast: "Manifest copied" })}
        >
          <CopyCheck copied={copied} size={14} idle={<IconCopy size={20} />} />
          {copied ? "Copied" : "Copy manifest"}
        </Button>
      </div>

      <p {...sx(styles.note, SELECTABLE)}>
        The manifest fills in the scopes, event subscriptions, request URLs, and
        interactivity. Credentials are still yours to paste above.
      </p>

      <Disclosure
        title="Manifest JSON"
        panelClassName={stylex.props(styles.panel).className}
      >
        <pre {...stylex.props(styles.json)}>{json}</pre>
      </Disclosure>
    </div>
  );
}
