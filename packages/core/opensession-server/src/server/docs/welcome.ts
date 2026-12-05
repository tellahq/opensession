/** The pages a new space starts with. */

const TEAM_WELCOME = `---
icon: 👋
---

Docs is where the team writes things down: plans, specs, notes and how-tos. Every page is a Markdown file, so people and agents work on the same pages.

## Getting started

- [ ] Type \`/\` on an empty line to add headings, lists, images, tables and more.
- [ ] Type \`[[\` to link another page. Links follow the page when it moves.
- [ ] Paste or drop an image to add it to the page.
- [ ] Add a subpage from the page's ⋯ menu, or drag pages in the sidebar to nest them.

> [!TIP]
> Everyone with the page open edits it together. You see their cursors as they type.

## How pages are stored

Each page is a \`.md\` file in a git repository. A page's subpages and images live in a folder with the same name next to it, the way Obsidian lays out a vault. History keeps every version, so nothing is lost.
`;

const PERSONAL_WELCOME = `---
icon: 🗒️
---

Pages here are only visible to you. Use them for drafts, notes and anything not ready to share. Move a page to Team when it is.
`;

export const WELCOME_PAGES: {
  team: Record<string, string>;
  personal: Record<string, string>;
} = {
  team: { "Welcome.md": TEAM_WELCOME },
  personal: { "Notes.md": PERSONAL_WELCOME },
};
