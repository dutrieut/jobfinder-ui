# Changelog

## 0.1.1

Released on 2026-12-15.

### Contract

- No change: still targets the jobfinder tools `list_jobs`, `get_job`, `set_liked` and `set_applied`,
  and the `JobSummary`, `JobPage` and `JobDetail` models described in `CLAUDE.md`.

### Fixes

- The score is rounded for display, for a clearer view.

## 0.1.0

Released on 2026-12-14.

First release of the jobs view of jobfinder, an MCP App rendered as a single HTML file.

### Contract

- Targets the jobfinder tools `list_jobs`, `get_job`, `set_liked` and `set_applied`, and the
  `JobSummary`, `JobPage` and `JobDetail` models described in `CLAUDE.md`.
- Opened by the tool `show_jobs`.

### Features

- Two-pane layout: the list of jobs on the left, the selected job on the right (stacked under 640px).
- Search box (debounced), selector (All, Liked, Applied, Not scored), sort (Best score, Newest) and
  "More" to load the next page.
- Jobs picked by the agent (`uids`) are shown alone, with a button to show everything.
- Score badge with its three states (scored, not scored, rejected by a knockout), the criteria with
  their justification, and the triggered knockouts.
- Like and Applied toggles, "Open the offer", and the description rendered as Markdown.
- The model is told which job is selected (`ui/update-model-context`).
- Host theme and fonts applied, with a fallback when the host gives no context.

### Security

- Job descriptions are untrusted: the Markdown renderer escapes HTML and only opens `http(s)` links.
- No network access and no external resource: everything is inlined in `dist/index.html`.
