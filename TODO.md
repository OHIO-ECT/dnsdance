# TODO

IDs are a single sequence. D1 to D13 is what has shipped, in the order it was
built. D14 onwards is outstanding work, assigned in tier order so that the
Remaining table's required sort, tier S to L then ID, is also its natural
reading order.

## Done

| ID | Item |
|---|---|
| D1 | Live iterative walk, one real query per step, root to authoritative |
| D2 | Glue detour as a first class part of the state machine, drawn and narrated |
| D3 | CNAME across a zone boundary restarts the walk and opens a new chain |
| D4 | Both stepping models, live and prefetched, switchable in the menu |
| D5 | Progressive reveal with lazily allocated rows that never renumber |
| D6 | Recursive and direct modes for contrast |
| D7 | DNSSEC evidence collected and shown: DS, RRSIG, NSEC3 |
| D8 | Learned pane with real TTLs counting down and a skip count |
| D9 | Terminal with a dig subset, parsed rather than shelled |
| D10 | Rate limiting, target validation, name validation |
| D11 | Presets, URL query restore, keyboard and presenter remote stepping |
| D12 | Four docs pages, systemd unit, nginx vhost |
| D13 | Unit, live, scan and screenshot test suites |
| D17 | Bug fixed: a query and its reply no longer resolve to the same curve. The perpendicular is pinned to a fixed screen direction, so questions bow under and answers bow over whichever way the arrow runs |
| D18 | Tooltip on every arrow, number and box, carrying the question, what came back, the timing and the reproducing command. An invisible fat copy of each curve makes the 2px stroke catchable, and the tooltip is drawn by the page rather than the browser so it appears at once and is readable from the back of a room |
| D19 | Queries blue and dashed, ordinary replies green and solid, failures still amber or red. Tokens set in all three palette blocks |
| D26 | Badge placement pass. Each number slides along its own curve until it clears every number and label already placed, so repeat visits and converging pairs stop stacking |
| D24 | One arrow per press of Next. The cursor counts arrows rather than round trips, so the counter number is the number drawn on the arrow. In live mode the packet goes out on the question half and the next press lands it |
| D25 | Zoom and pan, by wheel, drag, buttons or the +, -, 0 keys, with Fit and double click to refit. The fit basis freezes while zoomed so stepping on cannot slide the diagram. Minimising the terminal now gives its reserved space back to the walk |
| D21 | Export the diagram as a PNG, at twice screen resolution and in the theme on screen. The Save button asks which: the whole walk fitted, or exactly the view as zoomed |
| D30 | Arrows no longer rope together. Every box deals each arrow touching it its own slot around its perimeter, the bow is shallow so the fan does the separating, arrowheads take the colour of their line, and completed hops fade well back so the exchange being narrated is the one the eye lands on |
| D20 | Server picker within a referral. The bar offers every nameserver the zone published and the walk asks the one chosen. The choice is advisory: `walk.py` ignores a server that was not offered or has already been tried, so no hop selection moves into the browser |
| D22 | Reverse lookups. An address typed where a name belongs walks `in-addr.arpa` or `ip6.arpa` as a PTR, from the toolbar or as `dig -x`, and there is a preset for it |
| D23 | Time per query, as a bar per hop in the learned pane, coloured for answers and detours, with the total |
| D27 | Compare the resolvers. One click asks all four the same question and tables the rcode, the AD bit, the time and the answer |
| D14 | Brand mark, `ducky-small-clear-network-dnsdance.png`. Note the name breaks the `ducky-small-canvas-clear-<tool>` pattern, matching `izzy` at `media/tile_icons/ducky-small-clear-network-emulation.png` instead |
| D16 | Favicons cut from the brand mark by `tools/icons.py`: a 16, a 32, a 180 for iOS and a multi size `favicon.ico`, linked from the app and all four docs pages |
| D31 | Getting Started shown once on a first visit, remembered in `dnsdance.intro`, and skipped when the URL already carries a query so a prepared link is never covered by a modal |
| D32 | A second client sharing the resolver. The cache lives in the walk state the browser posts back, so the server still holds nothing, and the records and TTLs in it are the real ones. Client one walks the tree, client two is answered from memory with no packet at all, and once the short lived answer expires client three re-walks only the bottom because the delegations are still warm |
| D15 | The command for the step on screen, on its own line under the narration, with a copy button. A cache hit shows none, because no command reproduces it |
| D28 | Full DNSSEC validation. The root key is checked against the IANA anchor typed into `dnssec.py`, every zone's key against its parent's DS, and the answer against the key of the zone holding it. Verdicts are secure, insecure or bogus, and insecure is not a failure |
| D29 | Watch mode. The same question re-asked every 20 seconds against the same warm resolver, each run's cost logged, so a TTL expiring shows up as the query count climbing back |
| D33 | Bug fixed: DNSSEC, address family, step mode and the resolver choice took effect only on the next Run, so changing one after a walk looked like it did nothing. They are part of the question, so changing one now re-runs it |
| D34 | Menu sub drawers fly out to the left instead of expanding downwards, aligned with the row that opened them, with the chevron pointing the way they go |
| D35 | The terminal is off the canvas. It starts closed, is opened from a Terminal row in the menu that shows whether it is up, and closes from its own button. While it is shut the diagram gets the whole pane back |
| D36 | The Lecture section became an Advanced submenu holding all of it, and the export row reads Save as PNG. Toggling a row inside a flyout updates just that pill rather than rebuilding the drawer, which used to shut the flyout under the pointer |
| D37 | Getting Started rewritten as three numbered steps that lead with pressing Next, because the tool does nothing on its own and a first time visitor had no way to know that. Every control is named and drawn the way it looks on screen. The student guide opens the same way |
| D38 | The Name box opens on `google.com`, a clean three query walk, rather than `www.ohio.edu`, which is eight queries with a glue detour and a cross zone alias. The rich walk stays the first entry in Examples |
| D39 | Name, Type, Mode and Run moved out of the toolbar into their own row above the step controls, so the question is read before the controls that walk through it. The accent rule moved down with them and the header keeps only the brand, the badges and the menu |
| D40 | Direct dropped from the Mode pulldown, and the two that remain say who is doing the work: Iterative reads DNS Server, Recursive reads DNS Client. The values posted to the server are unchanged, direct is still reachable from the terminal as `dig @server name`, and a stale `?m=direct` link falls back to DNS Server rather than posting an empty mode |
| D41 | Bug fixed: the shared step button hover recoloured the label to the accent green, which on Next is its own background, so Next went blank whenever the pointer rested on it. That is where a presenter's pointer lives |
| D42 | Run removed. Next both starts the walk and advances it, so there is one button to press and the tool says so everywhere: the idle note, the empty diagram, the client box and Getting Started all read Next. Next stays live while nothing is running, disables at the end of a walk, and wakes up again the moment the question changes. Editing the Name and pressing Next starts the new walk rather than stepping the old one, and Type and Mode re-run on change because there is no longer a Run to apply them |
| D43 | Docs brought back in line with the tool. Two outright errors fixed: the maintainer guide claimed there is no cache when there is one riding in the walk state, and claimed the design runs correctly on any number of workers two paragraphs above the rule saying it does not. The query count was wrong everywhere: `www.ohio.edu` is eight real queries and eighteen arrows, not nine queries, and CLAUDE.md said both. `+ Client` and `Watch` were undocumented and now have a beat each in the faculty and student guides, written from a measured run. The six invariants the maintainer guide was missing are in it, and CLAUDE.md gained the one about Next |
| D44 | Light is the default theme (user 2026-10-09: every app defaults to Light). `theme.js` gained `DEFAULT_THEME`, index.html ships `data-theme="light"` so the first paint is never dark, and the Dark Mode pill starts at `Light`. Loading the page no longer writes the theme back; only a click on Dark Mode saves it, with a chosen Auto stored as `system`. Every earlier load wrote `auto`, so a stored `auto` records no choice and now reads as Light; a stored Dark still wins. |
| D45 | Campus resolver moved from 132.235.9.75 to 132.235.132.73, OIT's new campus DNS server (user 2026-12-14, with ITS 2300's change to the new servers): the Campus button in `main.py`, the What the resolver does for you preset, the default in `ui.js` and the faculty guide's validation demo. Checked from apps-01 before the swap: it answers recursively and does not validate DNSSEC (dnssec-failed.org comes back NOERROR, Google SERVFAIL), so the Google against campus lesson is unchanged |

