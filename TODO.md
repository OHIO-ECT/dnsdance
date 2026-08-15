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

## Remaining

Sorted by tier, S to L, then by ID.

| ID | Tier | Item | Notes | Depends on |
|---|---|---|---|---|
| D14 | S | Ducky brand mark | Currently DigSite's ducky as a placeholder. Needs a real `ducky-small-canvas-clear-dnsdance.png` | none |
| D15 | S | Copy button on each step's command | The command is printed but has to be selected by hand | none |
| D16 | S | Favicon | None yet | D14, if the favicon is cut from the ducky |
| D20 | M | Server picker within a referral | The set is shown as "named 13, asked 1"; let the instructor pick which one to ask and watch it still work | none |
| D21 | M | Export the diagram as PNG | The SVG is already export safe by design, so this is a serialise and download | **D25.** Export has to decide between the fitted camera and the view the user zoomed to |
| D22 | M | Reverse lookup walk | `dig -x`, walking `in-addr.arpa`, which is the same mechanism with a surprising shape | none |
| D23 | M | Per step timing chart | The numbers are collected already, so this is presentation only | none |
| D24 | M | One arrow per press of Next | Today `model.js` gives both edges of a hop the same `step: i + 1`, so one press reveals the question and the answer together and the counter counts round trips rather than arrows. Split them: the question gets its own step, the reply the next one. Touches `model.js` (distinct step indices), `steps.js` (cursor semantics, `maxCursor`, and the cursor to hop mapping in `currentHop`), `ui.js` (counter text, and a narration line for the outbound half that currently has none) and `render.js` (node reveal index). In live mode the packet still goes out on the question half, so pressing Next there sends and pressing Next again reveals what landed; the round trip must not fire twice | none, but it renumbers the edge `step` indices the badge placement pass reads |
| D25 | M | Zoom and pan the diagram | Wheel to zoom, drag to pan, plus a Fit control. The complication is that `render.js` recomputes the `viewBox` to the drawn bounding box on every redraw, so a user transform has to live in its own layer and survive the redraw, and Fit has to hand control back to the auto camera. Worth having a deep walk stay readable on a projector without the browser zoom taking the toolbar with it | none |
| D27 | L | Compare two resolvers side by side | Ask 8.8.8.8 and 132.235.9.75 the same question and draw both. The validation demo currently needs two runs | **D25.** Two diagrams at once need a camera that can cope |
| D28 | L | Full DNSSEC validation | Currently the chain of trust evidence is collected and labelled but signatures are not verified against the root trust anchor | none |
| D29 | L | Query along a path over time | Re-run a walk on a timer to show TTLs expiring and hops reappearing | none |

## Notes

- **The Depends on column records genuine sequence, not difficulty.** Nothing in
  it means one item is harder than another, and the table is not a build order.
  Where two rows touch the same code the entry says so rather than implying a
  ranking.
- **The `render.js drawEdge` bundle is done** (D17, D26, D19, D18). Badge
  placement is now a two pass affair: geometry for every visible edge first,
  then each badge slides along its own curve to the first free slot. Edges are
  placed in arrow order, so early arrows keep their preferred spot and later
  ones move. If a future change crowds the diagram further, widen `QUERY_TS`
  and `REPLY_TS` rather than shrinking `BADGE_SEP`.
- **Colour no longer separates a referral from an answer.** Both are green by
  design. The edge label under the arrow is the only thing that tells them
  apart, so do not drop it.
- The live tests assert facts about the real hierarchy. If one starts failing,
  check whether the zone actually changed before assuming the code broke.
- `www.ohio.edu` is the single best demo name available: it carries a missing
  glue detour and a cross zone CNAME in one nine query walk.
