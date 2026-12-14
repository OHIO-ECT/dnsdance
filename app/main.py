"""dnsdance: the DNS dance, live, one hop at a time.

FastAPI serves the static page and exposes the query primitives. It holds no
session state. The browser drives the walk by posting the state blob back on
every step, which is why this runs correctly with a single worker and would run
correctly with any number.
"""

import logging
import os
import time

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import cmd, dnssec, guard, models, walk

log = logging.getLogger("dnsdance")
logging.basicConfig(level=logging.INFO,
                    format="%(asctime)s %(levelname)s %(name)s %(message)s")

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
STATIC = os.path.join(ROOT, "static")
DOCS = os.path.join(ROOT, "docs")

app = FastAPI(title="dnsdance", docs_url=None, redoc_url=None)

# Curated resolvers for Recursive mode. The pair that matters is Google, which
# validates DNSSEC, against the campus resolver, which does not. Asking both the
# same question about a broken zone is the whole validation lesson in one move.
RESOLVERS = [
    {"id": "campus", "label": "Campus", "ip": "132.235.132.73",
     "note": "the OU resolver your laptop uses on campus. Does not validate DNSSEC"},
    {"id": "google", "label": "Google", "ip": "8.8.8.8",
     "note": "validates DNSSEC, so a broken zone comes back SERVFAIL"},
    {"id": "cloudflare", "label": "Cloudflare", "ip": "1.1.1.1",
     "note": "validates DNSSEC"},
    {"id": "quad9", "label": "Quad9", "ip": "9.9.9.9",
     "note": "validates DNSSEC and filters known bad names"},
]

PRESETS = [
    {"id": "glue", "label": "The missing glue",
     "qname": "www.ohio.edu", "qtype": "A", "mode": "iterative",
     "note": "edu names ns4.oar.net for ohio.edu but gives no address for it, "
             "so the resolver has to stop and go find that address first"},
    {"id": "delegation", "label": "A clean delegation",
     "qname": "ohio.edu", "qtype": "NS", "mode": "iterative",
     "note": "root to edu to the answer, the shortest honest walk"},
    {"id": "signed", "label": "A signed zone",
     "qname": "cloudflare.com", "qtype": "A", "mode": "iterative",
     "dnssec": True,
     "note": "signed end to end, with a DS at com and an RRSIG on the answer"},
    {"id": "unsigned", "label": "A provably unsigned zone",
     "qname": "ohio.edu", "qtype": "DS", "mode": "iterative", "dnssec": True,
     "note": "edu returns NSEC3 records proving ohio.edu has no DS, which is a "
             "signed proof that a zone is unsigned"},
    {"id": "nxdomain", "label": "A name that does not exist",
     "qname": "nosuchname.ohio.edu", "qtype": "A", "mode": "iterative",
     "note": "NXDOMAIN is an answer, not a failure"},
    {"id": "reverse", "label": "A reverse lookup",
     "qname": "8.8.8.8", "qtype": "PTR", "mode": "iterative",
     "note": "an address walks in-addr.arpa with the octets written backwards, "
             "which is the same mechanism wearing a surprising shape"},
    {"id": "contrast", "label": "What the resolver does for you",
     "qname": "www.ohio.edu", "qtype": "A", "mode": "recursive",
     "resolver": "132.235.132.73",
     "note": "the same name as the first preset, but asked recursively. Two "
             "arrows instead of nine"},
]


@app.exception_handler(guard.Denied)
async def denied_handler(request, exc):
    return JSONResponse({"error": exc.detail}, status_code=exc.status)


@app.get("/api/health")
async def health():
    return {"ok": True, "qps": guard.QPS, "client_qps": guard.CLIENT_QPS}


@app.get("/api/presets")
async def presets():
    return {"presets": PRESETS}


@app.get("/api/resolvers")
async def resolvers():
    return {"resolvers": RESOLVERS}


