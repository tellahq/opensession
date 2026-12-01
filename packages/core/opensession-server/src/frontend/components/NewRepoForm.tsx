import * as stylex from "@stylexjs/stylex";
import React, { useEffect, useState } from "react";
import { validNewRepoName } from "../../shared/repo-name";
import { fetchGithubOwnersApi, type GithubOwner } from "../lib/api/repos";
import { githubNewRepoUrl, validGithubOwner } from "../lib/new-repo";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Select } from "../ui/select";
import {
  color,
  font,
  leading,
  media,
  space,
  text,
  weight,
} from "../ui/tokens.stylex";

/** The location picker's value for a repository that lives only here. */
const SERVER_ONLY = "";

const OTHER_GITHUB_OWNER = "@github";

/** Shared by Settings and the Project picker. GitHub creation stays in the
 * person's browser; only the subsequent remote registration reaches us. */
export function NewRepoForm({
  inputRef,
  busy,
  onSubmit,
}: {
  inputRef?: React.RefObject<HTMLInputElement | null>;
  /** A create is in flight: the fields and button wait for it. */
  busy: boolean;
  /** A GitHub owner to connect, or undefined to create on this server. */
  onSubmit: (name: string, owner: string | undefined) => void | Promise<void>;
}) {
  const [name, setName] = useState("");
  const [owners, setOwners] = useState<GithubOwner[] | null>(null);
  const [ownersError, setOwnersError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  // null until the person picks: the default follows the App's installations
  // once they load, without overriding a choice already made.
  const [chosenOwner, setChosenOwner] = useState<string | null>(null);
  const [customOwner, setCustomOwner] = useState("");
  const [hasOpenedGithub, setHasOpenedGithub] = useState(false);

  useEffect(() => {
    let live = true;
    setOwners(null);
    setOwnersError(null);
    fetchGithubOwnersApi()
      .then((result) => {
        if (!live) return;
        setOwners(result.owners ?? []);
        if (result.appConfigured && result.owners === null) {
          setOwnersError(
            "Could not load GitHub owners. Retry or choose this server only.",
          );
        }
      })
      .catch(() => {
        if (!live) return;
        setOwners([]);
        setOwnersError(
          "Could not load GitHub owners. Retry or choose this server only.",
        );
      });
    return () => {
      live = false;
    };
  }, [loadAttempt]);

  const accounts = owners ?? [];
  const defaultOwner =
    accounts.find((account) => account.selected)?.login ??
    accounts[0]?.login ??
    SERVER_ONLY;
  const location = chosenOwner ?? defaultOwner;
  const owner = location === OTHER_GITHUB_OWNER ? customOwner.trim() : location;
  const onGithub = location !== SERVER_ONLY;
  const ownerOptions = [
    ...accounts.map((account) => ({
      value: account.login,
      label: `${account.login} on GitHub`,
    })),
    { value: OTHER_GITHUB_OWNER, label: "Another GitHub owner…" },
    { value: SERVER_ONLY, label: "This server only" },
  ];
  const trimmed = name.trim();
  const validName = validNewRepoName(trimmed);
  const valid = validName && (!onGithub || validGithubOwner(owner));
  const githubUrl = onGithub && valid ? githubNewRepoUrl(owner, trimmed) : null;
  // Keep Connect available when the person corrects a name changed on GitHub.
  const opened = githubUrl !== null && hasOpenedGithub;

  function submit() {
    if (!valid || busy || owners === null || (onGithub && !opened)) return;
    void onSubmit(trimmed, onGithub ? owner : undefined);
  }

  return (
    <>
      <div {...stylex.props(styles.prose)}>
        {owners === null ? (
          "Loading GitHub owners…"
        ) : !onGithub ? (
          <>
            Starts an empty repository on this server with a first commit on{" "}
            <code>main</code>. Sessions get branches, diffs and local review,
            but no GitHub pull requests. Choose a GitHub owner for PR support.
          </>
        ) : (
          <>
            Create on GitHub in a new tab. Choose Private and enable Add README,
            then return here to connect it.
          </>
        )}
      </div>
      {owners !== null && (
        <div {...stylex.props(styles.row)}>
          <span {...stylex.props(styles.ownerLabel)}>Owner</span>
          <Select.Root
            items={ownerOptions}
            value={location}
            onValueChange={(next) => {
              if (next !== null) setChosenOwner(next);
            }}
            disabled={busy}
          >
            {/* The field fills its column and is 44px on a phone. */}
            <div {...stylex.props(styles.ownerField)}>
              <Select.Trigger size="sm" aria-label="Repository owner" />
            </div>
            <Select.Popup>
              {ownerOptions.map((option) => (
                <Select.Item key={option.value} value={option.value}>
                  {option.label}
                </Select.Item>
              ))}
            </Select.Popup>
          </Select.Root>
        </div>
      )}
      {ownersError && (
        <div role="status" {...stylex.props(styles.status)}>
          {ownersError}{" "}
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
          >
            Retry
          </Button>
        </div>
      )}
      {location === OTHER_GITHUB_OWNER && (
        <Input
          className={stylex.props(styles.ownerInput).className}
          value={customOwner}
          onChange={(event) => setCustomOwner(event.target.value)}
          placeholder="GitHub username or organization"
          aria-label="GitHub owner"
          disabled={busy}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
      )}
      <div {...stylex.props(styles.row)}>
        <Input
          ref={inputRef}
          className={stylex.props(styles.nameInput).className}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="my-project"
          aria-label="Repository name"
          disabled={busy}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit();
            }
          }}
        />
        {!onGithub && (
          <Button
            variant="primary"
            disabled={!valid || busy || owners === null}
            onClick={submit}
          >
            {busy ? "Creating…" : "Create"}
          </Button>
        )}
      </div>
      {onGithub && (
        <>
          <div {...stylex.props(styles.actions)}>
            {githubUrl && !busy ? (
              <Button
                variant={opened ? "soft" : "primary"}
                render={
                  <a
                    href={githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  />
                }
                onClick={() => setHasOpenedGithub(true)}
                onAuxClick={() => setHasOpenedGithub(true)}
              >
                Open GitHub
              </Button>
            ) : (
              <Button variant="primary" disabled>
                Open GitHub
              </Button>
            )}
            {opened && (
              <Button variant="primary" disabled={busy} onClick={submit}>
                {busy ? "Connecting…" : "Connect repository"}
              </Button>
            )}
          </div>
          {opened && (
            <div role="status" {...stylex.props(styles.prose, styles.spaced)}>
              If you changed the name or owner on GitHub, update them here.
              Grant the App access to the new repository before connecting.
            </div>
          )}
        </>
      )}
      {onGithub && owner && !validGithubOwner(owner) && (
        <div {...stylex.props(styles.hint)}>
          Enter a GitHub username or organization, not a URL.
        </div>
      )}
      {trimmed && !validName && (
        <div {...stylex.props(styles.hint)}>
          Letters, digits, dots, dashes and underscores, starting with a letter
          or digit.
        </div>
      )}
    </>
  );
}

const styles = stylex.create({
  prose: {
    fontSize: text.label,
    fontWeight: weight.regular,
    lineHeight: leading.relaxed,
    color: color.dim,
  },
  spaced: { marginTop: space.s10 },
  /** A label or field beside its action; stacked on a phone. */
  row: {
    marginTop: space.s10,
    display: "flex",
    flexDirection: { default: null, [media.phone]: "column" },
    alignItems: { default: "center", [media.phone]: "stretch" },
    gap: space.s8,
  },
  ownerLabel: {
    flexShrink: 0,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  /** The field fills its column and is 44px on a phone. */
  ownerField: { display: "flex", minWidth: 0, flex: 1 },
  status: {
    marginTop: space.s10,
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  ownerInput: { marginTop: space.s10, fontFamily: font.mono },
  nameInput: { minWidth: 0, flex: 1, fontFamily: font.mono },
  actions: {
    marginTop: space.s10,
    display: "flex",
    flexDirection: { default: null, [media.phone]: "column" },
    flexWrap: "wrap",
    alignItems: { default: null, [media.phone]: "stretch" },
    gap: space.s8,
  },
  hint: {
    marginTop: space.s6,
    fontSize: text.meta,
    fontWeight: weight.regular,
    color: color.faint,
  },
});
