# Sidekick

An agent harness in one window. You describe a job once: a lead plans it, workers build it side by side, a reviewer looks for bugs and security problems, and an inbox on the left brings you only the questions that are yours to answer. Herdr's terminals stay in the middle. A rounded right panel holds six tools, one at a time: Crew with the plan, the questions, the review and a history of every job with its AI usage; Git with a history graph, word-level diffs, compare against any branch and a review of what an agent changed; an Explorer with project search and an editor; a Dev panel that runs the project's tasks, lists ports and shows type and lint errors; checklist Notes you can send to a running agent; and a reader for the OpenAPI file, with an HTTP client. Any of them opens full size as a tab. A quick-open box, a space switcher and a status-bar chip for the Claude and Codex limits complete it. It follows your Herdr theme and works on macOS, Linux and Windows (Crew is written for macOS and Linux).

![Sidekick](preview.png)

## What you see

- **Sidebar**, 312 px, `chrome` background, from top to bottom:
  - Herdr's brand row (46 px, window drag);
  - `crew` with `{part: "side"}`:
    - **Inbox** (only when something waits): a red "N for you" pill, then one row each with a 26 px tinted icon chip, the question or event, the space, and its age; choices are buttons in the row. A full-width hairline closes it.
    - **Spaces**: a 28 px coloured initial, the name, the branch, `±` changed files, `↑` commits to push and ⌘1–9. The active space is one raised card with all that runs in it: the lead with "2 of 5" and a segmented progress bar, its tasks, other agents and programs. Rows keep one indent, active or not.
  - the shipped footer (69 px, Settings / Add machine).
- **Top bar**, 42 px, the `tabs-graph` mod. Every control in it is 28 px high with a 6 px radius. From left to right:
  - **Space button**: a coloured initial avatar (same colours as the sidebar), the space name, its branch in dim text and a chevron. It opens the space switcher.
  - **Tabs**: the active tab is raised with a faint shadow. Close (20 px) shows on the active tab and on hover.
  - On the right: `+`, search (quick open), scratch notes, then the **panel switch**. These are labelled segments (Crew, Git, Explorer, Dev, Notes, API); the open one sits on an accent-tinted pill that slides between segments in 160 ms. Dev carries error/warning glyph counts.
- **Main area**: Herdr's tab pane with 8 px padding and gap.
- **Crew panel**: the goal, "2 of 5 done · 14m · 205k tokens", a segmented bar, then Overview / Activity / Changes.
  - Overview is one card that says whose turn it is and holds the one main action (approve the plan, answer, decide on a review, continue, finish), then this round's tasks; tasks that run together share a frame.
  - A task page has its result, what is left, its files from git, and folds for tests, reasons, steps and instructions.
  - A finished job turns into a summary (tasks, files, time, tokens by model and role, Copy report). The clock icon opens History: totals for 7 days, 30 days or all time, a bar chart of tokens per day, and every job.
- **Right panel**, a `stack` of six mod blocks with 10 px clipped corners. Every panel has:
  - a 50 px header: title, a dim subtitle, actions on the right, and ⤢ "Open in a tab";
  - a segmented tab row where the active segment is an accent-tinted pill;
  - rows 28 px high, with an inset rounded selection that turns accent-tinted while the list has the keyboard.
- **Status bar**, 28 px, `chrome`, spanning the whole window: Herdr's `workspace-status` on the left and `ai-usage` (300 px) on the right. The usage chip shows a 14 px ring, the tool name, the percentage and a reset countdown; it turns yellow at 70 % or when ahead of pace, and red at 90 %.
- **Type and colour:**
  - Text sizes are 11 (meta), 12.5 (body), 12 (mono), 13 (panel title) and 15 (tab title).
  - Colours are the theme's roles. The ANSI state colours (green, yellow, red, cyan, magenta) are re-saturated to at least 0.72 saturation and lightened or darkened until they reach 4.5:1 against the surface.
  - One hairline colour. Shadows only on floating things: menus, popovers, the find bar and hover cards.

## How it behaves