def _open(req, client):
    """Validate a start request and build the opening state."""
    qtype = req.qtype.upper()
    # An address typed where a name belongs is a reverse lookup. Convert before
    # validating, because a raw IPv6 address is full of colons and would never
    # pass a check meant for hostnames.
    rev = walk.reverse_of(req.qname)
    if rev:
        qname = guard.check_name(rev)
        qtype = "PTR"
    else:
        qname = guard.check_name(req.qname)
    if qtype not in models.TYPES:
        raise guard.Denied(400, "dnsdance does not ask for %s records." % qtype)
    mode = req.mode if req.mode in models.MODES else "iterative"
    family = 6 if req.family == 6 else 4

    resolver = None
    if mode in ("recursive", "direct"):
        resolver = req.resolver or RESOLVERS[0]["ip"]
        resolver = guard.check_target(resolver)

    state = walk.start(
        qname, qtype, mode=mode, family=family, do=req.dnssec, cd=req.cd,
        tcp=req.tcp, resolver=resolver,
        bufsize=max(0, min(int(req.bufsize or 4096), 4096)),
        cache=_sane_cache(getattr(req, "cache", None)),
        client=max(1, min(int(getattr(req, "client", 1) or 1), 16)),
    )
    plan = {"rows": walk.ancestry(qname), "qname": qname, "qtype": qtype,
            "mode": mode}
    return state, plan


@app.post("/api/start")
async def start(req: models.StartRequest, request: Request):
    state, plan = _open(req, guard.client_of(request))
    return {"state": state, "plan": plan}


@app.post("/api/step")
async def step(req: models.StepRequest, request: Request):
    client = guard.client_of(request)
    state = _sanitize(req.state)
    guard.spend(client, 1)
    timeout = guard.check_timeout(req.timeout)
    prefer = req.prefer
    if prefer:
        prefer = guard.check_target(prefer)
    hop, state = await walk.step(state, timeout=timeout, prefer=prefer)
    return {"hop": hop, "state": state, "done": state.get("done", False)}


@app.post("/api/compare")
async def compare(req: models.CompareRequest, request: Request):
    """The same question to every resolver we know, at once.

    This exists for one demo. Google validates DNSSEC and hands back SERVFAIL
    for a zone whose signatures do not check out; the campus resolver does not
    validate and hands the answer over. Neither is broken, they have made
    different choices, and seeing both answers side by side in one table is the
    whole lesson. Doing it as two separate runs buries it.
    """
    client = guard.client_of(request)
    qtype = req.qtype.upper()
    rev = walk.reverse_of(req.qname)
    if rev:
        qname = guard.check_name(rev)
        qtype = "PTR"
    else:
        qname = guard.check_name(req.qname)
    if qtype not in models.TYPES:
        raise guard.Denied(400, "dnsdance does not ask for %s records." % qtype)
    family = 6 if req.family == 6 else 4

    rows = []
    for r in RESOLVERS:
        guard.spend(client, 1)
        state = walk.start(qname, qtype, mode="recursive", family=family,
                           do=req.dnssec, cd=req.cd, resolver=r["ip"])
        hop, state = await walk.step(state, timeout=guard.TIMEOUT)
        if hop is None:
            continue
        answers = [x["data"] for x in hop.get("answer", [])
                   if x["type"] not in ("RRSIG",)]
        rows.append({
            "id": r["id"], "label": r["label"], "ip": r["ip"], "note": r["note"],
            "rcode": hop.get("rcode"),
            "kind": hop.get("kind"),
            "ad": bool(hop.get("flags", {}).get("ad")),
            "elapsed_ms": hop.get("elapsed_ms"),
            "answers": answers[:4],
            "count": len(answers),
        })
    return {"qname": qname, "qtype": qtype, "dnssec": req.dnssec, "rows": rows}


@app.post("/api/validate")
async def validate(req: models.ValidateRequest, request: Request):
    """Check the signatures rather than merely collecting them."""
    client = guard.client_of(request)
    qtype = req.qtype.upper()
    rev = walk.reverse_of(req.qname)
    if rev:
        qname = guard.check_name(rev)
        qtype = "PTR"
    else:
        qname = guard.check_name(req.qname)
    if qtype not in models.TYPES:
        raise guard.Denied(400, "dnsdance does not ask for %s records." % qtype)
    resolver = guard.check_target(req.resolver or RESOLVERS[1]["ip"])
    # A chain is a handful of DS and DNSKEY lookups; charge for them.
    guard.spend(client, 4)
    result = await dnssec.validate_chain(qname, qtype, resolver=resolver,
                                         timeout=guard.TIMEOUT)
    result["qname"] = qname
    result["qtype"] = qtype
    return result


