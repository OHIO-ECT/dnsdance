# TODO

## Remaining

Sorted by tier, S to L, then by ID.

| ID | Tier | Item | Notes |
|---|---|---|---|
| D3 | S | Ducky brand mark | Currently DigSite's ducky as a placeholder. Needs a real `ducky-small-canvas-clear-dnsdance.png` |
| D7 | S | Copy button on each step's command | The command is printed but has to be selected by hand |
| D11 | S | Favicon | None yet |
| D1 | M | Server picker within a referral | The set is shown as "named 13, asked 1"; let the instructor pick which one to ask and watch it still work |
| D4 | M | Export the diagram as PNG | The SVG is already export safe by design, so this is a serialise and download |
| D8 | M | Reverse lookup walk | `dig -x`, walking `in-addr.arpa`, which is the same mechanism with a surprising shape |
| D12 | M | Per step timing chart | The numbers are collected already, so this is presentation only |
| D2 | L | Compare two resolvers side by side | Ask 8.8.8.8 and 132.235.9.75 the same question and draw both. The validation demo currently needs two runs |
| D5 | L | Full DNSSEC validation | Currently the chain of trust evidence is collected and labelled but signatures are not verified against the root trust anchor |
| D9 | L | Query along a path over time | Re-run a walk on a timer to show TTLs expiring and hops reappearing |

## Done

| ID | Item |
|---|---|
| D0 | Live iterative walk, one real query per step, root to authoritative |
| D6 | Glue detour as a first class part of the state machine, drawn and narrated |
| D10 | CNAME across a zone boundary restarts the walk and opens a new chain |
| D13 | Both stepping models, live and prefetched, switchable in the menu |
| D14 | Progressive reveal with lazily allocated rows that never renumber |
| D15 | Recursive and direct modes for contrast |
| D16 | DNSSEC evidence collected and shown: DS, RRSIG, NSEC3 |
| D17 | Learned pane with real TTLs counting down and a skip count |
| D18 | Terminal with a dig subset, parsed rather than shelled |
| D19 | Rate limiting, target validation, name validation |
| D20 | Presets, URL query restore, keyboard and presenter remote stepping |
| D21 | Four docs pages, systemd unit, nginx vhost |
| D22 | Unit, live, scan and screenshot test suites |

## Notes

- The live tests assert facts about the real hierarchy. If one starts failing,
  check whether the zone actually changed before assuming the code broke.
- `www.ohio.edu` is the single best demo name available: it carries a missing
  glue detour and a cross zone CNAME in one nine query walk.