- **Agent status**, the same everywhere: working is a yellow spinner with what it does now and for how long; blocked (waits for you) is a red question mark, an Inbox row and a warning on the Crew tab; done is a blue check, and an Inbox row until you open it; idle is plain dim text.
- **Crew:**
  - The lead (Claude Code) reads the goal or plan file, proposes a round of up to 12 tasks and waits. Approve starts it; up to 3 run at once (1–8), never two workers in one repo.
  - Workers ask the lead; it answers only from the goal, plan or code and names the source, else it asks you.
  - A review with problems blocks the round until you tick what gets fixed; the fixes are reviewed again.
  - Finish job closes the crew's sessions and shows the summary; Reopen brings the lead back. It refuses while an agent is still at work.
  - Enter sends, Shift+Enter starts a new line; images can be pasted or dropped.
- **Panel switch and keys:**
  - Clicking a segment opens that panel; clicking the open one hides the panel.
  - ⌘⇧C/G/E/R/N/A (Alt+Shift+C/G/E/R/N/A on Windows and Linux) toggle Crew/Git/Explorer/Dev/Notes/API and put the keyboard on that panel's list (`shared("panel.focus")`).
  - Key hints in the panels come from `keys()`, formatted per platform (`keyLabel`/`keyOf` in `ui.js`): ⇧⌘P on macOS, Ctrl+Shift+P elsewhere. Off macOS the mods treat Ctrl as ⌘ (Ctrl+S saves, Ctrl+G finds).
  - The palette entries "Open … panel" only open.
  - The open panel is remembered per space.
  - ⤢ "Open in a tab" opens the big tab and hides the panel, so the tab gets the full width.
- **Lists:** ↑↓, Home/End, ↵ opens, Esc leaves.
- **Destructive actions:** one click arms a red "Confirm …" button; the second click acts. Quick-to-redo deletes act at once and show an 8 s Undo bar.
- **Space switcher (⌘E)**, a 460 × 420 px popup (under its button when clicked; "Open folder…" stays below the list):
  - Pinned, open spaces, and recent repos (30 at most, missing folders hidden). Type to filter, or paste a path to open it.
  - Pin and × show on the selected row.
  - Header 52 px; key-cap hints in the footer.
- **Git:**
  - **Changes** shows staged and unstaged files with +/− buttons. Space stages; Discard asks twice.
  - The commit box is pinned at the bottom and grows to 120 px. Commit & push has its own button.
  - Stashed (folded) sits below the list.
  - **History** is a lane graph. Ref pills carry branch/tag icons; HEAD has a ring.
  - **Diff tabs:**
    - Each changed line has a 3 px colour bar, and changed words are highlighted.
    - Hunk bands read "Lines a–b · function".
    - Split and unified views are a segmented pill.
    - Picking lines shows a floating "N lines picked · Stage · Discard · Esc" pill.
  - **Compare** lists files that differ from any branch (remembered per repo) and marks hard and possible conflicts.
  - **Review agent changes** compares against a baseline snapshot taken when an agent starts working.
- **Explorer:**
  - Lazy tree with faint indent guides; the selected folder's guides are stronger. Git-ignored entries are faded.
  - Status colour plus letter per file; a dot marks unsaved edits.
  - ⇧F10 or ⌘. opens row actions.
  - File tabs have a segmented breadcrumb, a floating find card at the top right (while it has matches, a read-only view marks them all in the code), an outline with kind icons, blame, a history split and a conflict resolver.
- **Dev:**
  - Tasks with a folded Environment section; a running task has a pulsing green dot.
  - Ports in monospace accent; Stop asks first.
  - Problems with a severity filter; they open as a big tab.
- **API:**
  - Endpoints with 44 px tinted method pills (GET info, POST success, PUT/PATCH warning, DELETE danger, shown as "DEL").
  - The tab shows parameters, the body, example cards with Copy and JSON colours, and response-code pills; three columns above 1100 px.
