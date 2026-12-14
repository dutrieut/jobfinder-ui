# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this project is

`jobfinder-ui` is the **jobs view** of [jobfinder](https://github.com/dutrieut/jobfinder) (the Python project: it searches the job boards, stores the jobs in SQLite, scores them, and serves them to an AI agent through an MCP server). This repository builds that view as an **MCP App** (`io.modelcontextprotocol/ui`): one self-contained HTML file that an MCP client (Claude Desktop, ...) renders in a sandboxed iframe when the agent calls the tool `show_jobs`.

It has no backend and no data of its own. Everything comes from the jobfinder MCP server, which the view reaches through the host. If you need something the server does not give, that is a change to jobfinder, not a workaround here.

**Deliverable: `dist/index.html`**, a single file (JS, CSS and any asset inlined). A GitHub Actions workflow builds it and attaches it to a GitHub release; jobfinder downloads it from there and serves it as the resource `ui://jobfinder/jobs.html` (mime type `text/html;profile=mcp-app`). Nothing else is shipped.

## Commands

Stack: TypeScript, React, Vite, `vite-plugin-singlefile`, Vitest, ESLint, Prettier. Node LTS, npm.

```bash
npm ci                 # install
npm run dev            # Vite dev server with the mock host (see "Developing without a host")
npm run build          # dist/index.html, a single file
npm run typecheck      # tsc --noEmit (must stay clean)
npm run lint           # eslint
npm run format         # prettier --write
npm test               # vitest
```

After any code change, run `npm run lint`, `npm run format`, `npm run typecheck` and `npm test` before finishing (and before each commit). `npm run build` must also succeed and produce **one file**: no `dist/assets/`, no external reference (check it when you touch the Vite config or add a dependency).

## The hard constraints

The host renders the page in a sandboxed iframe with a strict CSP. This shapes everything:

- **No network, no external resource.** No CDN script, no web font, no remote image, no `fetch`/XHR: the CSP blocks them. Everything is inlined by the build. Fonts come from the host (see Theming), never from a `<link>`.
- **The single file must stay small.** Prefer no dependency over a heavy one; check the size of `dist/index.html` after adding one.
- **The only way out is the host**, with JSON-RPC 2.0 over `window.parent.postMessage`. Check `event.source === window.parent` on every incoming message. Do not open links with `window.open` or an `<a target>` as the first choice: ask the host (`ui/open-link`).
- **Job descriptions are untrusted**: they come from the job boards. The description is Markdown (`description_md`): render it with a renderer that escapes HTML first (never `dangerouslySetInnerHTML` on raw text, no raw HTML in Markdown), and only open `http(s)://` links. The same goes for every other string of a job (`title`, `location`, the keys and values of `extra`).
- **Hosts differ.** A host may not support `ui/update-model-context`, `ui/open-link` or `host-context-changed`: every optional request has a fallback or its error is ignored, and the view works without them.

## Talking to the host (MCP Apps)

JSON-RPC 2.0 over postMessage. A request has an id and gets a response with the same id (result or error); a notification has none. This section and the tables below are the specification of what the view sends and expects: follow them. If you use the official SDK @modelcontextprotocol/ext-apps (only if it bundles into the single file), it must produce the same messages; check the SDK's own documentation for its API.

**Start-up**

1. The view sends the request `ui/initialize` with `{ protocolVersion: "2025-06-18", appInfo: { name, version }, appCapabilities: {} }`.
2. The result has a `hostContext`: apply it (Theming).
3. The view sends the notification `ui/notifications/initialized`.

If the host never answers (the file opened in a browser, not in a host), show "Open this view from an MCP client (show_jobs)" after about 2 seconds.

**Host to view**

| Message | Params | What to do |
|---|---|---|
| `ui/notifications/tool-input` | `arguments`: what the agent passed to `show_jobs` | Prefill the controls (`q`, `sort`, `liked`, `applied`, `scored === false`) and remember `uids` |
| `ui/notifications/tool-result` | `structuredContent` (else JSON in the first `text` part of `content`), `isError` | If not an error, it is the first `JobPage`: show it, replacing the list |
| `ui/notifications/host-context-changed` | `theme`, `styles` | Re-apply the theme |
| `ui/resource-teardown` (a request) | | Answer `{ id, result: {} }` |

**View to host**

| Message | Kind | Use |
|---|---|---|
| `tools/call` `{ name, arguments }` | request | Call a jobfinder tool (below). The result is `structuredContent`, else JSON in a `text` part; `isError: true` carries the message in a `text` part |
| `ui/open-link` `{ url }` | request | Open the offer or a link of a description in the browser |
| `ui/update-model-context` `{ content: [{ type: "text", text }] }` | request | Tell the model which job the user is looking at (its uid, title, company, location, score, marks), so that "this job" means something in the chat. The host adds it to the context of the next turn. Ignore a failure |
| `ui/notifications/size-changed` `{ width, height }` | notification | After each render and on resize (a `ResizeObserver` on the body) |

## Theming

`hostContext` gives `theme` (`"light"`/`"dark"`) and `styles.variables`, a map of CSS custom properties of the host (`--color-background-primary`, `--color-background-secondary`, `--color-text-primary`, `--color-text-secondary`, `--color-border-primary`, `--color-ring-info`, `--border-radius-md`, `--font-sans`, `--font-mono`, ...), and `styles.css.fonts`, a CSS string with the `@font-face` rules. Apply the theme with `color-scheme`, set each variable on `:root`, and inject the fonts CSS in a `<style>`. Every colour of the view reads a host variable with a fallback (`var(--color-text-primary, CanvasText)`), so the view looks right with no host context at all. Score colours (good / mid / low) are the view's own.

## The jobfinder MCP server (the contract)

The server is the jobfinder project's `jobfinder mcp` (stdio). The view only ever calls these four tools, through the host; it must not depend on any other. Keep the TypeScript types in `src/api/` in sync with the models below; if the server changes, the change is made in jobfinder first.

**Tools the view calls**

- `list_jobs(...)` returns a `JobPage`. Filters (all optional, a filter left out does not filter): `uids` (only these jobs), `q` (text in the title or the company name, case ignored), `text` (whole words or phrases searched in the title, the location and the description), `text_mode` (`"any"` | `"all"`), `found_since`, `scored`, `min_score` (0-100), `liked`, `applied`, `expired`, `ats`, `company` (a company slug), `tags` (sectors), `sort` (`"score"`: best first, the default; `"published"`: newest first), `limit` (1-200, default 50), `offset`. The view's search box is `q`, its selector sets `liked` / `applied` / `scored: false`, its sort is `sort`, "More" is `offset`, and the jobs picked by the agent are `uids`.
- `get_job({ uid })` returns a `JobDetail`.
- `set_liked({ uid, liked })` and `set_applied({ uid, applied })` return the `JobSummary` of the job. Idempotent: a mark already there keeps its date, removing one clears it. After the call, update the list row and the open detail from the result (`liked`, `applied`).

`show_jobs` is the tool that opens the view; the host calls it, not the view. It takes `uids`, `q`, `text`, `liked`, `applied`, `scored`, `min_score`, `company`, `sort`, `limit`, and returns the first `JobPage`: that is the `tool-result` notification.

**Models** (JSON; dates are ISO 8601 strings, `null` when missing)

```ts
interface JobSummary {            // a row of the list
  uid: string;                    // "ats:slug:id", the key of a job
  title: string | null;
  company: string;
  location: string | null;
  url: string | null;             // the offer; open it only if it is http(s)
  published_at: string | null;
  found_at: string | null;        // when jobfinder first stored it
  scored: boolean;
  score: number | null;           // 0-100; null when not scored OR rejected by a knockout
  liked: boolean;
  applied: boolean;
  expired: boolean;               // no longer listed by its company
  excerpt: string | null;         // passage of the description around the first `text` word found
}
interface JobPage { total: number; offset: number; jobs: JobSummary[] }  // total counts every page

interface JobDetail {             // the selected job
  uid: string; ats: string; company: string; company_slug: string;
  title: string | null; location: string | null; url: string | null;
  published_at: string | null; updated_at: string | null;
  description_md: string | null;  // Markdown, untrusted
  extra: Record<string, unknown>; // what the job board sent with no field of its own (remote policy, salary, team...); its keys depend on the board. The agent reads it; the view does not show it
  found_at: string | null;
  liked_at: string | null; applied_at: string | null; expired_at: string | null;  // a date = the mark is set
  score: number | null;
  score_details: ScoreDetails | null;  // null when not scored
  scored_by: string | null;       // "agent", else the LLM asked
  model_used: string | null;
}
```

`score === null` has two meanings, told apart by `scored` (list) or `score_details` (detail): **not scored** (show "â€“") and **rejected by a knockout** (show "âœ—"). Do not mix them up.

`score_details` is the stored score without its `meta` and `value`: `criteria` (a map: criterion name to `{ score, justification }`, `score` possibly null) and `knockouts` (a map: knockout name to `{ triggered, justification }`). Show every criterion with its level and justification, and only the knockouts that are triggered. Treat the shape as loosely typed: a missing key must not break the view.

A date without a timezone is UTC. Show dates as `YYYY-MM-DD`.

**Errors.** A failed `tools/call` comes back with `isError: true` and a readable message (a missing file, a storage problem, an unknown uid, for example): show it where the result would be (in the list header or the detail pane), never an empty screen and never a crash. A job can disappear between the list and the detail (a search deletes the jobs that left their board): handle "no stored job has the uid".

## What the view does

A two-pane layout (stacked under 640px wide): on the left the search box, the selector (All / Liked / Applied / Not scored), the sort (Best score / Newest), the count, and the list of jobs with their score badge (good >= 70, mid >= 40, low below, "â€“" and "âœ—" as above), title, company, location and date, marks (liked, applied, expired) and excerpt; on the right the selected job: title, place and dates, Like / Applied toggles, "Open the offer", the score and its criteria, the description, and the uid at the bottom.

Behaviours to keep:

- Typing in the search box reloads from offset 0 after a short debounce (about 300 ms); "More" appends the next page (`offset` = jobs already shown). Ignore a response that is no longer the latest request (a job picked meanwhile, a search typed since).
- When the agent gave `uids`, the view shows only those jobs and says so ("Picked by the agent (n)") with a button that clears them and shows everything.
- Selecting a job calls `get_job`, shows it, and tells the model (`ui/update-model-context`).
- The list and the detail scroll on their own; report the size to the host after every render.

## Developing without a host

The view is only useful inside a host, so keep it testable without one:

- A **mock host** (`src/dev/mockHost.ts`, used by `npm run dev` only, never in the build) plays the host's side of the protocol from fixtures in `src/dev/fixtures/` (a `JobPage`, `JobDetail`s with and without a score, a knocked-out job, an expired one, a long description, hostile strings). It answers `ui/initialize`, sends `tool-input` and `tool-result`, and answers `tools/call`.
- All traffic goes through one module (`src/host/`), the only code that touches `postMessage`; components get typed functions (`listJobs`, `getJob`, `setLiked`, ...) and never the raw protocol, so the tests replace that module.
- Tests (Vitest, React Testing Library) never touch the network and never need a real host: they use the mock. Cover: the Markdown renderer's escaping (a `<script>` or an `onerror=` in a description stays text; a `javascript:` link is not a link), the three score states, the mark toggles, the debounce and the "latest request wins" rule, the `uids` mode, and the host's missing features (no `update-model-context`, no `open-link`, no `hostContext`).

To try the real thing, run the jobfinder server (`uv run jobfinder mcp` in the jobfinder repository) in an MCP-Apps-capable client, with the resource replaced by the file you built, and ask the agent to show some jobs.

## Release

A release takes two steps. First a pull request "Prepare vX.Y.Z" holds the `## X.Y.Z` section of `CHANGELOG.md` (titles like uv's: no `v`, then `Released on YYYY-MM-DD.`) and the version bump, made with `npm version X.Y.Z --no-git-tag-version` (it updates `package.json` and `package-lock.json`; the version reported to the host is read from `package.json`, never written by hand elsewhere). Once it is merged, run the `Release` workflow by hand (`workflow_dispatch`, from `main` only) with one input, `tag` (`vX.Y.Z`, must not exist yet). It fails unless the tag, the version of `package.json` and a non-empty section of `CHANGELOG.md` agree. It then runs the CI (lint, format check, typecheck, test), builds, and creates the tag and a release titled `UI X.Y.Z`, whose notes are that section of the changelog, with two assets, **`index.html` and its SHA-256 `index.html.sha256`** (the `sha256sum` format). The version is carried by the tag and the title, not by the asset names: jobfinder downloads `releases/download/<tag>/index.html`, checks it against the `.sha256`, and pins the tag on its side. Never publish a build that did not pass the checks. The changelog section says which jobfinder tool contract the build targets (the tool names and the fields above); a breaking change of the contract is a major version.

## Notes

- Plain and boring: this is a small view. No router, no global state library, no CSS framework, no UI kit. React state and hooks are enough; CSS is one stylesheet (CSS modules or plain), written with the host variables.
- Accessibility: the list rows are buttons (`aria-current` on the selected one), toggles use `aria-pressed`, controls have an `aria-label`, and everything works from the keyboard.
- Strings are English only for now, in one place (`src/strings.ts`) so that they can be translated later.
- README.md is the documentation of the project and must match it: update it in the same branch when a command, the build or the release process changes.

## Git rules

- Never commit nor push on main.
- For every task, run `git fetch`, then create a dedicated branch `claude/<subject>`
  from `origin/main`, or from `origin/<base>` if I name another base branch:
  `git switch -c claude/<subject> --no-track origin/<base>`.
- Make small and clear commits so your dev is easy to read, then push with
  `git push -u origin <branch>`.
- Never create merge commits. To bring in other changes, use `git merge --ff-only`;
  if the branches have diverged, use `git rebase` instead. Never run plain `git merge`
  or `git pull` without `--ff-only` or `--rebase`.
- Never use `--force`. After rebasing your own `claude/<subject>` branch that was
  already pushed, use `git push --force-with-lease`. Never force push any other branch.
- Never merge to main.