## Remaining

Nothing outstanding. Every item raised so far has shipped.

New work goes in a table here, sorted by tier S to L then by ID:

| ID | Tier | Item | Notes | Depends on |
|---|---|---|---|---|

## Notes

- **The Depends on column records genuine sequence, not difficulty.** Nothing in
  it means one item is harder than another, and the table is not a build order.
  Where two rows touch the same code the entry says so rather than implying a
  ranking.
- **The camera freezes while zoomed.** Touching zoom or pan stops `render.js`
  recomputing the fit, because otherwise the bounding box grows as each new
  server appears and the diagram slides out from under someone who zoomed in to
  look at one exchange. New content can therefore fall outside the frame, which
  is what Fit is for.
- **Arrow numbering lives in `model.js`** (`askStep`, `replyStep`, `maxArrow`,
  `cursorInfo`, `revealedHops`). Four files ask about it and the two modes number
  differently: iterative opens with arrow 1 for you asking dnsdance, which costs
  no packet, while in recursive mode that first arrow IS the DNS query. Change
  it in one place.
- **The `render.js drawEdge` bundle is done** (D17, D26, D19, D18). Badge
  placement is now a two pass affair: geometry for every visible edge first,
  then each badge slides along its own curve to the first free slot. Edges are
  placed in arrow order, so early arrows keep their preferred spot and later
  ones move. If a future change crowds the diagram further, widen `QUERY_TS`
  and `REPLY_TS` rather than shrinking `BADGE_SEP`.
