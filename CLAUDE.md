# CLAUDE.md

Guidance for working in this repository.

## 1. What this is

dnsdance is a lecture tool for ITS 2300. It walks a real DNS name down the real
hierarchy, one hop per click, and draws each referral as it arrives. It is
hosted at <https://dnsdance.its.ohio.edu>.

It is **not a game**. There is no world generation, no injected fault, no
verdict form, no scoring, no share codes. That is DigSite, which is a different
tool and good at it. Everything here is a real query to a real server.

The interface is DigSite's, deliberately, so the two read as siblings.

## 2. Hard constraints

- **Real queries only.** No simulation, no canned fixtures in the shipped
  product, no reconstruction. If a thing cannot be shown with a real packet, it
  does not go in the diagram.
- **The browser side is vanilla ES5.** Classic `<script>` tags under one
  `window.DnsDance` global. No build step, no external libraries, no CDN, no ES
  modules, no arrow functions, no template literals, no `const` or `let`, no
  classes. Node is not installed on the host and nothing here needs it.
- **Never shell out to `dig`.** A typed command line is parsed into structured
  parameters and answered with dnspython. There is no injection surface and it
  stays that way.
- **One uvicorn worker.** The host wide rate limit in `guard.py` is a module
  level token bucket. Two workers silently doubles the ceiling. The unit file
  says so; keep the query path async so one worker does not block.
- **Almost nothing persists in `localStorage`**: the three accessibility
  preferences (`dnsdance.theme`, `dnsdance.hivis`, `dnsdance.header`) and
  `dnsdance.intro`, which records that the Getting Started window has been shown
  once. Query state never persists; it lives in the URL, so a link opens the
  exact walk it promises. All four keys are cleared together by Clear Local Data
  and by the Firefox reset, so a shared machine greets the next person.
- **No em dash, no en dash, no ellipsis.** Not in code, comments, UI text or
  docs, and not as HTML entities or three periods either. Use a hyphen, a comma,
  parentheses, or the word "to". `tests/scan.py` enforces this.
- **ASCII safe text inside the SVG.** The diagram has to survive a PNG export
  and a PDF page. No arrow glyphs, no box drawing.
- **`:root` defines the full light palette**, `html[data-theme="dark"]`
  redefines it, and the same block is duplicated under `prefers-color-scheme` so
  Auto follows the system. Never define a colour only inside a media query.
- **Light is the default theme** (user 2026-10-09). `theme.js` keeps it in
  `DEFAULT_THEME`, index.html ships `data-theme="light"`, and the pill starts at
  `Light`. The theme is saved only when the visitor cycles it, a chosen Auto as
  `system`; a stored `auto` predates that (every load used to write it back), so
  it records no choice and reads as Light.

## 3. Layout

```
app/query.py     the only socket. One question, one server, no recursion
app/walk.py      the walk. Classification, next hop, glue detours, CNAMEs. The core
app/fmt.py       dig shaped output from a dnspython message
app/cmd.py       typed command line into structured parameters, never a shell
app/guard.py     token buckets, target and name validation, caps
app/dnssec.py    the chain of trust, actually verified against the root anchor
app/models.py    request schemas
app/main.py      routes, presets, resolver list, state sanitising
static/index.html   structure plus ordered script tags
static/styles.css   the DigSite design system
static/iz.css       vendored copy of the shared ECT stylesheet
static/src/net.js       fetch wrappers
static/src/model.js     hops into nodes and numbered arrows, row allocation
static/src/steps.js     the cursor, both stepping models, the step cache
static/src/render.js    the SVG with progressive reveal
static/src/learned.js   the right hand pane, live TTL countdown
static/src/term.js      terminal drag, resize, history. Closed until the menu opens it
static/src/ui.js        toolbar, step controls, narration, URL sync
static/src/theme.js     theme, high visibility, header hide
static/src/iz-about.js  vendored copy of the standard ECT About box, never edited here
static/src/menu.js      drawer and modals
static/src/app.js       boot
docs/            index, student, faculty, maintainer
deploy/          systemd unit and nginx vhost
tools/icons.py   cuts the favicon set out of the brand mark, run by hand
tests/           unit, live, scan, shot
```

