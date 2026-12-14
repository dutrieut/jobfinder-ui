# jobfinder-ui

The jobs view of [jobfinder](https://github.com/dutrieut/jobfinder), built as an **MCP App**
(`io.modelcontextprotocol/ui`): one self-contained HTML file that an MCP client (Claude Desktop, ...)
renders in a sandboxed iframe when the agent calls the tool `show_jobs`.

The view has no backend and no data of its own. Everything comes from the jobfinder MCP server
(`list_jobs`, `get_job`, `set_liked`, `set_applied`), which it reaches through the host over
JSON-RPC 2.0 and `postMessage`. [CLAUDE.md](CLAUDE.md) is the reference: sandbox constraints,
protocol, server contract and behaviour of the view.

The deliverable is `dist/index.html`: a single file, no external resource.

## Requirements

- Node >= 24 (see `.nvmrc`) and npm.

## Commands

```bash
npm ci                 # install
npm run dev            # Vite dev server with the mock host
npm run build          # dist/index.html, then scripts/check-dist.mjs
npm run typecheck      # tsc --noEmit
npm run lint           # eslint
npm run format         # prettier --write
npm run format:check   # prettier --check
npm test               # vitest
npm run test:coverage  # vitest with coverage
npm run check          # lint, format:check, typecheck, test, build: run it before each commit
```

`scripts/check-dist.mjs` fails the build if `dist/` holds anything but `index.html`, or if the HTML
references an external resource. It prints the size of the file.

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request and on pushes to `main`: `npm ci`, lint,
format check, typecheck and tests (the same steps as `npm run check`, without the build). The
release workflow reuses it (`workflow_call`). `.github/workflows/zizmor.yml` audits the workflows
themselves with [zizmor](https://docs.zizmor.sh/) on the same triggers (configuration in
`.github/zizmor.yml`).

## Release

1. Open a pull request "Prepare vX.Y.Z" with the changelog entry and the version bump:

   ```bash
   npm version X.Y.Z --no-git-tag-version   # updates package.json and package-lock.json
   ```

   and a `## X.Y.Z` section in `CHANGELOG.md` (no `v` in the title), which says which jobfinder tool
   contract the build targets. Merge it.

2. In the GitHub Actions tab, run the `Release` workflow (`.github/workflows/release.yml`) on
   `main` with the input `tag`: `vX.Y.Z`. Or: `gh workflow run release.yml -f tag=vX.Y.Z`.

The workflow fails if the tag already exists, or if the tag, the version of `package.json` and the
`CHANGELOG.md` section do not agree. Otherwise it runs the CI, builds, then creates the tag and a
release titled `UI X.Y.Z`, with the changelog section as notes and two assets: `index.html` and
`index.html.sha256` (`sha256sum` format). The names do not contain the version: it is in the tag, so
the download URL is `https://github.com/dutrieut/jobfinder-ui/releases/download/<tag>/index.html`.

## Trying the view with the mock host

`npm run dev` opens the view inside an iframe played by a mock host (`src/dev/`). The mock host
answers `ui/initialize`, sends `tool-input` and `tool-result`, and answers `tools/call` from the
fixtures in `src/dev/fixtures/`: scored, not scored, rejected by a knockout, expired, a long
description, hostile strings (`<script>`, `javascript:`), and enough jobs to need "More".
Marks (Like / Applied) are kept in memory until the page is reloaded.

Query parameters of the dev page:

| Parameter           | Effect                                                       |
| ------------------- | ------------------------------------------------------------ |
| `?theme=dark`       | dark host theme                                              |
| `?uids`             | `show_jobs` was called with `uids` ("Picked by the agent")   |
| `?silent`           | the host never answers ("Open this view from an MCP client") |
| `?no-context`       | `ui/initialize` answers without a `hostContext`              |
| `?no-model-context` | `ui/update-model-context` is not supported                   |
| `?no-open-link`     | `ui/open-link` is not supported                              |

The mock host is imported behind `import.meta.env.DEV`: it is not part of the production build.

To try the real thing, run the jobfinder server (`uv run jobfinder mcp` in the jobfinder repository)
in an MCP-Apps-capable client, with the resource replaced by the built file, and ask the agent to
show some jobs.

## Structure

```
src/
  api/          types of the server contract (JobSummary, JobPage, JobDetail, ...) and the
                functions that narrow untrusted data into them
  host/         the only code that touches postMessage: JSON-RPC connection (ids, timeout,
                event.source check), protocol narrowing, and the typed functions
                (listJobs, getJob, setLiked, setApplied, openLink, updateModelContext, reportSize)
  hooks/        state of the list (filters, debounce, latest request wins), of the detail, size reporting
  components/   JobList, JobDetailPane, ScoreBadge
  markdown/     Markdown renderer that never produces HTML: React escapes every string
  dev/          mock host and fixtures (dev only)
  test/         test setup and a fake host
  strings.ts    every string of the view, in one place
  theme.ts      applies the host theme and CSS variables
scripts/        check-dist.mjs
```

Components never see the raw protocol: they get a `HostApi` (`src/host/api.ts`), which the tests
replace with a fake.

## Safety of job data

Job descriptions and every other string of a job come from the job boards and are untrusted.
They are rendered as React text, the Markdown renderer produces elements (never HTML), only
`http(s)` links are links, and `dangerouslySetInnerHTML` is forbidden by ESLint.