- **The PNG export inlines computed styles rather than the stylesheet.** A
  serialised SVG carries none of its CSS, so `render.js` copies the painted
  properties off the live elements onto the clone. Copying computed values, not
  rules, is what makes the export come out in whatever theme and visibility
  setting is on screen without a second palette to maintain. Add any new painted
  property to `PAINT` or it will be missing from the export only.
- **Tooltips are ours, not the browser's.** A native SVG `<title>` waits about a
  second and draws at OS size, which is no use on a projector. The text rides on
  a `data-tip` attribute and one delegated handler on `#dd-tree` finds it with
  `closest()`. Two things this depends on: `.dd-edge` and `.dd-edge-label` must
  stay `pointer-events: none` so the fat `.dd-edge-hit` copy is always the hover
  target, and `.dd-pane` must stay `position: relative` so the tooltip is placed
  against the pane and not clipped by the diagram's `overflow: hidden`.
- **Anchors are dealt out, not computed per arrow.** `assignAnchors` in
  `render.js` gives every arrow touching a box its own slot, so eighteen arrows
  do not land within a few pixels of each other on the resolver and read as one
  rope.
- **Slots are dealt per face, and never past a corner.** An arrow pushed onto a
  side it does not approach ends up with its head grazing along that edge
  instead of pointing into it, which looks broken and was. Each arrow keeps the
  face `anchor()` chose and is spread only within it. The load spreads by itself
  because the root sits above the resolver and is reached off the top edge,
  servers below are reached off the bottom, and the rest off the right.
  `tests/shot.py` cannot see this; check it by asserting that every head's
  approach direction agrees with the inward normal of the face it lands on.
- **The bow is taken from the line between the boxes, never from the slotted
  chord.** The slots tilt a question and its answer in opposite directions, so a
  perpendicular derived from the tilted chord inherits that tilt and flips its
  own left-right sense between the two halves. The pair then bows toward each
  other and lands back on top of itself, which is the exact bug the under and
  over rule exists to prevent. `bowDir` and `edgeGeom` must keep using the box
  to box direction, and they must agree, or the slot ordering and the drawing
  disagree about which way a curve leans.
- **Do not deepen the bow to separate a pair.** It is the obvious dial and it
  is the wrong one. Going from 15 to 34 widened the gap within a pair from 21px
  to 36px, and doubled the number of arrows crossing each other, from 13 pairs
  to 25 on the `www.ohio.edu` walk, because a curve bowed that far leaves its
  own chord far enough to cut across the pairs above and below it. Count
  crossings, not pair separation: measuring the pair and not the picture is how
  a regression gets shipped looking like an improvement.
- **Slot room is the real dial, and box height governs it.** Arrows arrive on
  the vertical faces, so `NODE_H` is what limits how far apart their anchors can
  sit; widening the box does nothing. Raising it from 58 to 76, with `ROW_Y`
  from 108 to 126 to match, improved pair separation and closest approach with
  no extra crossings at all.
- **There is one arrowhead marker per edge colour.** A marker cannot inherit the
  colour of the path referencing it, so `HEADS` maps each edge class to its own
  marker. A new edge colour needs a new marker or its head comes out green.
- **`dnsdance.intro` is the fourth persisted key**, and the only one that is not
  an accessibility preference. It is cleared alongside the others, so Clear Local
  Data and the Firefox reset both leave a shared machine ready to greet the next
  person. The greeting is skipped when the URL carries a query, because that
  means someone followed a link to a particular walk.
