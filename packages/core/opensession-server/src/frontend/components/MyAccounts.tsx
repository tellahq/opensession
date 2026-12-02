import { useState } from "react";
import { Button } from "../ui/button";
import {
  SettingCard,
  SettingLinkRow,
  SettingRowDescription,
  SettingRowTitle,
  SettingsGroupLabel,
  SettingsHeader,
  SettingsPanel,
} from "../ui/settings";
import { DownloadAppsDialog } from "./DownloadAppsDialog";
import { SettingRow } from "./settings/shared";
import { ProfileSection } from "./settings/ProfileSection";
import { signOut, useAuthStatus } from "./UserPicker";

/**
 * Settings → Personal → Account: you on this instance. Your profile
 * (picture, name and the details others see: ProfileSection), the apps you
 * can run it in, and how you are signed in. The accounts sessions use as you
 * (GitHub, Slack and other tools) and your keychain are on Connections.
 */
export function MyAccountsPanel() {
  return (
    <SettingsPanel>
      <SettingsHeader title="Account" />
      <ProfileSection />
      <AppsSection />
      <SignInSection />
    </SettingsPanel>
  );
}

function AppsSection() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <SettingsGroupLabel>Apps</SettingsGroupLabel>
      <SettingCard>
        <SettingLinkRow onClick={() => setOpen(true)}>
          <SettingRowTitle>Download apps</SettingRowTitle>
          <SettingRowDescription>
            The Mac app, or install it on your phone.
          </SettingRowDescription>
        </SettingLinkRow>
      </SettingCard>
      <DownloadAppsDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

/** Only with GitHub sign-in: without it there is no session to leave, and
 *  the name you act as is picked at the foot of Settings. */
function SignInSection() {
  const auth = useAuthStatus();
  if (!auth?.required || !auth.authenticated) return null;
  return (
    <>
      <SettingsGroupLabel>Sign in</SettingsGroupLabel>
      <SettingCard>
        <SettingRow
          title="Signed in with GitHub"
          desc={auth.login ? `@${auth.login}` : undefined}
          control={
            <Button size="sm" onClick={() => void signOut()}>
              Sign out
            </Button>
          }
        />
      </SettingCard>
    </>
  );
}
