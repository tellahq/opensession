import * as stylex from "@stylexjs/stylex";
import { useEffect, useState, type ReactNode } from "react";
import { BASE_PATH } from "../lib/base";
import { effectiveTheme, onThemeChanged } from "../lib/theme";
import { Button } from "../ui/button";
import { Modal } from "../ui/modal";
import { downloadApps, onboardingText } from "../lib/onboarding.stylex";
import {
  color,
  controlHeight,
  corner,
  layer,
  leading,
  media,
  radius,
  shadow,
  space,
  stroke,
  text,
  tint,
  weight,
} from "../ui/tokens.stylex";
import { IconChevronLeft } from "./icons";

const MAC_DOWNLOAD_URL =
  "https://github.com/tellahq/opensession/releases/latest/download/OpenSession-arm64.dmg";

/** Apple's mark, for the Mac download. A solid glyph, not part of the stroke set. */
function IconApple({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M16.365 1.43c0 1.14-.417 2.2-1.25 3.06-.99 1.02-2.09 1.61-3.28 1.52a3.3 3.3 0 0 1-.02-.4c0-1.09.47-2.25 1.3-3.09.42-.43.95-.79 1.6-1.08.64-.28 1.25-.44 1.82-.47.02.15.03.3.03.46zM20.6 17.02c-.32.74-.7 1.42-1.14 2.05-.6.86-1.09 1.45-1.47 1.78-.59.54-1.22.82-1.9.84-.48 0-1.07-.14-1.75-.42-.68-.28-1.31-.42-1.89-.42-.6 0-1.25.14-1.94.42-.7.28-1.26.43-1.69.44-.65.03-1.29-.26-1.92-.86-.41-.36-.92-.97-1.53-1.83-.65-.92-1.19-1.98-1.6-3.2-.45-1.31-.68-2.58-.68-3.81 0-1.4.3-2.61.91-3.62a5.35 5.35 0 0 1 1.9-1.93 5.1 5.1 0 0 1 2.57-.72c.51 0 1.18.16 2.02.47.83.31 1.37.47 1.6.47.18 0 .78-.19 1.79-.55.96-.34 1.77-.48 2.43-.42 1.79.14 3.14.85 4.03 2.13-1.6.97-2.39 2.33-2.38 4.07.02 1.36.51 2.49 1.48 3.38.44.42.93.74 1.47.97-.12.34-.24.66-.38.97z" />
    </svg>
  );
}

export function DownloadAppsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [showInstallHelp, setShowInstallHelp] = useState(false);

  useEffect(() => {
    if (!open) setShowInstallHelp(false);
  }, [open]);

  return (
    <Modal.Root open={open} onOpenChange={onOpenChange}>
      <Modal.Content width="3xl">
        <Modal.Header
          title={
            showInstallHelp ? (
              <span {...stylex.props(styles.helpTitle)}>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<IconChevronLeft size={20} />}
                  xstyle={styles.back}
                  onClick={() => setShowInstallHelp(false)}
                  aria-label="Back to apps"
                />
                <span {...stylex.props(styles.truncate)}>
                  Install the web app
                </span>
              </span>
            ) : (
              "Download apps"
            )
          }
        />
        <DownloadAppsBody
          showInstallHelp={showInstallHelp}
          onShowInstallHelp={() => setShowInstallHelp(true)}
        />
      </Modal.Content>
    </Modal.Root>
  );
}

/**
 * The two app cards, or the three PWA steps once the web card is picked. Split
 * out of the dialog so Settings › Downloads can host the same thing inline —
 * one description of what you can install, two places to reach it.
 */
export function DownloadAppsBody({
  showInstallHelp,
  onShowInstallHelp,
}: {
  showInstallHelp: boolean;
  onShowInstallHelp: () => void;
}) {
  const [theme, setTheme] = useState(effectiveTheme);
  useEffect(() => onThemeChanged(() => setTheme(effectiveTheme())), []);
  const backgroundName =
    theme === "dark" ? "download-background-dark" : "download-background";

  if (showInstallHelp)
    return (
      <div {...stylex.props(styles.steps)}>
        <InstallStep number="1" title="Open in your browser">
          Use Safari on iPhone or iPad, or Chrome on Android and desktop.
        </InstallStep>
        <InstallStep number="2" title="Open the browser menu">
          On iPhone or iPad, tap Share. Elsewhere, open the browser menu.
        </InstallStep>
        <InstallStep number="3" title="Add Open Session">
          Choose Add to Home Screen, Install app, or Add to Dock.
        </InstallStep>
      </div>
    );

  return (
    <div {...stylex.props(styles.cards)}>
      <AppCard
        preview={
          <div
            {...stylex.props(styles.preview, styles.macPreview)}
            style={{
              backgroundImage: `url(${BASE_PATH}/${backgroundName}.webp)`,
            }}
          >
            <img
              src={`${BASE_PATH}/download-mac.webp`}
              alt="Open Session running on Mac"
              {...stylex.props(styles.macShot)}
            />
            <div {...stylex.props(styles.fade)} />
          </div>
        }
        title="Open Session for Mac"
        subtitle="Apple silicon"
      >
        <Button
          variant="primary"
          size="xl"
          icon={<IconApple size={20} />}
          xstyle={styles.fullWidth}
          render={<a href={MAC_DOWNLOAD_URL} />}
        >
          Download
        </Button>
      </AppCard>

      <AppCard
        preview={
          <div
            {...stylex.props(styles.preview, styles.phonePreview)}
            style={{
              backgroundImage: `url(${BASE_PATH}/${backgroundName}.webp)`,
            }}
          >
            <img
              src={`${BASE_PATH}/download-phone.webp`}
              alt="Open Session installed as a phone web app"
              {...stylex.props(styles.phoneShot)}
            />
            <div {...stylex.props(styles.fade, styles.fadeOver)} />
          </div>
        }
        title="Web"
        subtitle="Install as a PWA"
      >
        <Button
          variant="soft"
          size="xl"
          xstyle={styles.fullWidth}
          onClick={onShowInstallHelp}
        >
          How to install
        </Button>
      </AppCard>
    </div>
  );
}

