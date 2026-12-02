import { SettingsHeader, SettingsPanel } from "../ui/settings";
import { ProfileSection } from "./settings/ProfileSection";

/**
 * Settings → Personal → Account: you on this instance. Your profile
 * (picture, name, the roster fields you own: ProfileSection). The accounts
 * sessions use as you (GitHub, Slack and other tools) and your keychain are
 * on Connections, above the workspace's own (settings/YourAccounts.tsx).
 */
export function MyAccountsPanel() {
  return (
    <SettingsPanel>
      <SettingsHeader title="Account" />
      <ProfileSection />
    </SettingsPanel>
  );
}
