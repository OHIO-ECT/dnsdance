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

## Remaining

Sorted by tier, S to L, then by ID.

| ID | Tier | Item | Notes | Depends on |
|---|---|---|---|---|
| D15 | S | Copy button on each step's command | The command is printed but has to be selected by hand | none |
| D28 | L | Full DNSSEC validation | Currently the chain of trust evidence is collected and labelled but signatures are not verified against the root trust anchor | none |
| D29 | L | Query along a path over time | Re-run a walk on a timer to show TTLs expiring and hops reappearing | none |
| D32 | L | A second client sharing the resolver, to show caching | The payoff the learned pane currently only argues for. Client one walks the whole tree because its query is new; client two asks the same resolver the same name and is answered from what that resolver already holds, with no packet leaving at all, and the answer labelled with the seconds of TTL it has left. **This collides with "a server side cache" on the rejected list, and the resolution is that the cache must not live on the server.** Records already come back real, with real TTLs, so put them in the walk state blob the browser posts back on every step and have `walk.py` consult that blob before sending. Nothing is simulated (the records were on the wire and the TTL arithmetic is real), invariant 1 holds because the server still keeps nothing, and invariant 2 holds because deciding "this one is cached" stays in `walk.py`. Amend the rejected list when it lands: what was rejected was a cache that made the tool quietly faster, not a cache that is the lesson. **For the expiry half, lean on the real TTL spread rather than a clock you control**: on `www.ohio.edu` the referrals live 172800s and the final Fastly answer lives 60s, so a minute after client two, client three has to re-ask only the last hop and the delegations are still warm. That is the whole caching lesson, measured, without simulating time. Needs a second client box in the left column, a `cached` arrow kind that draws without a server on the far end, per client runs in `steps.js`, and a control to add the client | none |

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