- **The favicons are generated, not hand cut.** `tools/icons.py` trims the
  transparent border off the brand mark, pads it back to a square and resizes.
  Trimming first matters: the source is 1376x1143 with a lot of empty space, and
  at 16 pixels across every one of them has to be duck. Run it when the ducky
  changes. Pillow is needed only for that, so it is deliberately not in
  `requirements.txt` and the output is committed.
- **A toggle inside a flyout must not rebuild the drawer.** `rebuild()`
  regenerates the whole menu, which closes whichever flyout the row was clicked
  in and reads as the menu shutting itself. Rows living in a flyout update their
  own pill with `setPill` instead. Rows at the top level may still rebuild.
- **`ui.init` runs before `term.init`.** Opening or closing the terminal changes
  how much room the diagram has, so it asks the renderer to refit, and the
  renderer is not wired up until `ui.init` has found its elements. The terminal
  also starts closed in the markup, not just in script, so it cannot flash into
  view before boot runs.
- **A sub drawer carries both `dropdown-drawer` and `dd-subdrawer`**, so
  anything the parent class positions has to be reset explicitly. `top` is the
  one that bites: left unset, `top: calc(100% + 6px)` from the parent drops
  every flyout to the same place below the whole menu rather than beside the row
  that opened it, which looks like the alignment is simply broken.
- **A setting that is part of the question re-runs the question.** DNSSEC, the
  address family, step mode and the resolver choice all go through `requery` in
  `ui.js`, because the walk state is built once at `start` and cannot be
  retrofitted with a DO bit afterwards. Changing one used to leave the diagram
  showing the old walk with the new badge lit, which reads as broken. Nothing
  fires before the first Run, when there is no walk to redo.
- **Validation does not care who handed you the records.** `dnssec.py` fetches
  DS and DNSKEY sets through one resolver rather than walking the tree a second
  time, because a signature checks out or it does not regardless of the
  messenger. It asks with checking disabled on purpose: a validating resolver
  would otherwise refuse to hand over the very broken data the bogus case
  exists to show.
- **The root anchor is the one thing believed rather than looked up.** It is
  typed into `ANCHORS` in `dnssec.py`, both the 2017 and 2024 KSKs, and that is
  worth saying out loud in a lecture rather than hiding. If root KSK rollover
  ever completes, this is the line that needs editing.
- **`cryptography` is a real runtime dependency now**, not an optional extra.
  dnspython raises rather than verifying without it, and the failure looks like
  an unreachable root, so a missing install reads as a network problem.
- **The layout means three things in three directions**: the resolver's memory
  above it, the network to its right, people below it. Clients spread leftwards
  from seat one, so the first client never moves when a second arrives. Stacking
  a second client underneath the first was tried and is wrong: the answer going
  to the lower one is then drawn straight through the upper one's box.
- **The cache is carried, not kept.** It rides in the walk state the browser
  posts back, which is what let a resolver cache exist without breaking the rule
  against a server side one, and without the server holding session state.
  `_sane_cache` in `main.py` rebuilds it entry by entry rather than trusting it,
  since a delegation entry is a list of addresses the tool would then go and
  query.
- **The TTL spread does the teaching, so do not flatten it.** On
  `www.ohio.edu` the delegations live 172800s and the Fastly answer 60s. That
  gap is why a second client pays nothing, a third client a minute later pays
  for only the bottom of the tree, and neither needed a clock we control.
- **`prefer` is advisory, and that is the point.** The browser may name which of
  the servers a referral published it wants asked; it may not invent one.
  `walk._pick` ignores anything that was not on offer or has already been tried,
  so choosing a server stays user input and does not become a second
  implementation of hop selection in JavaScript.
- **Comparing resolvers is a table, not two diagrams.** The ticket said draw
  both, but a recursive walk is two arrows, so two of them side by side would
  say far less than the rcode, the AD bit and the answer in one row each. The
  demo it exists for reads straight off it: on `dnssec-failed.org` the campus
  resolver returns the answer and the three validating resolvers all return
  SERVFAIL.
- **Colour no longer separates a referral from an answer.** Both are green by
  design. The edge label under the arrow is the only thing that tells them
  apart, so do not drop it.
- The live tests assert facts about the real hierarchy. If one starts failing,
  check whether the zone actually changed before assuming the code broke.
- `www.ohio.edu` is the single best demo name available: it carries a missing
  glue detour and a cross zone CNAME in one nine query walk.