@app.post("/api/walk")
async def whole_walk(req: models.WalkRequest, request: Request):
    """The prefetched path. Runs the walk to completion in one round trip."""
    client = guard.client_of(request)
    state, plan = _open(req, client)
    timeout = guard.check_timeout(req.timeout)
    limit = max(1, min(int(req.limit or 32), walk.MAX_HOPS))

    hops = []
    guard.spend(client, 1)
    while not state.get("done") and len(hops) < limit:
        if len(hops):
            guard.spend(client, 1)
        hop, state = await walk.step(state, timeout=timeout)
        if hop is None:
            break
        hops.append(hop)
    return {"hops": hops, "state": state, "plan": plan,
            "done": state.get("done", False)}


@app.post("/api/command")
async def command(req: models.CommandRequest, request: Request):
    """The terminal. The line is parsed, never handed to a shell."""
    return await cmd.run(req.line, family=req.family, request=request)


def _sane_cache(cache):
    """The resolver's memory arrives from the browser, so rebuild it rather
    than trusting it. Anything malformed is simply dropped: a cache that has
    lost an entry only means one more real query."""
    if not isinstance(cache, dict):
        return None
    out = walk.new_cache()
    for section in ("answers", "cnames", "delegations"):
        src = cache.get(section)
        if not isinstance(src, dict):
            continue
        for key, entry in list(src.items())[:walk.MAX_CACHE]:
            if not isinstance(entry, dict) or not isinstance(key, str):
                continue
            try:
                at = float(entry["at"])
                ttl = float(entry["ttl"])
            except (KeyError, TypeError, ValueError):
                continue
            if ttl < 0 or ttl > 604800 or at <= 0 or at > time.time() + 60:
                continue
            if section == "delegations":
                servers = entry.get("servers")
                if not isinstance(servers, list) or not servers:
                    continue
                clean = []
                for s in servers[:16]:
                    if not isinstance(s, dict) or "ip" not in s:
                        continue
                    try:
                        guard.check_target(s["ip"])
                    except guard.Denied:
                        continue
                    clean.append({"name": str(s.get("name", ""))[:253],
                                  "ip": s["ip"]})
                if clean:
                    out["delegations"][key] = {
                        "servers": clean, "at": at, "ttl": ttl}
            else:
                records = entry.get("records")
                if not isinstance(records, list) or not records:
                    continue
                item = {"records": records[:32], "at": at, "ttl": ttl}
                if section == "cnames":
                    if not isinstance(entry.get("target"), str):
                        continue
                    item["target"] = entry["target"][:253]
                out[section][key] = item
    return out


def _sanitize(state):
    """The state came from the browser, so trust nothing structural in it."""
    if not isinstance(state, dict):
        raise guard.Denied(400, "Bad walk state.")
    for key in ("qname", "target", "qtype", "mode", "zone"):
        if not isinstance(state.get(key), str):
            raise guard.Denied(400, "Bad walk state.")
    servers = state.get("servers")
    if not isinstance(servers, list) or not servers:
        raise guard.Denied(400, "Bad walk state.")
    for s in servers:
        if not isinstance(s, dict) or "ip" not in s:
            raise guard.Denied(400, "Bad walk state.")
        guard.check_target(s["ip"])
    guard.check_name(state["target"])
    for key, cap in (("hops", walk.MAX_HOPS), ("cnames", walk.MAX_CNAME),
                     ("subs", walk.MAX_SUBS)):
        v = state.get(key)
        if not isinstance(v, int) or v < 0 or v > cap:
            raise guard.Denied(400, "Bad walk state.")
    state["bufsize"] = max(0, min(int(state.get("bufsize") or 4096), 4096))
    state["cache"] = _sane_cache(state.get("cache")) or walk.new_cache()
    return state


@app.get("/")
async def index():
    return FileResponse(os.path.join(STATIC, "index.html"))


app.mount("/docs", StaticFiles(directory=DOCS, html=True), name="docs")
app.mount("/", StaticFiles(directory=STATIC, html=True), name="static")