`walk.py` and `model.js` are the files that earn comments. Everything else is
DOM or plumbing.

## 4. Invariants

These are load bearing. Breaking one produces a subtly wrong lecture rather than
an obvious crash.

1. **The server holds no session state.** The browser posts the walk state back
   on every step. `_sanitize` in `main.py` revalidates every address and bound,
   because that blob is untrusted input.
2. **The walk logic exists exactly once**, in `walk.py`. The browser drives the
   walk but never decides a next hop. If you find yourself computing one in
   JavaScript, stop: that is a second implementation and it will drift.
3. **The left column means three things in three directions.** The resolver's
   memory sits above it, the network to its right, people below it, and clients
   spread leftwards from seat one so the first never moves when a second
   arrives. Stacking clients vertically draws the answer to the lower one
   straight through the upper one's box.
4. **Rows are allocated lazily and never renumbered.** A zone gets a row the
   first time the walk reaches it and keeps it forever. Nothing is compacted or
   reordered, which is what keeps the picture still while a class is watching.
   Reserving rows from the query name's ancestry up front was tried and is
   worse: it leaves a permanent gap for every ancestor that never hosts a
   nameserver, and `www.ohio.edu` is exactly such a name.
5. **Nodes are keyed on zone plus address, not address alone.**
   `a.edu-servers.net` and `a.gtld-servers.net` are both 192.5.6.30. Keying on
   the address collapses two levels of the hierarchy into one box and loses the
   delegation the tool exists to show. Each box names the zone it answers for,
   so two boxes with the same address do not read as a bug.
6. **Chain ids only ever increase.** A glue detour opens a chain and resuming
   restores the previous id, so a counter that decrements will hand the same id
   to a later alias.
7. **Steps already taken are never re-sent.** `steps.js` snapshots the walk
   state as it stood *before* each hop; by the time a hop is in the list the
   state has moved past it, so re-asking from the state after it sends the
   following question instead. Only live stepping fills those snapshots, so
   re-ask is live only.
8. **A CNAME answered completely in one message is an answer, not a chase.** A
   recursive resolver returns the alias and the target's record together.
   Treating that as an unfinished CNAME sends the walk back to the root for a
   name that was already resolved.
9. **The resolver's cache travels in the walk state, never on the server.**
   `main.py` rebuilds it entry by entry with `_sane_cache` rather than trusting
   what arrives, because a browser could otherwise hand the tool an address to
   go and query. A dropped entry costs one extra real query and nothing else.
10. **A cache hit is an answer.** It routes through `_advance` like any other, so
   a hit on a nameserver address in the middle of a glue detour resumes the
   suspended question instead of ending the walk. Marking it done directly was
   tried and quietly truncated the walk.
11. **A query setting re-runs the query.** The walk state is built once in
    `walk.start` and cannot be retrofitted, so type, mode, DNSSEC, address
    family, step mode and the resolver choice all go through `requery` in
    `ui.js`. Changing one and leaving the old walk on screen with the new badge
    lit reads as a broken toggle, which is exactly how it was reported.
12. **Failure stays specific.** REFUSED from a lame server and a timeout from a
   dead one must not collapse into one state. On failover, report the last real
   failure rather than the last attempt.
13. **Next is the only control, so it has to be alive when there is no walk.**
    There is no Run button. The first press starts the walk, the rest step it,
    and `ui.js` keeps `asked`, the signature of the question the drawn walk was
    started from, so retyping the Name and pressing Next starts a new walk
    rather than stepping the old one and Next comes back to life after a
    finished walk. Disabling Next whenever there is no plan, which is what the
    old rule did, now locks the tool shut. Compare against `asked` rather than
    against `plan.qname`: a reverse lookup legitimately disagrees, because the
    server rewrites `8.8.8.8` into `8.8.8.8.in-addr.arpa`.

