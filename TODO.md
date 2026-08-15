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
| D18 | Tooltip on every arrow and every number, carrying the question, what came back, the timing and the reproducing command. An invisible fat copy of each curve makes the 2px stroke catchable |
| D19 | Queries blue and dashed, ordinary replies green and solid, failures still amber or red. Tokens set in all three palette blocks |
| D26 | Badge placement pass. Each number slides along its own curve until it clears every number and label already placed, so repeat visits and converging pairs stop stacking |
| D24 | One arrow per press of Next. The cursor counts arrows rather than round trips, so the counter number is the number drawn on the arrow. In live mode the packet goes out on the question half and the next press lands it |
| D25 | Zoom and pan, by wheel, drag, buttons or the +, -, 0 keys, with Fit and double click to refit. The fit basis freezes while zoomed so stepping on cannot slide the diagram. Minimising the terminal now gives its reserved space back to the walk |
| D21 | Export the diagram as a PNG, at twice screen resolution and in the theme on screen. The Save button asks which: the whole walk fitted, or exactly the view as zoomed |

## Remaining

Sorted by tier, S to L, then by ID.

| ID | Tier | Item | Notes | Depends on |
|---|---|---|---|---|
| D14 | S | Ducky brand mark | Currently DigSite's ducky as a placeholder. Needs a real `ducky-small-canvas-clear-dnsdance.png` | none |
| D15 | S | Copy button on each step's command | The command is printed but has to be selected by hand | none |
| D16 | S | Favicon | None yet | D14, if the favicon is cut from the ducky |
| D20 | M | Server picker within a referral | The set is shown as "named 13, asked 1"; let the instructor pick which one to ask and watch it still work | none |
| D22 | M | Reverse lookup walk | `dig -x`, walking `in-addr.arpa`, which is the same mechanism with a surprising shape | none |
| D23 | M | Per step timing chart | The numbers are collected already, so this is presentation only | none |
| D30 | M | Arrows cross each other and the flow is hard to follow | Distinct from D17 (a query drawn on its own reply) and D26 (numbers stacking), both fixed. This is structural: every hierarchy arrow has one end on the resolver box, so a nine query walk radiates eighteen curves from a single point and they cross each other on the way out. Readable at arrow 4, dense by arrow 20, and zoom does not help because the crossing is in the layout rather than the scale. The most promising fix is the cheapest: `anchor()` in `render.js` puts every arrow on the box edge at whatever point the direction to the far box implies, so arrows to servers at similar angles leave from nearly the same spot. Give each arrow its own departure slot spread along the resolver's edge and the bundle opens up at the crowded end without moving anything else. Worth trying alongside that: fade completed hops much harder than the current 0.4, or a control that shows only the current exchange. Judge by eye with `tests/shot.py --every` and read the PNGs | none |
| D27 | L | Compare two resolvers side by side | Ask 8.8.8.8 and 132.235.9.75 the same question and draw both. The validation demo currently needs two runs | none. D25 is done and the camera can already cope |
| D28 | L | Full DNSSEC validation | Currently the chain of trust evidence is collected and labelled but signatures are not verified against the root trust anchor | none |
| D29 | L | Query along a path over time | Re-run a walk on a timer to show TTLs expiring and hops reappearing | none |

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
- **Colour no longer separates a referral from an answer.** Both are green by
  design. The edge label under the arrow is the only thing that tells them
  apart, so do not drop it.
- The live tests assert facts about the real hierarchy. If one starts failing,
  check whether the zone actually changed before assuming the code broke.
- `www.ohio.edu` is the single best demo name available: it carries a missing
  glue detour and a cross zone CNAME in one nine query walk.
