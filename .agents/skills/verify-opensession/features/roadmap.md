# Roadmap

Library → Roadmap holds where the company is going. A direction heads the plan, initiatives sit on Now, Next and Later (and Done), and ideas collect customer, team, agent and data evidence. Products (each a name, its repositories and its own direction) split the plan below the company level; initiatives and ideas belong to one product or to the company. Interactive sessions read the company direction and Now and Next initiatives, plus those of each product whose repositories they work in, as fenced `roadmap` context, and the `opensession-roadmap` tools read and write the same store.

## Sub-features

- `roadmap-direction` writes, edits, or drafts the direction with an agent.
- `roadmap-products` switches the page between All products (the default, remembered per browser), Company and one product, and adds, edits or deletes a product with its repositories.
- `roadmap-plan` shows initiatives by horizon with health, target, idea and link counts.
- `roadmap-initiative` opens one initiative beside the plan: horizon, health, updates, planned ideas, linked work, Start session, delete.
- `roadmap-ideas` lists ideas by status, most asked first, and opens one with its evidence, plan-into, dismiss, and Start session.
- `roadmap-find` starts a scout session that files ideas through `suggest_idea`.

## How to get to it (user POV)

- Choose `Roadmap` in the Library place, or pin it with `Add to sidebar`.
- Open `/roadmap`, `/roadmap/ideas`, `/roadmap/<ini-id>`, or `/roadmap/ideas/<idea-id>`.
- Choose a column's `New initiative in Now` (or Next, Later) button.
- Choose `Find ideas` in the page header.

## Driving it with verify-opensession

Preconditions:

- Doctor passes for the isolated demo run.
- The demo seed has no roadmap. Seed one through the same HTTP routes the page uses, for example `curl -X POST "$APP_URL/api/roadmap/initiatives" -H 'Content-Type: application/json' -d '{"title":"Faster exports","horizon":"now"}'`.

- **Open the plan.** Run `verify-opensession browser "$RUN_ID" open --route /roadmap --width 1440 --height 900`, then `verify-opensession browser "$RUN_ID" wait --role heading --name "Roadmap"`. The direction card and the Now, Next and Later columns render.
- **Create an initiative.** Run `verify-opensession browser "$RUN_ID" click --role button --name "New initiative in Next"`, fill `Title`, then click `Create initiative`. The dialog closes and the new initiative opens beside the plan.
- **Confirm stored state.** Run `verify-opensession api "$RUN_ID" /api/roadmap | jq '.initiatives[] | {title, horizon}'`.
- **Start a session.** In an open initiative or idea, click `Start session`. The new-session palette opens with the initiative or idea and its evidence in the prompt.
- **Add a product.** Open the `Product, All products` menu, choose `New product…`, fill `Name`, tick a repository, then click `Add product`. The page switches to that product, with its own direction card. Seed one instead with `curl -s -X POST "$APP_URL/api/roadmap/products" -H 'content-type: application/json' -d '{"name":"Acme","repos":["<repo-id>"]}'`.
- **Check phone layout.** Open `/roadmap` and `/roadmap/<ini-id>` at 390x844. The columns stack, and the detail covers the list with the top bar's Back.

## Gotchas

- `Find ideas` and `Draft with an agent` start a real session; the demo has no engine, so only the created session is proof, not the ideas it would file.
- Writes without sign-in are attributed to the `user` field the page sends (`Local User` in the demo).
