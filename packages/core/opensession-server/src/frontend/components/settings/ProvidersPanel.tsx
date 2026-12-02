import { SettingsHeader, SettingsPanel } from "../../ui/settings";
import { ModelDefaultsSection } from "../Models";
import { ModelProvidersPanel } from "../ModelProviders";
import { ProviderAccountsSection } from "./ModelAccounts";
import { OpenAIKeySection } from "./OpenAIKeySection";
import { useManagesOrganization } from "../UserPicker";

/** Models: which model runs start on, the subscription accounts they draw
 * from, the providers someone brought a key for, and the OpenAI key behind
 * voice and Autocomplete. A Member sees the accounts and their usage, and
 * connects their own; the defaults and keys are an admin's. */
export function ProvidersPanel() {
  const manages = useManagesOrganization();
  return (
    <SettingsPanel>
      <SettingsHeader title="Models" />
      {manages && <ModelDefaultsSection />}
      <ProviderAccountsSection />
      {manages && <ModelProvidersPanel />}
      {manages && <OpenAIKeySection />}
    </SettingsPanel>
  );
}
