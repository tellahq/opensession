import * as stylex from "@stylexjs/stylex";
import { Button } from "../ui/button";
import { SELECTABLE } from "../ui/dialog-styles";
import { sx } from "../ui/sx";
import { color, leading, space, text, weight } from "../ui/tokens.stylex";

const styles = stylex.create({
  section: {
    marginTop: space.s12,
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
  },
  supporting: {
    fontSize: text.label,
    fontWeight: weight.regular,
    color: color.dim,
  },
  lead: { fontWeight: weight.medium, color: color.fg },
  list: {
    margin: 0,
    marginTop: space.s4,
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
    listStyle: "none",
    padding: 0,
  },
  item: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: space.s8,
  },
  login: { wordBreak: "break-all", color: color.fg },
  kind: { fontSize: text.meta, fontWeight: weight.regular, color: color.faint },
  note: { margin: 0, lineHeight: leading.snug },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s8,
  },
});

export function GithubRepoAccess({
  installations,
  installUrl,
  refreshing,
  onRefresh,
}: {
  installations?: { login: string; type?: string }[];
  installUrl?: string | null;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  return (
    <section
      aria-label="GitHub repository access"
      {...stylex.props(styles.section)}
    >
      <div {...sx(styles.supporting, SELECTABLE)}>
        <span {...stylex.props(styles.lead)}>Installed on</span>
        {installations === undefined ? (
          <span>: Couldn’t check installed accounts.</span>
        ) : installations.length === 0 ? (
          <span>: No accounts yet.</span>
        ) : (
          <ul {...stylex.props(styles.list)}>
            {installations.map(({ login, type }) => (
              <li key={login} {...stylex.props(styles.item)}>
                <span {...stylex.props(styles.login)}>{login}</span>
                {type === "Organization" ? (
                  <span {...stylex.props(styles.kind)}>Organization</span>
                ) : type === "User" ? (
                  <span {...stylex.props(styles.kind)}>Personal account</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      <p {...sx([styles.supporting, styles.note], SELECTABLE)}>
        Missing repos? Grant the App access to more repositories. A private App
        installs only on the account that owns it, so to reach another account,
        add it under Settings, Integrations, GitHub.
      </p>
      <div {...stylex.props(styles.actions)}>
        {installUrl && (
          <Button
            size="sm"
            render={<a href={installUrl} target="_blank" rel="noreferrer" />}
          >
            Choose repositories
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          aria-disabled={refreshing}
          aria-busy={refreshing}
          onClick={() => {
            if (!refreshing) onRefresh();
          }}
        >
          {refreshing ? "Refreshing…" : "Refresh repositories"}
        </Button>
      </div>
    </section>
  );
}