## 5. Verification

```bash
.venv/bin/python -m pytest tests/test_unit.py -q   # offline, always green
.venv/bin/python -m pytest tests/test_live.py -q   # real servers
.venv/bin/python tests/scan.py                     # house rules
.venv/bin/python tests/shot.py www.ohio.edu --steps 11 --every
```

`tests/shot.py` drives the real page in headless Chromium through Playwright
(a Python package, so still no Node) and writes a screenshot per step. **Read
the PNGs.** A zero exit code says the script ran, not that the diagram drew.

The live tests assert facts about the actual internet and will fail if a zone
changes. That is the intent. Check whether the delegation really moved before
assuming the code broke.

Acceptance cases worth keeping working:

- `www.ohio.edu A` iterative: 8 queries, 18 arrows, one glue detour, one CNAME
  restart
- `www.ohio.edu A` recursive: exactly 1 query
- `cloudflare.com A` with DNSSEC: DS at every level, RRSIG on the answer
- `ohio.edu DS` with DNSSEC: NSEC3, state `proven-unsigned`
- `com NS` with `bufsize=0`: truncates and retries over TCP
- `cloudflare.com A` validated: secure, every link checked from the root anchor
- `www.ohio.edu A` validated: insecure at `ohio.edu`, proven by NSEC at `edu`
- `dnssec-failed.org A` validated: bogus, no key hashes to the parent's DS
- `www.ohio.edu A` twice through one resolver: 8 queries then 0

## 6. Standing rules

1. **Do not commit unless asked.** `git-go.sh` is the user's to run.
2. **Comment non obvious mechanics only.** `walk.py` and `model.js` earn
   comments because the invariants they hold are not visible from the code. The
   DOM files do not.
3. **Keep the `TODO.md` Remaining table sorted by tier**, S to L, then by ID
   within a tier. Re-sort on every edit. The same order applies when summarising
   it in chat.
4. **Present the TODO as Done, then Remaining, then notes and suggested next
   steps.** That is the order in `TODO.md` and the order for **every** report on
   the state of the work, not only when the tables are asked for by name.
   Finishing an item counts as such a report. Do not open with prose about what
   was just built and leave Remaining as a footnote: lead with the Done table,
   then Remaining, then close on notes and next steps. What was just shipped
   belongs in its Done row and in the closing notes.
5. **No build order opinion in the table.** Do not sort a backlog hardest first
   or bake a priority into the row order; the tier and ID sort is the only
   order. The closing next steps paragraph is the one place a recommendation
   belongs, and it argues from dependencies, or from a defect being a defect,
   never from difficulty.
6. **Images live in `static/images/` and are referenced relatively.** The brand
   mark follows the house convention `ducky-small-canvas-clear-<tool>.png`.
7. **`iz.css` is vendored, not authored here.** It is a copy of
   `OHIO-ECT/izzy-tools` at `iz/iz.css`. DigSite links `../iz.css` from a shared
   docroot; dnsdance sits at its own domain root so the relative path cannot
   work. Do not reformat it, and `tests/scan.py` exempts it from the dash rule.

## 7. Rejected, do not reintroduce

- **A cache that lives on the server.** Still rejected, and note the wording:
  what was rejected was a cache making the tool quietly faster. There is now a
  resolver cache, because caching is the lesson, and it lives in the walk state
  the browser posts back rather than in the process. The records in it came off
  the wire and their TTLs are real, so answering from it is caching and not
  simulation, and the server goes on holding nothing between requests.
- **Simulated worlds, faults, scoring, verdicts, share codes.** That is DigSite.
- **Zone file or `named.conf` parsing.** Different tool.
- **Wire level packet layout.** That is Bytewise.
- **Shelling out to `dig`.** See the hard constraints.
- **A second implementation of the walk in JavaScript.** See invariant 2.