function AppCard({
  preview,
  title,
  subtitle,
  children,
}: {
  preview: ReactNode;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <section {...stylex.props(styles.card)}>
      <div {...stylex.props(styles.cardPreview)}>{preview}</div>
      <div {...stylex.props(styles.cardBody)}>
        <h3 {...stylex.props(styles.cardTitle)}>{title}</h3>
        <p {...stylex.props(styles.cardSubtitle)}>{subtitle}</p>
        {children}
      </div>
    </section>
  );
}

function InstallStep({
  number,
  title,
  children,
}: {
  number: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section {...stylex.props(styles.step)}>
      <div {...stylex.props(styles.stepNumber)}>{number}</div>
      <h3 {...stylex.props(styles.stepTitle)}>{title}</h3>
      <p {...stylex.props(styles.stepBody)}>{children}</p>
    </section>
  );
}

const styles = stylex.create({
  helpTitle: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: space.s4,
  },
  back: { marginInlineStart: onboardingText.bleed, flexShrink: 0 },
  truncate: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  steps: {
    display: "grid",
    minHeight: 0,
    flex: 1,
    gap: space.s12,
    gridTemplateColumns: {
      default: null,
      [media.desktop]: "repeat(3, minmax(0, 1fr))",
    },
  },
  cards: {
    display: "grid",
    minHeight: 0,
    flex: 1,
    gap: space.s16,
    gridTemplateColumns: { default: null, [media.desktop]: "3fr 2fr" },
  },
  preview: {
    position: "relative",
    height: "100%",
    overflow: "hidden",
    backgroundSize: "cover",
    backgroundPosition: "center",
  },
  macPreview: { paddingTop: space.s20, paddingLeft: space.s20 },
  macShot: {
    height: "100%",
    width: "100%",
    borderTopLeftRadius: radius.lg,
    ["cornerShape"]: corner.squircle,
    objectFit: "cover",
    objectPosition: "left top",
    outlineStyle: "solid",
    outlineWidth: stroke.hairline,
    outlineOffset: downloadApps.outlineInset,
    outlineColor: tint.black10,
  },
  /** The preview fades into the card's own surface at the bottom. */
  fade: {
    pointerEvents: "none",
    position: "absolute",
    insetInline: 0,
    bottom: 0,
    height: "33.333%",
    backgroundImage: downloadApps.fade,
  },
  fadeOver: { zIndex: layer.float },
  fullWidth: { width: "100%" },
  phonePreview: {
    display: "flex",
    justifyContent: "center",
    paddingInline: space.s12,
    paddingTop: space.s24,
  },
  phoneShot: {
    position: "relative",
    zIndex: layer.sticky,
    height: downloadApps.phoneShotHeight,
    width: "auto",
    maxWidth: "none",
    transformOrigin: "top",
    borderRadius: radius.xxl,
    ["cornerShape"]: corner.squircle,
    objectFit: "contain",
    objectPosition: "top",
    boxShadow: shadow.lg,
  },
  card: {
    display: "flex",
    height: {
      default: downloadApps.cardHeight,
      [media.desktop]: downloadApps.cardHeightDesktop,
    },
    flexDirection: "column",
    overflow: "hidden",
    borderRadius: radius.xxl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.page,
  },
  cardPreview: { minHeight: 0, flex: 1 },
  cardBody: {
    position: "relative",
    zIndex: layer.sticky,
    display: "flex",
    flexShrink: 0,
    flexDirection: "column",
    paddingInline: { default: space.s16, [media.desktop]: space.s20 },
    paddingBottom: { default: space.s16, [media.desktop]: space.s20 },
  },
  cardTitle: {
    margin: 0,
    fontSize: text.sectionTitle,
    lineHeight: leading.tight,
    fontWeight: weight.strong,
    color: color.fg,
  },
  cardSubtitle: {
    marginTop: space.s4,
    marginBottom: space.s16,
    fontSize: text.body,
    fontWeight: weight.medium,
    color: color.dim,
  },
  step: {
    display: "flex",
    minHeight: {
      default: downloadApps.stepMinHeight,
      [media.desktop]: downloadApps.stepMinHeightDesktop,
    },
    flexDirection: "column",
    borderRadius: radius.xl,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.panel,
    padding: space.s20,
  },
  stepNumber: {
    marginBottom: "auto",
    display: "flex",
    width: controlHeight.xl,
    height: controlHeight.xl,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.control,
    ["cornerShape"]: corner.squircle,
    backgroundColor: color.accent,
    fontSize: text.body,
    fontWeight: weight.strong,
    color: color.onAccent,
  },
  stepTitle: {
    marginTop: space.s24,
    marginBottom: space.s4,
    fontSize: text.sectionTitle,
    lineHeight: leading.tight,
    fontWeight: weight.strong,
    color: color.fg,
  },
  stepBody: {
    margin: 0,
    fontSize: text.body,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
});