- **Links between mods:** Dev (failed task, problem) and Git (line comments) send to Notes; Notes drafts the Git commit message; the editor filters the API panel; Try it and Ports Test open the API Client; the `.env` choice is shared by Dev and the client (`env.selected`, keyed by repo top); a refused send offers Open Dev tasks.
- **Narrow panes:** Commit and Review stack the file list above the diff.
- **Notes:**
  - A per-space checklist where done items are struck through.
  - Scratch is a folded section, at most 3 rows tall. Notes untouched for 7 days move to Trash.
  - Notes go to the running agent, or to a new Claude/Codex tab.
- **AI usage:** the hover card shows per-window bars with a 1×8 px pace tick at elapsed %, a status line (Ahead of pace / On pace / Plenty left, plus the reset time) and a 24 h sparkline (96 × 15-min buckets in localStorage).

## Built from

- **Layout** `layouts/sidekick.json`, cloned from `main`. Tree:
  - `root` (column, canvas; `titlebar: none`; traffic lights [12, 16]; `link_handlers: ["code-editor"]`)
    - `window-body` (row, 1 px border divider)
      - `sidebar` (column 312 px, min 44, max 480, chrome)
        - `brand`: workspace-chrome, 46 px
        - `crew-side`: crew `{part: "side"}`
        - `sidebar-footer`: workspace-chrome `{footer: true}`, 69 px
      - `work` (column)
        - `tabs`: tabs-graph, 42 px
        - `work-body` (row, padding 8, gap 8)
          - `main`: tab pane, radius 10, border 1, accent focus
          - `panel` (column 460, min 280, max 900, hidden, `corners` 10 with outside `canvas`)
            - `panel-body` (stack): `crew` crew `{part: "board"}`, `graph` git-panel, `editor` code-editor, `dev` devtools, `notes` notes, `api` api-docs
    - `status-row` (row 28, chrome)
      - `status`: workspace-status, weight 1
      - `ai-usage`: ai-usage, 300 px
- **Mods:**
  - In the layout: crew, tabs-graph, git-panel, code-editor, devtools, notes, api-docs, ai-usage.
  - `requests` is not in the layout: it opens as a tab named "API Client" (button or "Try it" in the API panel, "Test" on a port in Dev, or the palette). Keys under `mod:requests`: ⌘↵ send, ⌥⌘N new, ⌥⌘E environments. Its `lib.js` is copied to `api-docs/reqlib.js`.
  - Overlays: `projects` (space switcher), `quick-open`, `scratch`.
  - `pane-header`: a copy of Herdr's `pane` header mod, set as the main tab pane's header. A mod pane shows its tab's name instead of the mod ID.
  - `devicons` (file icons).
  - Shipped mods used: workspace-chrome, workspace-status.
- **Shared design system:** `mods/git-panel/ui.js`, with an identical copy in each mod. It provides palette/vivid, tokens, and the button, tabs, section, state, confirm, undoBar, split, sel and float helpers.
- **Herdr API used:**
  - `spaces`, `panes`, `shared`/`setShared`, `layout`, `run`: `tab.new`, `space.new`/`select`/`close`, `layout.show`/`hide`, `mod.open`, `overlay.close`.
  - `openOverlay`, `exec`, `readTextFile`/`writeTextFile`, `watchFolder`, `localStorage`, `nextCommand`, `theme`.
- **Programs run:** `git`; for Crew `node`, `hc` and `claude`; optionally `rg`, `hc send` (Notes → agent), the project's checker (`npx --no-install tsc`, `eslint`, `go vet`, `golangci-lint`, `ruff`), `lsof`/`kill` (ports; `netstat`/`tasklist`/`taskkill` on Windows without WSL), and macOS `textutil`/`qlmanage` (previews, macOS only).
- **Shell scripts:** every script is POSIX sh, run through `shx()`/`unix()` in `ui.js`: `sh` on macOS and Linux; on Windows the WSL distro's `sh` when Herdr uses WSL, else Git for Windows' `sh.exe` (found from `where git`, once per mod). Tasks on native Windows open in `cmd.exe /k`.
- **Files read outside the mods:**
  - `~/.claude/herdr-usage.json`, written by the statusline snippet in `extras/`.
  - `~/.codex/sessions/**/rollout-*.jsonl`.
  - `~/.local/share/herdr-notes/` (recent folders, pins, scratch notes).
