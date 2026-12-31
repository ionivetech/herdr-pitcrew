# Herdr Pitcrew

## Hand the job to a crew. Keep the decisions.

Describe what you want once. A **lead** plans it, **workers** build it side by side, a **reviewer** looks for bugs and security problems, and you get one inbox with only the questions that are yours to answer. When it is done, you read the diff, fix a line and commit in the same window.

Pitcrew is one [Herdr](https://herdr.dev) layout with fourteen small mods: an agent harness on the left and right, your terminals in the middle.

![Pitcrew: the inbox and every space on the left, a lead and its worker in the middle, and the question that waits for you on the right](preview.png)

*Every picture is the real app in a demo workspace. Projects, people, agents and figures are made up.*

**Add it from Herdr.** Tell your agent:

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout: herdr.dev/layouts/ionivetech/herdr-pitcrew
```

[Why Pitcrew](#why-pitcrew) · [How a job runs](#how-a-job-runs) · [Everything in it](#everything-in-it) · [Install](#install) · [Shortcuts](#shortcuts) · [Privacy and safety](#privacy-and-safety) · [Known limits](#known-limits)

## Why Pitcrew

- **You talk to one agent, not six.** Workers ask the lead. The lead answers only with what your goal, your plan or the code already says, and names the source. Everything else comes to you.
- **Nothing starts without you.** You see the plan first: who does what, with which model, what runs together. Approve it, or ask for changes. It waits as long as you like.
- **Findings stop the line.** When a review finds problems, the job waits. You tick what gets fixed, and the fixes are reviewed again.
- **Real sessions, your rules.** Every agent is a normal Claude Code session in a terminal you can open. Your settings, hooks and permission mode stay in force.
- **You see what it cost.** Each finished job shows its results, time, tasks that had to be redone, and the tokens each model used.
- **Useful without a crew too.** Git, an editor, tasks, an API client, notes and quick open work next to any terminal.

It is not an IDE, and a crew is not for everything. Each agent first reads your own setup, so for a small change one normal session is cheaper. Use a crew for jobs with several parts or several repos.

## How a job runs

**1. Say what you want.** <kbd>⌘</kbd><kbd>⇧</kbd><kbd>C</kbd> opens Crew. Write the goal in any language, paste a screenshot, or name a plan you already have: a Markdown plan with waves, a ticket or a checklist.

**2. Approve the plan.** Read-only searches go first, tasks that can run together stand in one frame, and one click adds a review.

![The plan of a job: three tasks, two of them at the same time, with Approve and start](docs/screenshots/15-crew-plan.png)

**3. Answer what is yours.** Questions show up in the inbox of every space, with choices to click. Open a task to see its result, its files (read from git, not from the agent) and every step it took.

![A finished task: its result, what is left, the files it changed and how it was checked](docs/screenshots/17-crew-task.png)

**4. Decide on the review.** The reviewer checks logic, access control, untrusted input, files and links, secrets and personal data. You choose what gets fixed.

![A review with three problems by severity, ticked for fixing](docs/screenshots/16-crew-review.png)

**5. Finish.** The crew's sessions close, and you get a summary to read or to copy as Markdown into a ticket or a pull request.

![The summary of a finished job: tasks, files, time, review and AI usage](docs/screenshots/18-crew-summary.png)

**6. Look back.** History has every job from every space: tokens by day, model and role, time spent waiting for you, and tasks redone. It is counted from saved data, so it uses no tokens.

![History: totals for 30 days, tokens per day and the list of jobs](docs/screenshots/19-crew-history.png)

## Everything in it

<table>
  <tr>
    <td width="33%" align="center"><a href="#git"><img src="docs/screenshots/03-git-history.png" alt="Git history"></a><br><sub>Git history</sub></td>
    <td width="33%" align="center"><a href="#git"><img src="docs/screenshots/04-diff.png" alt="Diff with changed words"></a><br><sub>Diff with changed words</sub></td>
    <td width="33%" align="center"><a href="#git"><img src="docs/screenshots/05-compare.png" alt="Compare with a branch"></a><br><sub>Compare with a branch</sub></td>
  </tr>
  <tr>
    <td width="33%" align="center"><a href="#explorer-and-editor"><img src="docs/screenshots/07-explorer-editor.png" alt="Explorer and editor"></a><br><sub>Explorer and editor</sub></td>
    <td width="33%" align="center"><a href="#dev"><img src="docs/screenshots/10-problems.png" alt="Problems"></a><br><sub>Problems</sub></td>
    <td width="33%" align="center"><a href="#api-and-api-client"><img src="docs/screenshots/20-api-client.png" alt="API Client"></a><br><sub>API Client</sub></td>
  </tr>
</table>

| Feature | In short | Mod ID |
|---|---|---|
| [Crew](#crew) | A lead that plans, workers that build, a reviewer that checks | `crew` |
| [Inbox and spaces](#inbox-and-spaces) | What waits for you, and what runs in every project | `crew` |
| [Git](#git) | Changes, history graph, diffs with changed words, compare, review of agent changes | `git-panel` |
| [Explorer and editor](#explorer-and-editor) | File tree, file tabs with find, outline and blame, project search | `code-editor` |
| [Dev](#dev) | Scripts to run, ports in use, type and lint errors | `devtools` |
| [API and API Client](#api-and-api-client) | Read the project's OpenAPI file, and call it | `api-docs`, `requests` |
| [Notes](#notes) | A checklist per space, sent to an agent in one click | `notes`, `scratch` |
| [Quick open and space switcher](#quick-open-and-space-switcher) | Any file or project, a few letters away | `quick-open`, `projects` |
| [AI usage](#ai-usage) | Claude and Codex limits in the status bar | `ai-usage` |
| Top bar and frame | Space button, tabs, panel switch, pane headers | `tabs-graph`, `pane-header` |
| File icons | Material Icon Theme icons in every list | `devicons` |

All of them follow your Herdr theme.

## The tour

Keys below are the macOS ones. On Windows and Linux, see [Shortcuts](#shortcuts).

### Crew

- **Long plans run in rounds.** Up to 12 tasks at a time. When a wave is done, **Continue** goes on with the same lead, also days later. Or let everything left run without asking.
- **Work side by side, safely.** Up to 3 tasks at once, or 1 to 8 if you choose. Two workers never change the same repo at the same time.
- **A model per role.** Pick one for lead, scout, worker and reviewer from the ones your Claude Code knows: always the newest of a family, or one exact version.
- **Change your mind halfway.** Write to the lead at any time. It answers in the panel and passes it on to the tasks it changes. Decisions it made from your plan are listed, so you can overrule them.
- **Mistakes go back.** The lead sends wrong work back to the same worker, twice at most, then asks you.
- **Close and come back.** Sessions of finished rounds close to free memory. **Resume** opens them again for as long as Claude Code keeps its transcripts (30 days by default).
- **Works with your privacy hooks.** When a hook of yours refuses a prompt, Crew sends it once more with personal data masked, and tells you if that is refused too.
- **Part of the rest.** A task's changes open in Git's review, **Commit…** fills the commit box of the right repo, and what is left can go to Notes.

The review is an AI reading code, not a security audit.

### Inbox and spaces

The sidebar works with or without a crew. The **Inbox** holds what waits for you in any space, answerable in place, and every agent that finished while you looked elsewhere. Below it, each **space** shows its branch, changed files (±), commits to push (↑), and what runs in it: agents and for how long, other programs, and its crew's tasks. <kbd>⌘</kbd><kbd>1</kbd> to <kbd>9</kbd> go there.

### Git

**What changed, and what to do with it.** <kbd>⌘</kbd><kbd>⇧</kbd><kbd>G</kbd>

![The commit graph with branches and tags beside the selected commit and its diff](docs/screenshots/03-git-history.png)

- **Read a change** side by side or unified, with the changed words marked. Stage a hunk, or single lines.
- **Review agent changes** shows what changed since the agent started. Accept or revert each hunk; comments go to an agent through Notes.
- **Before you merge,** compare with any branch: every file that differs, and the ones that will conflict.
- **Sync** with fetch, pull and push; switch branches or worktrees; stash; resolve conflicts. Nothing rebases, resets or forces.

![A diff with the changed words highlighted and Stage hunk on each block](docs/screenshots/04-diff.png)

![Compare with a branch: the changed files, one of which would conflict](docs/screenshots/05-compare.png)

Every commit opens as a tab too: [its files on the left, the diff on the right](docs/screenshots/06-commit.png).

### Explorer and editor

**Read and fix without switching apps.** <kbd>⌘</kbd><kbd>⇧</kbd><kbd>E</kbd>

![A TypeScript file open in a tab beside the Explorer tree](docs/screenshots/07-explorer-editor.png)

- **In a file:** find and replace, outline, blame, file history and a merge-conflict resolver. Previews for Markdown, CSV, JSON and HTML.
- **In the project:** <kbd>⌘</kbd><kbd>⇧</kbd><kbd>F</kbd> groups matches by file, and replaces across files after a confirmation.
- **Files:** create, rename and move; delete goes to the Trash.

![Project search: the matches grouped by file](docs/screenshots/08-search.png)

### Dev

**Run it, see what's listening, see what's broken.** <kbd>⌘</kbd><kbd>⇧</kbd><kbd>R</kbd>

![Problems as a tab: four TypeScript errors in one file](docs/screenshots/10-problems.png)

- **[Tasks](docs/screenshots/09-dev-tasks.png):** one click runs scripts from package.json, Makefile, justfile, Taskfile, composer, deno, Rakefile, Cargo or Go. `.env` files show which keys are missing or empty; values stay hidden.
- **Ports:** what is listening and which folder started it, with Stop.
- **Problems:** runs tsc, eslint, go vet, golangci-lint or ruff. A click opens the file at the line.

### API and API Client

**The API the project serves, readable and callable.** <kbd>⌘</kbd><kbd>⇧</kbd><kbd>A</kbd> finds the OpenAPI or Swagger file and lists every endpoint with its parameters, body, examples and responses.

![An endpoint: the request body, an example and the 201 response](docs/screenshots/11-api.png)

**Try it** opens the endpoint in an HTTP client like Bruno. Paste a cURL command to fill it in, use `{{name}}` from your `.env` file, and keep requests per repository.

![The API Client: a POST request with its JSON body and the 201 response](docs/screenshots/20-api-client.png)

It sends with `curl` (5 MB, http and https only). Secrets typed as plain text and response bodies are never saved. No scripts.

### Notes

**The to-do list next to the agent.** <kbd>⌘</kbd><kbd>⇧</kbd><kbd>N</kbd> keeps a checklist per space. Send a note to the running agent, start Claude or Codex with it as the prompt, or turn checked notes into a commit message. <kbd>⌘</kbd><kbd>⇧</kbd><kbd>O</kbd> opens scratch notes.

![The Notes panel with a checklist for the acme-shop space](docs/screenshots/12-notes.png)

### Quick open and space switcher

**Any file, any project.** <kbd>⌘</kbd><kbd>O</kbd> and part of a name: `qomj` finds `quick-open/main.js`, `name:42` goes to a line, <kbd>Tab</kbd> searches text. <kbd>⌘</kbd><kbd>E</kbd> lists pinned folders, [open spaces and recent repos](docs/screenshots/02-space-switcher.png); paste a path to open it.

![Quick open over an open file](docs/screenshots/13-quick-open.png)

### AI usage

**Will your limits last?** The status bar shows how much of your Claude and Codex limits is used and when they reset. Hover for each window, with a marker for an even pace.

<img src="docs/screenshots/14-ai-usage.png" width="500" alt="The AI usage card: the 5-hour and weekly windows, each with its pace and time to reset">

### How the mods connect

| From | Action | To |
|---|---|---|
| Dev: a failed task or a problem | send | Notes, which asks which agent gets it |
| Git: line comments | Send to agent | Notes |
| Notes: checked items | Draft commit message | Git commit box |
| Editor: on a route such as `/users/:id` | Find in API Specs | API panel, filtered |
| API endpoint · a port in Dev | Try it · Test | API Client |
| Crew: a task's files · Commit… · what is left | opens | Git diff and review · Git commit box · Notes |
| Dev `.env` choice | follows both ways | API Client |
| API Client: nothing listening | Open Dev tasks | Dev panel |

## Install

Pitcrew runs on **macOS, Linux and Windows** (native, or Herdr's WSL mode).

**From the Herdr gallery.** Tell the agent in Herdr: *"Read ~/.config/herdr-app/AGENTS.md, then add this layout: herdr.dev/layouts/ionivetech/herdr-pitcrew"*. It copies the mods and the layout without overwriting yours, and asks before taking a key you already use. On Windows and Linux, have it use `extras/keys-windows-linux.json` for the shortcuts; `keys.json` holds the macOS ones.

**By hand on macOS or Linux:**

```sh
git clone https://github.com/ionivetech/herdr-pitcrew && cd herdr-pitcrew
./install.sh
```

**By hand on Windows** (PowerShell):

```powershell
git clone https://github.com/ionivetech/herdr-pitcrew; cd herdr-pitcrew
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

Then open Herdr's **Settings** and choose the layout **pitcrew**.

Both scripts copy `mods/` and `layouts/` into your Herdr folder (`~/.config/herdr-app`; set `HERDR_APP_HOME` to change it) and add the shortcuts for your system to `keys.json`. Anything they would replace is first moved to a `.backup-pitcrew-<time>` folder there; nothing is deleted. A key you already use stays yours, and the script tells you which ones it left.

**Claude limits in the status bar** (optional): add the three lines from `extras/claude-statusline-snippet.sh` to your Claude Code statusline script. Codex limits need no setup.

**Coming from Herdr Sidekick?** Pitcrew is its new name. Install it the same way, then choose the layout **pitcrew** once. Your jobs, notes and shortcuts stay. The old `layouts/sidekick.json` can go.

**Uninstall:** switch back to another layout and delete the mods listed under [Files](#files). Your old copies are in the backup folder.

## Shortcuts

| macOS | Windows / Linux | Action |
|---|---|---|
| ⌘E | Alt+Shift+P | Switch space |
| ⌘O / ⌘⇧O | Alt+Shift+O / Alt+Shift+S | Quick open / scratch notes |
| ⌘⇧F | Alt+Shift+F | Find in project |
| ⌘⇧P | Herdr's own | Command palette (bound to `app.palette` in `keys.json`) |
| ⌘↵ · ⌥⌘N · ⌥⌘E | Ctrl+Enter · Alt+N · Alt+E | API Client: send · new · environments |
| ⌘⇧C | Alt+Shift+C | Crew panel (press again to close) |
| ⌘⇧G · ⌘⇧E · ⌘⇧R · ⌘⇧N · ⌘⇧A | Alt+Shift+G · E · R · N · A | Git · Explorer · Dev · Notes · API panel (press again to close) |
| ⌥⌘B | Alt+Shift+B | Show or hide the right panel |
| ⌘1…9 / ⌃1…9 | Alt+1…9 / Ctrl+1…9 | Go to space / tab |
| ↑↓ Home End · ↵ · Esc | same | In any panel list: move, open, leave |
| Space | same | Git Changes: stage or unstage the selected file |
| ⇧F10 or ⌘. | Shift+F10 or Ctrl+. | Explorer: actions for the selected row |
| ⌘S | Ctrl+S | Save the open file |
| ⌘G / ⌥⌘F | Ctrl+G / Ctrl+H | Find / replace in the open file |
| ⌥⌘O · ⌘⇧V | Ctrl+Alt+O · Ctrl+Shift+V | Outline · preview of the open file |
| ⤢ in a panel header | same | Open that view as a big tab |

Find, replace, outline and preview are bound under `mod:code-editor` in `keys.json` (the editor would otherwise swallow some of them), so they apply only while an Explorer or file view has the keyboard and leave Herdr's own keys alone. While find is open the code is read-only; click a line or press Esc to edit there.

Hints inside the panels read your `keys.json`, so they show your own keys if you change them. The tab picker and command palette stay Herdr's.

## Requirements

- **Herdr** desktop app on macOS, Linux or Windows. Built with herdr-app 0.1.21.
- **git** for the Git panel, history and blame.
- **Windows:** [Git for Windows](https://git-scm.com/download/win). Its `sh` runs the panels' small scripts. With Herdr in WSL mode, git and sh come from the distro instead.
- **Crew only:** Node.js and `claude` (Claude Code). Written for macOS and Linux; not tried on Windows.
- Optional:
  - `rg` (ripgrep) makes text search faster.
  - Your project's own checker (tsc, eslint, go vet, golangci-lint or ruff) for Problems.
  - `claude` / `codex` on your PATH for the Notes buttons that start them.

## Privacy and safety

- **An agent never pushes.** A crew agent may commit only when you asked for it and approved a plan that says so. Every other `git commit` and every `git push` from a crew agent is refused.
- **Network only when you ask.** The API Client sends a request (with `curl`) when you send one, including from Try it. Git fetch, pull and push run when you click them. The mods make no other network calls; the Claude Code sessions that Crew starts use the network as they always do.
- Crew keeps one JSON file per space in `data/crew/` of your Herdr folder: the last 20 jobs, up to 14 days. `history.json` there keeps a short summary of up to 500 jobs, with no end date; delete the file to clear it. Likely secrets and personal data are masked before they are saved. Pasted images stay in `data/crew-images/` for 14 days.
- AI usage reads local files: `~/.claude/herdr-usage.json`, written by your statusline, and Codex's own session logs. They hold limits only, no tokens.
- Git: discard, drop stash, delete branch, undo commit and merge abort need a second click. There is no `reset --hard`, force push or `clean -fd`.
- Git: a commit is checked for conflict markers and likely secrets first, files with conflict markers are not staged, and Stage all leaves out new files that look like secrets.
- Files: moves never overwrite, deletes go to the Trash, and a save fails rather than overwriting a file that changed on disk.
- `.env` values stay hidden until you click, and hide again after 30 s. Local file history never copies secret-looking files.
- **Projects you don't trust.** Nothing from a project runs on its own. Problems asks once per folder before its first Check, because linters and `tsc` load the project's own config and binaries. Tasks and tests run only when you click them. HTML files open as source, and render only when you ask for the preview.
- Nothing is written outside the project through a symlinked folder, and git calls ignore a repo's `core.fsmonitor` setting.
- Task output sent to an agent is masked for secrets. Masking and secret detection are pattern based: read what you send.
- API Client requests are kept in Herdr's `shared` store (`app/shared.json`), which every installed mod can read. Secrets typed as plain text are removed before saving.

## Known limits

- Crew runs Claude Code only. Other agents can be picked under Agents and models, but do not start yet.
- In a folder Claude Code has not seen before, a Crew agent stops at its "trust this folder" question. The sidebar shows it; answer it in that terminal.
- **Mod names are shared across Herdr.** Other packs may use the same IDs (for example `git-panel` in herdr-powertools). Installing both replaces one with the other; the install scripts back up what they replace.
- Syntax colours use Herdr's built-in editor grammars. `.vue`, `.svelte`, `.scss` and similar borrow the closest one.
- Find & replace in a file works on the open file. Project-wide replace lives in the search tab.
- Review agent changes starts its baseline when an agent reports "working". An agent that doesn't report status is reviewed against the last commit.
- Previews of HTML, PDF and DOC/DOCX/RTF/ODT use macOS tools (Quick Look, `textutil`). On Windows and Linux these files show their source or an "Open in app" button.
- Delete sends to the Trash on macOS. On Windows and Linux it deletes, after the same confirmation.
- On Windows without WSL, Dev → Ports lists listening ports from `netstat` and cannot show each process's folder.
- CSV previews show at most 20,000 rows and 60 columns.
- Files over 1 MB open read-only and show the first 1 MB.
- Herdr keeps a mod's `localStorage` per mod and per tab, so a choice made in one tab (such as trusting a folder for Problems) is asked again in another.

## Files

<details>
<summary>What is in the repository, and notes for maintainers</summary>

```
layouts/pitcrew.json   the layout
mods/
  tabs-graph     top bar: space button, tabs, panel switch
  projects       space switcher
  crew           lead, workers, sidebar, Crew panel, history
  git-panel      Git panel, diff / compare / commit / history / review tabs
  code-editor    Explorer, file tabs, project search
  devtools       Dev panel: tasks, ports, problems
  api-docs       OpenAPI reader
  requests       API Client (HTTP)
  notes          Notes panel
  scratch        scratch notes
  quick-open     go to file or text
  ai-usage       status-bar limits
  devicons       file icons (Material Icon Theme)
  pane-header    pane headers; a mod tab shows its tab's name
keys.json        macOS shortcuts
extras/          Windows/Linux shortcuts, statusline snippet, maintainer scripts
install.sh       macOS / Linux: backs up, then copies
install.ps1      Windows: the same
```

The mods share state through Herdr's `shared` store and each other's icons, so install them together.

### For maintainers

- `extras/sync-from-live.sh` copies your live mods from `~/.config/herdr-app` into this repo (copying `ui.js` into every mod first). It **overwrites the repo**: run it only when the live copy is the newer one.
- Edit `ui.js` in `mods/git-panel/` and copy it to the other mods; `mods/requests/lib.js` is copied to `mods/api-docs/reqlib.js`.
- Tests: `node extras/self-check.mjs`, `node mods/devtools/parse.test.mjs`, and `for f in extras/*.test.mjs; do node "$f" || break; done`. Then `herdr-app check mods/<name>`.
- Use `localStore(cx)` from `ui.js`, not `localStorage`: after some `await`s Herdr runs a mod's code against another mod's store.

- Crew: `crew.mjs` is the only program that writes the crew file. `node extras/crew-demo/demo.mjs` fills a sandbox Herdr with fictional projects and pretend agents (no tokens used); it refuses to run outside a sandbox.

</details>

## License

MIT, see `LICENSE`. Bundled icons: MIT, see `THIRD_PARTY_NOTICES.md`.
