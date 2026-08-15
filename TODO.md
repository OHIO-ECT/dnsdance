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

## Remaining

Sorted by tier, S to L, then by ID.

| ID | Tier | Item | Notes | Depends on |
|---|---|---|---|---|
| D14 | S | Ducky brand mark | Currently DigSite's ducky as a placeholder. Needs a real `ducky-small-canvas-clear-dnsdance.png` | none |
| D15 | S | Copy button on each step's command | The command is printed but has to be selected by hand | none |
| D16 | S | Favicon | None yet | D14, if the favicon is cut from the ducky |
| D17 | S | **Bug: a query and its reply are drawn as one curve** | `render.js drawEdge` takes the perpendicular from `pa` to `pb`. The reply swaps those endpoints, so the perpendicular flips sign at the same time `bow` does, the two cancel, and both edges resolve to an identical control point. They are one curve drawn twice in opposite directions. Fix by taking the perpendicular in a canonical frame (sort the two node keys) so both halves share it, then set the sign from the edge kind: **queries bow under, replies bow over**. Keep the existing per visit fan for magnitude, since the root gets asked three times in one walk. Revisit the `t` badge offsets afterwards; 0.64 and 0.30 were chosen to hide this and 0.72 and 0.28 may read better once the curves genuinely separate | none. D19 and D26 depend on it, and D18 shares the function |
| D18 | S | Hover tooltip on an arrow and its number badge | Say what that arrow is for: the question asked, what came back, the time and the byte count. The hop already carries `qname`, `qtype`, `kind`, `elapsed_ms`, `bytes`, `command` and `narration`, so this is presentation only. An SVG `<title>` matches the node tooltip already in `drawNode` and costs nothing; a positioned HTML tooltip reads better on a projector. Attach to the path and the badge group both, since the badge is the smaller and more obvious target | none, but shares `drawEdge` with D17 and D26 |
| D19 | S | Queries blue, replies green, failures keep their colour | **Decided.** The rule is: every query is blue, every ordinary reply is green, and anything that went wrong stays red or amber. So a referral and an answer both come back green, and the reply colour no longer distinguishes them, but REFUSED, SERVFAIL, timeout, NXDOMAIN and NODATA keep the colour that says something is wrong. Today the query is grey and dashed and the reply is coloured by kind, with referral blue and answer green. Two things to hold on to. Keep the dashed question and the solid reply: blue against green is the worst pair there is for the commonest colour blindness, so the line style has to carry the meaning on its own. And set the tokens in all three palette blocks in `styles.css`, the light `:root`, `html[data-theme="dark"]` and the `prefers-color-scheme` copy, never only in the media query. Since referral and answer stop differing by colour, the edge label under the arrow becomes the thing that separates them, so check it still reads at projector distance | **D17.** Two colours only read as two arrows once they are two curves |
| D20 | M | Server picker within a referral | The set is shown as "named 13, asked 1"; let the instructor pick which one to ask and watch it still work | none |
| D21 | M | Export the diagram as PNG | The SVG is already export safe by design, so this is a serialise and download | **D25.** Export has to decide between the fitted camera and the view the user zoomed to |
| D22 | M | Reverse lookup walk | `dig -x`, walking `in-addr.arpa`, which is the same mechanism with a surprising shape | none |
| D23 | M | Per step timing chart | The numbers are collected already, so this is presentation only | none |
| D24 | M | One arrow per press of Next | Today `model.js` gives both edges of a hop the same `step: i + 1`, so one press reveals the question and the answer together and the counter counts round trips rather than arrows. Split them: the question gets its own step, the reply the next one. Touches `model.js` (distinct step indices), `steps.js` (cursor semantics, `maxCursor`, and the cursor to hop mapping in `currentHop`), `ui.js` (counter text, and a narration line for the outbound half that currently has none) and `render.js` (node reveal index). In live mode the packet still goes out on the question half, so pressing Next there sends and pressing Next again reveals what landed; the round trip must not fire twice | none, but it renumbers the edge `step` indices that D26 places badges from |
| D25 | M | Zoom and pan the diagram | Wheel to zoom, drag to pan, plus a Fit control. The complication is that `render.js` recomputes the `viewBox` to the drawn bounding box on every redraw, so a user transform has to live in its own layer and survive the redraw, and Fit has to hand control back to the auto camera. Worth having a deep walk stay readable on a projector without the browser zoom taking the toolbar with it | none |
| D26 | M | Arrows going the same way must not overlap, and neither may their numbers | Separate from D17, which is a query sitting on its own reply. This is several arrows in the *same* direction between the same two boxes: the root is asked three times in one `www.ohio.edu` walk, once for the name, once for a nameserver address that arrived without glue, and once for the alias. `render.js` already fans them by magnitude, so the curves differ, but every badge sits at the same fraction `t` along its curve, so the numbers land in one narrow band and collide. Verified in `tests/shots/step-04.png`, where 2 and 3 and 6 and 7 all pile up beside the root box. Needs a real badge placement pass: widen the fan so the curves read as distinct at projector distance, walk `t` along with the visit index so badges step apart rather than stacking at one radius, and then check for residual collisions and nudge. This one is judged by eye, so iterate with `tests/shot.py --every` and read the PNGs rather than trusting the arrow count | **D17.** Same function, and D17 fixes the frame this fans within |
| D27 | L | Compare two resolvers side by side | Ask 8.8.8.8 and 132.235.9.75 the same question and draw both. The validation demo currently needs two runs | **D25.** Two diagrams at once need a camera that can cope |
| D28 | L | Full DNSSEC validation | Currently the chain of trust evidence is collected and labelled but signatures are not verified against the root trust anchor | none |
| D29 | L | Query along a path over time | Re-run a walk on a timer to show TTLs expiring and hops reappearing | none |

## Notes

- **The Depends on column records genuine sequence, not difficulty.** Nothing in
  it means one item is harder than another, and the table is not a build order.
  Where two rows touch the same code the entry says so rather than implying a
  ranking.
- **Four rows lean on the arrow drawing in `render.js drawEdge`**: D17 fixes
  the frame, D26 fans within it, D18 hangs a tooltip off it, and D19 colours it.
  Taken one at a time that function gets rewritten four times and each pass has
  to re-derive what the last one decided.
- The live tests assert facts about the real hierarchy. If one starts failing,
  check whether the zone actually changed before assuming the code broke.
- `www.ohio.edu` is the single best demo name available: it carries a missing
  glue detour and a cross zone CNAME in one nine query walk.