- **Network:** only the API Client's `curl` when a request is sent, and git fetch, pull and push on click.
- **Storage:** mods read and write `localStorage` only through `localStore(cx)` (`ui.js`), which keeps a call that Herdr attributes to another mod out of that mod's store. API Client requests live in `shared`, redacted; on first run it recovers requests that earlier builds left in other mods' stores (those files are not changed).
- **Keys:** `keys.json` (macOS) binds:
  - ⌘E projects, ⌘O quick-open, ⌘⇧O scratch, ⌘⇧F find;
  - ⌘⇧C/G/E/R/N/A → `tabs-graph.panel-*`;
  - ⌥⌘B `layout.toggle:panel`;
  - ⌘1–9 spaces, ⌃1–9 tabs;
  - under `mod:code-editor` only: ⌘G find, ⌥⌘F replace, ⌥⌘O outline, ⌘⇧V preview → `code-editor.*` (the editor would otherwise swallow keys).
- **Keys on Windows and Linux:** `extras/keys-windows-linux.json` binds the same commands to Alt+Shift+P/O/S/F, Alt+Shift+C/G/E/R/N/A, Alt+Shift+B, Alt+1–9 spaces and Ctrl+1–9 tabs, plus Ctrl+G, Ctrl+H and Ctrl+Shift+V under `mod:code-editor`. It avoids Ctrl+letters (terminal programs use them) and Ctrl+Alt (AltGr on Windows).

## Watch out

- Crew: only `crew.mjs` writes `data/crew/<space>.json` (a lock folder, then a rename), because several agents report at once. `history.json` beside it keeps the numbers of up to 500 jobs. Agents get their tools from an MCP server started with each session, so a running session keeps the tools it started with.
- Crew starts Claude Code only; the other agents in "Agents and models" do nothing yet.
- Write `mod.json` (with `"place": "none"` for non-layout mods) before `main.js`. Otherwise Herdr pins the mod into the layout as a block. `install.sh` copies each mod to `<name>.installing` and renames it; `install.ps1` does the same job on Windows.
- Rows inside `v_virtual_list` can't have their own handlers. Clicks go through `on_item_click`, and row actions are resolved from the press position (Changes) or shown only on the selected row.
- `.transition` animates only `opacity`, `width`, `height`, `left` and `top`. There are no colour or transform animations.
- `corners` on the panel clip only when the panel has no border or shadow of its own.
- The socket path must stay under 103 bytes on macOS if you run a second instance with a long `XDG_RUNTIME_DIR` (set a short `HC_SESSION`).
- Claude's usage only updates while Claude Code's statusline runs. The sparkline skips readings older than 20 minutes.
- Panels poll only while visible and while Herdr is in front. Git uses one `git status` per 4 s.

## Done when

- Every `extras/*.test.mjs` and `mods/devtools/parse.test.mjs` passes, and `herdr-app check` passes for all 14 mods.
- `node extras/self-check.mjs` prints `self-check ok`. It covers syntax, status/diff parsers, YAML/OpenAPI, word-diff pairing, and 4.5:1 colour contrast.
- `herdr-app check mods/<each>` passes, and `herdr-app status` shows `"errors": []` with the layout active.
- In a sandbox Herdr, `node extras/crew-demo/demo.mjs` fills four spaces: the Inbox shows a plan and a question, ⌘⇧C opens the same question in the Crew panel, and the active space lists its lead and five tasks. The clock icon opens History.
- ⌘⇧G opens Git with the keyboard on Changes. Space stages the selected file, and the commit box is at the bottom.
- In a diff tab, an edited line shows the changed words highlighted, and picking two lines shows the floating Stage pill.
- Compare against a branch that edits the same lines marks that file with a red warning.
- ⌘⇧A on a repo with `openapi.yaml` lists its endpoints with equal-width method pills. ⤢ opens the three-column tab on a wide window.
- The status bar is one continuous line across the window. The AI chip shows ring, percentage and countdown, and its hover card shows the pace tick.
