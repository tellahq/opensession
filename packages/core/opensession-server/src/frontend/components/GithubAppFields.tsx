import * as stylex from "@stylexjs/stylex";
import { Field, FieldGrid, Input } from "../ui/input";
import {
  color,
  font,
  leading,
  media,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";
import { GithubPrivateKeyField } from "./GithubPrivateKeyField";
import { SecretField, type SetupGithub } from "./setup-shared";

const styles = stylex.create({
  fields: { display: "flex", flexDirection: "column", gap: space.s16 },
  /** One column at every width. Stated per width: a media rule outranks the
   *  grid's own two-column default, which would otherwise win the tie. */
  singleColumn: {
    gridTemplateColumns: {
      default: "repeat(1, minmax(0, 1fr))",
      [media.phone]: "repeat(1, minmax(0, 1fr))",
      [media.desktop]: "repeat(1, minmax(0, 1fr))",
    },
  },
  mono: { fontFamily: font.mono },
  hint: {
    fontSize: text.meta,
    fontWeight: weight.regular,
    lineHeight: leading.snug,
    color: color.faint,
  },
});

export function GithubAppFields({
  github,
  saving,
  clientId,
  appSlug,
  installationOwner,
  clientSecret,
  privateKey,
  clientIdCleared,
  clientSecretCleared,
  onClientIdChange,
  onToggleClientIdClear,
  onAppSlugChange,
  onInstallationOwnerChange,
  showInstallationOwner = true,
  onClientSecretChange,
  onToggleClientSecretClear,
  onPrivateKeyChange,
}: {
  github: SetupGithub;
  saving: boolean;
  clientId: string;
  appSlug: string;
  installationOwner: string;
  clientSecret: string;
  privateKey: string;
  clientIdCleared: boolean;
  clientSecretCleared: boolean;
  onClientIdChange: (value: string) => void;
  onToggleClientIdClear: () => void;
  onAppSlugChange: (value: string) => void;
  onInstallationOwnerChange: (value: string) => void;
  showInstallationOwner?: boolean;
  onClientSecretChange: (value: string) => void;
  onToggleClientSecretClear: () => void;
  onPrivateKeyChange: (value: string) => void;
}) {
  return (
    <div {...stylex.props(styles.fields)}>
      <SecretField
        name="Client id"
        type="text"
        required
        placeholder="Iv23li…"
        present={github.clientIdConfigured}
        cleared={clientIdCleared}
        value={clientId}
        disabled={saving}
        onChange={onClientIdChange}
        onToggleClear={onToggleClientIdClear}
      />
      <FieldGrid
        className={
          showInstallationOwner
            ? undefined
            : stylex.props(styles.singleColumn).className
        }
      >
        <Field label="App slug">
          <Input
            type="text"
            className={stylex.props(styles.mono).className}
            value={appSlug}
            onChange={(event) => onAppSlugChange(event.target.value)}
            placeholder="open-session-example"
            aria-label="GitHub App slug"
            disabled={saving}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
          />
          <span {...stylex.props(styles.hint)}>
            From github.com/apps/&lt;slug&gt;. Identifies App-authored activity.
          </span>
        </Field>
        {showInstallationOwner && (
          <Field label="Installation owner">
            <Input
              type="text"
              className={stylex.props(styles.mono).className}
              value={installationOwner}
              onChange={(event) =>
                onInstallationOwnerChange(event.target.value)
              }
              placeholder="my-organization"
              aria-label="GitHub App installation owner"
              disabled={saving}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
            />
            <span {...stylex.props(styles.hint)}>
              Optional default for GitHub calls that do not name a repository.
            </span>
          </Field>
        )}
      </FieldGrid>
      <SecretField
        name="Client secret"
        required
        present={github.clientSecretConfigured}
        cleared={clientSecretCleared}
        value={clientSecret}
        disabled={saving}
        onChange={onClientSecretChange}
        onToggleClear={onToggleClientSecretClear}
      />
      <GithubPrivateKeyField
        configured={github.privateKeyConfigured}
        saving={saving}
        value={privateKey}
        onChange={onPrivateKeyChange}
      />
    </div>
  );
}
