# dnsdance

**The DNS dance, live, one hop at a time.** A lecture tool for ITS 2300 that
walks a real name down the real DNS hierarchy and draws each referral as it
arrives.

Live at <https://dnsdance.its.ohio.edu>

## What it does

Press Next and a DNS query leaves this server, with the recursion desired bit
clear, aimed at a root server. The referral that comes back is drawn on screen
with the records it carried, the bytes it took and the milliseconds it cost.
Press Next again and the walk moves to the TLD. And so on down to the
authoritative server that finally answers.

Next is the only control that matters. The first press starts the walk, every
press after it takes one hop, and nothing happens on its own.

Nothing is simulated. There is no generated world, no injected fault, no script.
The names are real, the servers are the ones actually running those zones today,
and every step prints the exact `dig` command that reproduces it so a student
can retype it in their own terminal.

## Why it is not a browser tool

A browser has no UDP socket. Web based DNS visualisers therefore cannot send a
DNS query at all: they ask a DNS over HTTPS resolver for the nameserver set at
each level and reconstruct a chain that looks plausible. They never observe a
referral, because a referral is not a thing a recursive resolver hands back.

dnsdance runs server side with unrestricted access to port 53, so it sends the
queries a resolver sends and shows the referrals as they arrive. The referral
*is* the mechanism, so this is the whole difference.

## The modes

The pulldown names them for who is doing the work, because that is the whole
distinction and it is one bit on the wire.

| Mode | Sends | Shows |
|---|---|---|
| **DNS Server** | The walk: root, TLD, zone, `rd` clear | The full dance |
| **DNS Client** | One question to one resolver, `rd` set | Two arrows, everything else hidden |
| **Direct**, terminal only | One question to one named server, `dig @server name` | One exchange, raw |

Running a name as DNS Server and then the same name as DNS Client is the lesson
in two clicks: eight real queries become one, eighteen arrows become two, and
the difference is exactly what the resolver did on your behalf.

## Three things the real internet gives us for free

- **`www.ohio.edu` has no glue.** `edu` names `ns4.oar.net` for `ohio.edu` and
  supplies no address, because `oar.net` is out of bailiwick. The resolver has to
  suspend the walk, resolve a nameserver's name from the root, then resume. The
  tool draws that detour as its own numbered hops.
- **`www.ohio.edu` is a CNAME across a zone boundary**, into `fastly.net`, so the
  authoritative server for `ohio.edu` cannot finish the job and the walk restarts
  at the root.
- **`cloudflare.com` is signed end to end and `ohio.edu` is provably unsigned**,
  by NSEC3 at `edu`. A ready made pair for the DNSSEC segment.

## Running it locally

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 5004 --workers 1
```

Then open <http://127.0.0.1:5004/>.

**Run one worker.** The host wide rate limit is a module level token bucket, so
a second worker would silently double the ceiling. The query path is async, so
one worker does not block on slow DNS.

## Tests

```bash
.venv/bin/python -m pytest tests/test_unit.py -q   # offline, keep these green
.venv/bin/python -m pytest tests/test_live.py -q   # real servers, real zones
.venv/bin/python tests/scan.py                     # house rules on shipped files
.venv/bin/python tests/shot.py www.ohio.edu --steps 11 --every
```

`tests/shot.py` drives the real page in headless Chromium and writes a
screenshot per step to `tests/shots/`. Playwright is a Python package, so no
Node is needed anywhere in this project. **Read the PNGs**; a zero exit code is
not evidence that the diagram drew.

The live tests assert facts about the actual hierarchy and will fail if a zone
changes. That is intended. Check whether the delegation really moved before
assuming the code broke.

## Deployment

Port 5004 on loopback, nginx in front, certbot for TLS. See
`docs/maintainer.html` for the commands, and `deploy/` for the unit file and the
vhost.

## Limits

The tool is a public URL that sends DNS on request, so it caps itself at 20
queries per second in total and 5 per second per visitor, and refuses to query
private or reserved address space. `127.0.0.53` is allowed on purpose because
the local stub is a useful demo.

A fresh walk starts cold from the root hints, which is why the times on screen
are the cold path, and the pane on the right shows what a warm resolver would
have skipped.

The resolver's cache is real, but it travels inside the walk state the browser
posts back rather than living in the process, so the server still holds nothing
between requests and `+ Client` can show a second person answered from it with
the TTLs that came off the wire. `main.py` rebuilds that cache entry by entry
rather than trusting what arrives, because a browser could otherwise hand the
tool an address to go and query.

## Documentation

`docs/index.html`, plus student, faculty and maintainer guides.

## License

MIT. Copyright 2026 Ohio University, ECT Department.
