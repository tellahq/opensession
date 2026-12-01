import React from "react";
import {
  SETTINGS_ACCOUNT_FOOTER,
  SETTINGS_ACCOUNT_ROW,
  SETTINGS_ACCOUNT_SWITCH,
  SETTINGS_NAV_ICON,
  SETTINGS_NAV_ROW,
  SETTINGS_SHEET_CAPTION,
  SETTINGS_SHEET_GLYPH,
  SETTINGS_SHEET_LABEL,
  SETTINGS_SHEET_ROW,
} from "../lib/settings-classes";
import { ListRow } from "../ui/list-row";
import { Menu } from "../ui/menu";
import { SETTINGS_PLATE } from "../ui/settings";
import { IconCheck, IconChevronRight, IconLogOut } from "./icons";
import {
  TEAM,
  setCurrentUser,
  signOut,
  useAuthStatus,
  useCurrentUser,
} from "./UserPicker";
import { UserAvatar } from "./UserAvatar";
import * as stylex from "@stylexjs/stylex";
import { color, leading, space, text, weight } from "../ui/tokens.stylex";

// The account lives at the bottom of Settings: who your sessions act as, and
// the way out. Two shapes for the two Settings layouts — a footer pinned under
// the desktop sub-nav, and a last card in the phone sheet's root list.
//
// Two identity modes, same as everywhere else in the app: with GitHub sign-in
// the server decides who you are (nothing to switch, just a way out), without
// it the local "Acting as" name picker applies.

function useAccount() {
  const currentUser = useCurrentUser();
  const auth = useAuthStatus();
  // GitHub sign-in active ⇒ identity is server-verified, no account switcher.
  const githubAuth = auth?.required && auth.authenticated ? auth : null;
  return {
    currentUser,
    githubAuth,
    canSignOut: !!githubAuth,
    subtitle: githubAuth
      ? githubAuth.login
        ? `Signed in with GitHub · @${githubAuth.login}`
        : "Signed in with GitHub"
      : "Acting as",
  };
}

/** Avatar · name · how that name was decided. */
function AccountIdentity({
  name,
  subtitle,
}: {
  name: string;
  subtitle: string;
}) {
  return (
    <>
      <UserAvatar name={name} size={28} {...stylex.props(styles.avatar)} />
      <span {...stylex.props(styles.identity)}>
        <span {...stylex.props(styles.identityName)}>{name}</span>
        <span {...stylex.props(styles.identitySubtitle)}>{subtitle}</span>
      </span>
    </>
  );
}

/** Desktop: pinned to the bottom of the settings sub-nav. */
export function SettingsAccountFooter() {
  const { currentUser, githubAuth, canSignOut, subtitle } = useAccount();
  const switchRow = (
    <ListRow variant="bare" className={SETTINGS_ACCOUNT_SWITCH} />
  );

  return (
    // Sticky so it stays reachable once the section list outgrows the nav
    // (the negative margins cover the nav's own padding as rows scroll under).
    // It carries the nav's own surface, not a raised one: the block is the
    // bottom of that column, not a bar laid across it. Its 6px gutter is the
    // list's outdent spelled forwards, so the account row and Sign out sit on
    // the same rail as the sections above them.
    <div className={SETTINGS_ACCOUNT_FOOTER}>
      {githubAuth ? (
        <div className={SETTINGS_ACCOUNT_ROW}>
          <AccountIdentity name={currentUser} subtitle={subtitle} />
        </div>
      ) : (
        <Menu.Root>
          <Menu.Trigger aria-label="Switch account" render={switchRow}>
            <AccountIdentity name={currentUser} subtitle={subtitle} />
            <IconChevronRight size={20} {...stylex.props(styles.chevron)} />
          </Menu.Trigger>
          {/* The trigger sits at the very bottom — open upward. */}
          <Menu.Popup side="top" align="start" sideOffset={8}>
            <Menu.RadioGroup
              value={currentUser}
              onValueChange={(value) => setCurrentUser(String(value))}
            >
              {TEAM.map((name) => (
                <Menu.RadioItem key={name} value={name} closeOnClick>
                  <UserAvatar name={name} size={22} />
                  <span {...stylex.props(styles.teamName)}>{name}</span>
                  <Menu.Check on={name === currentUser} />
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Root>
      )}
      {canSignOut && (
        <ListRow
          variant="bare"
          className={SETTINGS_NAV_ROW}
          onClick={() => void signOut()}
        >
          <span className={SETTINGS_NAV_ICON}>
            <IconLogOut />
          </span>
          Sign out
        </ListRow>
      )}
    </div>
  );
}

/** Phone: the last card in the settings sheet's root list. */
export function SettingsAccountCard() {
  const { currentUser, githubAuth, canSignOut, subtitle } = useAccount();
  const rowClass = SETTINGS_SHEET_ROW;

  return (
    <div>
      <div className={SETTINGS_SHEET_CAPTION}>Account</div>
      <div className={SETTINGS_PLATE}>
        {githubAuth ? (
          <div className={rowClass}>
            <AccountIdentity name={currentUser} subtitle={subtitle} />
          </div>
        ) : (
          TEAM.map((name) => (
            <ListRow
              variant="bare"
              key={name}
              className={rowClass}
              onClick={() => setCurrentUser(name)}
            >
              <UserAvatar
                name={name}
                size={28}
                {...stylex.props(styles.avatar)}
              />
              <span className={SETTINGS_SHEET_LABEL}>{name}</span>
              {name === currentUser && (
                <IconCheck size={22} {...stylex.props(styles.check)} />
              )}
            </ListRow>
          ))
        )}
        {canSignOut && (
          <ListRow
            variant="bare"
            className={rowClass}
            onClick={() => void signOut()}
          >
            <span className={SETTINGS_SHEET_GLYPH}>
              <IconLogOut size={20} />
            </span>
            <span className={SETTINGS_SHEET_LABEL}>Sign out</span>
          </ListRow>
        )}
      </div>
    </div>
  );
}

const styles = stylex.create({
  avatar: {
    flexShrink: 0,
  },
  identity: {
    display: "flex",
    minWidth: 0,
    flex: 1,
    flexDirection: "column",
    gap: space.s2,
    textAlign: "left",
    lineHeight: leading.tight,
  },
  identityName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.label,
    fontWeight: weight.strong,
    color: color.fg,
  },
  identitySubtitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: text.meta,
    fontWeight: weight.medium,
    color: color.faint,
  },
  chevron: {
    flexShrink: 0,
    color: color.faint,
  },
  teamName: {
    minWidth: 0,
    flex: 1,
    fontWeight: weight.medium,
  },
  check: {
    flexShrink: 0,
    color: color.accentInk,
  },
});
