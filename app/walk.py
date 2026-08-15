"""The iterative walk, one hop at a time.

The decision logic lives here and only here. The browser drives the walk by
posting the state blob back on every step, so there is no second implementation
of "what do we ask next" in JavaScript to drift out of step with this one.

Three things in here are less obvious than they look and are the reason this
file carries comments at all:

1. A referral can name a server without giving its address. That happens for
   real on the very zone this tool is named after: .edu names ns4.oar.net for
   ohio.edu but supplies no glue, because oar.net is out of bailiwick. The walk
   has to suspend, go resolve that name from the root, then resume. That detour
   is the single best moment in the whole lecture, so it is a first class part
   of the state machine rather than an error path.

2. A CNAME can cross a zone boundary. www.ohio.edu answers with a CNAME into
   fastly.net, and the ohio.edu servers cannot follow it. The walk restarts at
   the root for the new name and the renderer draws it as a second chain.

3. Failure has to stay specific. REFUSED from a lame server and a timeout from a
   dead one look the same once you collapse them, so on failover we remember the
   last real failure rather than the last attempt.
"""

import ipaddress
import time

import dns.flags
import dns.name
import dns.reversename
import dns.rcode
import dns.rdataclass
import dns.rdatatype

from . import fmt, query

# The root hints. Every resolver starts from a list like this, shipped as a file
# rather than learned, which is worth saying out loud in the lecture: the one
# thing DNS cannot look up is where to start.
ROOT_HINTS = [
    ("a.root-servers.net.", "198.41.0.4", "2001:503:ba3e::2:30"),
    ("b.root-servers.net.", "170.247.170.2", "2801:1b8:10::b"),
    ("c.root-servers.net.", "192.33.4.12", "2001:500:2::c"),
    ("d.root-servers.net.", "199.7.91.13", "2001:500:2d::d"),
    ("e.root-servers.net.", "192.203.230.10", "2001:500:a8::e"),
    ("f.root-servers.net.", "192.5.5.241", "2001:500:2f::f"),
    ("g.root-servers.net.", "192.112.36.4", "2001:500:12::d0d"),
    ("h.root-servers.net.", "198.97.190.53", "2001:500:1::53"),
    ("i.root-servers.net.", "192.36.148.17", "2001:7fe::53"),
    ("j.root-servers.net.", "192.58.128.30", "2001:503:c27::2:30"),
    ("k.root-servers.net.", "193.0.14.129", "2001:7fd::1"),
    ("l.root-servers.net.", "199.7.83.42", "2001:500:9f::42"),
    ("m.root-servers.net.", "202.12.27.33", "2001:dc3::35"),
]

MAX_CACHE = 64


def new_cache():
    """What one resolver has learned and may answer from without asking again.

    This lives in the walk state the browser posts back, not on the server. The
    records in it are real, they came off the wire during an earlier walk, and
    their TTLs are the real TTLs, so answering from it is caching rather than
    simulation. Keeping it out of the process is what lets the server go on
    holding no session state at all.
    """
    return {"answers": {}, "cnames": {}, "delegations": {}}


def _live(entry, now):
    return entry and (entry["at"] + entry["ttl"]) > now


def _left(entry, now):
    return max(0, int(round(entry["at"] + entry["ttl"] - now)))


def cache_get(cache, qname, qtype, now, depth=0):
    """A complete answer for this question, or nothing.

    Follows a cached alias to a cached target, because that is the case the
    lecture actually hits: www.ohio.edu is a CNAME, so a resolver holding both
    the alias and the target's address can answer without asking anyone.
    """
    if not cache or depth > MAX_CNAME:
        return None
    hit = cache["answers"].get(qname + "|" + qtype)
    if _live(hit, now):
        return {"records": hit["records"], "ttl_left": _left(hit, now),
                "via": []}
    alias = cache["cnames"].get(qname)
    if _live(alias, now):
        deeper = cache_get(cache, alias["target"], qtype, now, depth + 1)
        if deeper:
            return {
                "records": alias["records"] + deeper["records"],
                "ttl_left": min(_left(alias, now), deeper["ttl_left"]),
                "via": [alias["target"]] + deeper["via"],
            }
    return None


def cache_start(cache, qname, family, now):
    """The deepest delegation still alive that this name sits under.

    This is the half of caching that survives when the answer does not. A root
    referral lives two days and a Fastly answer sixty seconds, so a minute after
    the first client the second one skips straight to the bottom of the tree
    instead of starting again at the root.
    """
    if not cache:
        return None
    best = None
    for zone in ancestry(qname):
        entry = cache["delegations"].get(zone)
        if not _live(entry, now):
            continue
        servers = [s for s in entry["servers"]
                   if (":" in s["ip"]) == (family == 6)]
        if servers:
            best = {"zone": zone, "servers": servers,
                    "ttl_left": _left(entry, now)}
    return best


def _keep(store, key, value):
    """Bounded, so a long lecture cannot grow the state blob without limit."""
    if key not in store and len(store) >= MAX_CACHE:
        return
    store[key] = value


def _remember(state, info, now):
    """Write down what this response taught, the way a resolver would."""
    cache = state.get("cache")
    if cache is None:
        return
    kind = info["kind"]

    if kind == "referral":
        addrs = _glue_for(info, state["family"])
        if addrs and info["child"]:
            ttl = 0
            for r in info["authority"]:
                if r["type"] == "NS":
                    ttl = max(ttl, r["ttl"])
            _keep(cache["delegations"], info["child"],
                  {"servers": addrs, "at": now, "ttl": ttl or 3600})
        return

    if kind == "cname":
        recs = [r for r in info["answer"] if r["type"] == "CNAME"]
        if recs:
            _keep(cache["cnames"], state["target"], {
                "target": info["cname"], "records": recs,
                "at": now, "ttl": min(r["ttl"] for r in recs)})
        return

    if kind == "answer":
        want = state["qtype"]
        recs = [r for r in info["answer"] if r["type"] in (want, "RRSIG")]
        if not recs:
            return
        ttl = min(r["ttl"] for r in recs)
        # An answer reached through an alias caches under the alias too, which
        # is what lets the next client skip the whole chase.
        owner = recs[0]["name"]
        _keep(cache["answers"], owner + "|" + want,
              {"records": recs, "at": now, "ttl": ttl})
        aliases = [r for r in info["answer"] if r["type"] == "CNAME"]
        for a in aliases:
            _keep(cache["cnames"], a["name"], {
                "target": a["data"], "records": [a],
                "at": now, "ttl": a["ttl"]})
        return


MAX_HOPS = 24
MAX_CNAME = 8
MAX_SUBS = 3


def root_servers(family):
    out = []
    for name, v4, v6 in ROOT_HINTS:
        ip = v6 if family == 6 else v4
        if ip:
            out.append({"name": name, "ip": ip})
    return out


def ancestry(qname):
    """['.', 'edu.', 'ohio.edu.', 'www.ohio.edu.'] for www.ohio.edu.

    Root first, so the index of a zone in this list is its row in the diagram.
    The renderer allocates every row before the first packet is sent, which is
    what stops the picture jumping as the walk uncovers each new level.
    """
    n = dns.name.from_text(qname)
    total = len(n.labels)
    out = []
    for i in range(total):
        out.append(dns.name.Name(n.labels[i:]).to_text())
    out.reverse()
    return out


def _rrs(section):
    out = []
    for rrset in section:
        for rd in rrset:
            out.append({
                "name": rrset.name.to_text(),
                "ttl": rrset.ttl,
                "class": dns.rdataclass.to_text(rrset.rdclass),
                "type": dns.rdatatype.to_text(rrset.rdtype),
                "data": rd.to_text(),
            })
    return out


def _find(section, rdtype):
    return [rs for rs in section if rs.rdtype == rdtype]


def classify(reply, qname, qtype):
    """Turn a response into the shape the rest of the tool reasons about."""
    msg = reply.message
    rcode = dns.rcode.to_text(msg.rcode())
    qn = dns.name.from_text(qname)
    want = dns.rdatatype.from_text(qtype)

    info = {
        "rcode": rcode,
        "flags": {
            "qr": bool(msg.flags & dns.flags.QR),
            "aa": bool(msg.flags & dns.flags.AA),
            "rd": bool(msg.flags & dns.flags.RD),
            "ra": bool(msg.flags & dns.flags.RA),
            "ad": bool(msg.flags & dns.flags.AD),
            "cd": bool(msg.flags & dns.flags.CD),
            "tc": bool(msg.flags & dns.flags.TC),
        },
        "answer": _rrs(msg.answer),
        "authority": _rrs(msg.authority),
        "additional": _rrs(msg.additional),
        # The zone a SOA says we are in. Kept separate from the hop's own zone,
        # which is the zone of the server we asked and is the renderer's row key.
        "soa_zone": None,
        "child": None,
        "ns": [],
        "glue": {},
        "cname": None,
        "cname_chain": [],
        "via_cname": False,
        "dnssec": _dnssec(msg),
    }

    if rcode == "NXDOMAIN":
        info["kind"] = "nxdomain"
        soa = _find(msg.authority, dns.rdatatype.SOA)
        info["soa_zone"] = soa[0].name.to_text() if soa else None
        return info
    if rcode == "REFUSED":
        info["kind"] = "refused"
        return info
    if rcode == "SERVFAIL":
        info["kind"] = "servfail"
        return info
    if rcode not in ("NOERROR",):
        info["kind"] = "error"
        return info

    # An answer for exactly what was asked.
    for rrset in msg.answer:
        if rrset.rdtype == want and rrset.name == qn:
            info["kind"] = "answer"
            return info

    # A CNAME instead. Follow the chain as far as this one message goes before
    # deciding anything: a server is allowed to include the target's records
    # when it happens to hold them, and a recursive resolver almost always
    # does. The chase only continues if the message stops short of the type we
    # asked for, which is what happens when the alias crosses a zone boundary.
    cnames = {}
    for rrset in msg.answer:
        if rrset.rdtype == dns.rdatatype.CNAME:
            cnames[rrset.name] = list(rrset)[0].target

    if qn in cnames:
        chain = []
        cur = qn
        seen = set()
        while cur in cnames and cur not in seen:
            seen.add(cur)
            cur = cnames[cur]
            chain.append(cur.to_text())
        info["cname"] = cur.to_text()
        info["cname_chain"] = chain
        for rrset in msg.answer:
            if rrset.rdtype == want and rrset.name == cur:
                info["kind"] = "answer"
                info["via_cname"] = True
                return info
        info["kind"] = "cname"
        return info

    # No answer, but a delegation downwards. This is a referral.
    ns_sets = _find(msg.authority, dns.rdatatype.NS)
    if ns_sets and not msg.answer:
        rrset = ns_sets[0]
        info["kind"] = "referral"
        info["child"] = rrset.name.to_text()
        info["ns"] = sorted(rd.target.to_text() for rd in rrset)
        glue = {}
        for add in msg.additional:
            if add.rdtype in (dns.rdatatype.A, dns.rdatatype.AAAA):
                glue.setdefault(add.name.to_text(), []).extend(
                    rd.to_text() for rd in add
                )
        info["glue"] = glue
        return info

    # No answer and a SOA means the name exists but this type does not.
    if _find(msg.authority, dns.rdatatype.SOA):
        info["kind"] = "nodata"
        info["soa_zone"] = _find(msg.authority, dns.rdatatype.SOA)[0].name.to_text()
        return info

    info["kind"] = "empty"
    return info


def _dnssec(msg):
    """Collect the chain of trust evidence without pretending to validate it."""
    ds, rrsig, nsec = [], [], []
    for section in (msg.answer, msg.authority, msg.additional):
        for rrset in section:
            if rrset.rdtype == dns.rdatatype.DS:
                ds.extend(rd.to_text() for rd in rrset)
            elif rrset.rdtype == dns.rdatatype.RRSIG:
                rrsig.append({
                    "name": rrset.name.to_text(),
                    "covers": dns.rdatatype.to_text(rrset.covers),
                })
            elif rrset.rdtype in (dns.rdatatype.NSEC, dns.rdatatype.NSEC3):
                nsec.append(rrset.name.to_text())

    if ds:
        state = "signed"
    elif nsec:
        # NSEC or NSEC3 in a referral is the parent proving there is no DS,
        # which is a signed proof that the child is unsigned.
        state = "proven-unsigned"
    elif rrsig:
        state = "signed"
    else:
        state = "unsigned"

    return {"ds": ds, "rrsig": rrsig, "nsec": nsec, "state": state}


def narrate(info, ctx):
    """One plain sentence per step. This is what the instructor reads aloud."""
    kind = info["kind"]

    if kind == "cached":
        left = info.get("ttl_left", 0)
        s = ("Answered from the resolver's own memory. No packet left the "
             "building. ")
        if info.get("via"):
            s += ("It held the alias and the address it points at, so it did "
                  "not have to chase either. ")
        s += ("This answer is good for another " + _duration(left)
              + ", and when that runs out the walk happens again.")
        return s
    zone = ctx.get("zone") or "."
    zlabel = "the root" if zone == "." else zone.rstrip(".")
    target = ctx.get("target", "").rstrip(".")

    # Recursive mode is one question and one answer. Everything the iterative
    # walk shows on screen happened out of sight, which is the entire point of
    # running this mode straight after the other one.
    if ctx.get("mode") == "recursive":
        if kind in ("answer", "cname"):
            return ("The resolver did the whole walk on your behalf and hands "
                    "back the finished answer. One question out, one answer "
                    "back, and every hop you just watched happened out of "
                    "sight.")
        if kind == "nxdomain":
            return ("The resolver walked the tree for you and reports that the "
                    "name does not exist.")
        if kind == "servfail":
            return ("The resolver refuses to hand this answer over. With DNSSEC "
                    "validation on, SERVFAIL is what a failed signature check "
                    "looks like from the outside.")

    if kind == "referral":
        child = (info["child"] or "").rstrip(".")
        n = len(info["ns"])
        if not info["glue"]:
            return ("%s does not know %s, and it names %d servers for %s but "
                    "gives no address for any of them. The nameserver names are "
                    "outside the zone, so the resolver has to go look one up "
                    "before it can continue." % (zlabel, target, n, child))
        return ("%s does not know %s, but it knows who runs %s and hands back "
                "%d nameservers with their addresses attached."
                % (zlabel, target, child, n))
    if kind == "answer":
        if ctx.get("sub"):
            return ("There is the address of the nameserver. The resolver can "
                    "now go back to the delegation it was in the middle of and "
                    "carry on.")
        if info.get("via_cname"):
            tgt = (info.get("cname") or "").rstrip(".")
            return ("%s is an alias for %s, and this server holds the answer "
                    "for that name too, so both records come back in the same "
                    "message and the walk is finished." % (target, tgt))
        return ("%s is authoritative for this name and answers directly. The "
                "walk is finished." % zlabel)
    if kind == "cname":
        tgt = (info["cname"] or "").rstrip(".")
        return ("%s is an alias for %s. That name lives in a different zone, so "
                "these servers cannot finish the job and the resolver starts "
                "again at the root for the new name." % (target, tgt))
    if kind == "nxdomain":
        return ("%s says that name does not exist. Note it answers with "
                "authority, so this is a real answer and not a failure."
                % zlabel)
    if kind == "nodata":
        return ("The name exists, but it has no record of this type. That is "
                "not the same as not existing.")
    if kind == "refused":
        return ("%s refuses to answer for this name. It was delegated the zone "
                "but is not serving it, which is a lame delegation." % zlabel)
    if kind == "servfail":
        return "%s failed on this query. The resolver tries a sibling." % zlabel
    if kind == "timeout":
        return ("No reply at all. The resolver waits, gives up, and asks a "
                "different server in the same set.")
    if kind == "unreachable":
        return "That server could not be reached. The resolver tries another."
    return "%s gave an answer with nothing useful in it." % zlabel


def _duration(seconds):
    """Seconds are the honest unit but nobody reads 172781 as two days."""
    seconds = int(seconds)
    if seconds < 120:
        return "%d seconds" % seconds
    if seconds < 7200:
        return "%d minutes" % (seconds // 60)
    if seconds < 172800:
        return "%d hours" % (seconds // 3600)
    return "%d days" % (seconds // 86400)


def _pick(servers, tried, prefer=None):
    """Which nameserver to ask next.

    prefer lets the browser name one of the set the referral handed back. The
    choice is still made here rather than there: the browser can say which of
    the servers this zone published it would like asked, and gets ignored if it
    names one that was not offered or has already been tried. That keeps a
    lecture able to ask "does it still work if we use a different one" without
    a second implementation of the walk appearing in JavaScript.
    """
    if prefer:
        for s in servers:
            if s["ip"] == prefer and prefer not in tried:
                return s
    for s in servers:
        if s["ip"] not in tried:
            return s
    return None


def reverse_of(qname):
    """An address typed where a name belongs means a reverse lookup.

    8.8.8.8 becomes 8.8.8.8.in-addr.arpa and the type becomes PTR. Same walk,
    same mechanism, and a shape that surprises people the first time they see
    the octets written backwards.
    """
    try:
        ipaddress.ip_address(qname.strip())
    except ValueError:
        return None
    return dns.reversename.from_address(qname.strip()).to_text()


def start(qname, qtype, mode="iterative", family=4, do=False, cd=False,
          tcp=False, resolver=None, bufsize=4096, cache=None, client=1):
    """Build the opening state. No packet is sent here."""
    qname = dns.name.from_text(qname).to_text()
    now = time.time()
    began = None
    if mode == "iterative":
        servers = root_servers(family)
        zone = "."
        # A warm resolver does not start at the root. Beginning at the deepest
        # delegation it still holds is the visible half of caching.
        began = cache_start(cache, qname, family, now)
        if began:
            servers = began["servers"]
            zone = began["zone"]
    else:
        servers = [{"name": resolver, "ip": resolver}]
        zone = "resolver"
    return {
        "qname": qname, "qtype": qtype, "mode": mode, "family": family,
        "do": do, "cd": cd, "tcp": tcp, "bufsize": bufsize,
        "resolver": resolver,
        "target": qname, "zone": zone, "servers": servers, "tried": [],
        "pending": [], "chain": 0, "chain_next": 0,
        "cache": cache if cache is not None else new_cache(),
        "client": client,
        "began": began,
        "hops": 0, "cnames": 0, "subs": 0, "queries": 0,
        "done": False, "error": None,
    }


async def step(state, timeout=2.0, prefer=None):
    """Send exactly one query and return (hop, new_state).

    The state goes back to the browser untouched apart from what this function
    changes, so a reload never resumes half a walk and two workers never have to
    agree about anything.
    """
    if state.get("done"):
        raise ValueError("walk is already finished")
    if state["hops"] >= MAX_HOPS:
        state["done"] = True
        state["error"] = "gave up after %d hops" % MAX_HOPS
        return None, state

    # Before anything goes on the wire, ask what this resolver already holds.
    # A hit is the entire point of the second client: no packet, and the answer
    # carries the seconds of life it has left rather than a fresh TTL.
    now = time.time()
    hit = cache_get(state.get("cache"), state["target"], state["qtype"], now)
    if hit:
        hop = {
            "server": {"name": "cache", "ip": "cache"},
            "qname": state["target"], "qtype": state["qtype"],
            "zone": "cache", "chain": state["chain"], "sub": False, "rd": True,
            "client": state.get("client", 1),
            "kind": "cached", "rcode": "NOERROR",
            "flags": {"qr": True, "aa": False, "rd": True, "ra": True,
                      "ad": False, "cd": False, "tc": False},
            "answer": hit["records"], "authority": [], "additional": [],
            "ns": [], "glue": {}, "child": None, "cname": None,
            "cname_chain": hit["via"], "via_cname": bool(hit["via"]),
            "soa_zone": None,
            "dnssec": {"ds": [], "rrsig": [], "nsec": [], "state": "unknown"},
            "elapsed_ms": 0, "bytes": 0, "transport": "none",
            "ttl_left": hit["ttl_left"],
            "text": fmt.cache_text(state, hit),
            "command": fmt.command({"name": "cache", "ip": "cache"}, state),
            "narration": narrate({"kind": "cached", "ttl_left": hit["ttl_left"],
                                  "via": hit["via"]}, {
                "zone": state["zone"], "target": state["target"],
                "mode": state["mode"], "sub": bool(state["pending"])}),
        }
        # A hit is an answer, so it advances the walk the same way one does. A
        # hit on a nameserver address in the middle of a glue detour has to
        # resume the suspended question, not end the walk.
        extras = _advance(state, {
            "kind": "answer", "answer": hit["records"], "cname": None,
            "via_cname": bool(hit["via"]),
        }, now)
        if extras:
            hop.update(extras)
        return hop, state

    server = _pick(state["servers"], state["tried"], prefer)
    if server is None:
        state["done"] = True
        state["error"] = "no nameserver in this set answered"
        return None, state

    rd = state["mode"] in ("recursive",)
    sub = bool(state["pending"])

    hop = {
        "server": server,
        "qname": state["target"],
        "qtype": state["qtype"],
        "zone": state["zone"],
        "chain": state["chain"],
        "sub": sub,
        "rd": rd,
    }
    state["hops"] += 1
    state["queries"] += 1
    state["tried"].append(server["ip"])

    try:
        reply = await query.ask(
            server["ip"], state["target"], state["qtype"],
            rd=rd, do=state["do"], cd=state["cd"], tcp=state["tcp"],
            timeout=timeout, bufsize=state["bufsize"],
        )
    except query.QueryFailure as exc:
        hop.update({
            "kind": exc.kind, "rcode": None, "flags": {},
            "answer": [], "authority": [], "additional": [],
            "ns": [], "glue": {}, "child": None, "cname": None,
            "dnssec": {"ds": [], "rrsig": [], "nsec": [], "state": "unknown"},
            "elapsed_ms": int(timeout * 1000), "bytes": 0, "transport": "udp",
            "text": fmt.failure_text(server, state, exc, timeout),
            "command": fmt.command(server, state),
            "narration": narrate({"kind": exc.kind},
                                 {"zone": state["zone"],
                                  "target": state["target"],
                                  "mode": state["mode"], "sub": sub}),
            "detail": exc.detail,
            "client": state.get("client", 1),
        })
        # Stay at this level and let the next step try a sibling.
        return hop, state

    info = classify(reply, state["target"], state["qtype"])
    ctx = {"zone": state["zone"], "target": state["target"],
           "mode": state["mode"], "sub": sub}
    hop.update(info)
    hop.update({
        # Restored after the update above, because classify has its own view of
        # what zone means. The hop's zone is the zone of the server we asked,
        # which is the row the renderer draws it on.
        "zone": state["zone"],
        "elapsed_ms": reply.elapsed_ms,
        "bytes": reply.size,
        "transport": reply.transport,
        "text": fmt.dig_text(reply, state, server),
        "command": fmt.command(server, state),
        "narration": narrate(info, ctx),
    })

    _remember(state, info, now)
    extras = _advance(state, info, now)
    if extras:
        hop.update(extras)
    hop["client"] = state.get("client", 1)
    return hop, state


def _restart(state, target, now):
    """Point the walk at a new name, from the deepest delegation still held."""
    state["target"] = target
    began = cache_start(state.get("cache"), target, state["family"], now)
    if began:
        state["zone"] = began["zone"]
        state["servers"] = began["servers"]
    else:
        state["zone"] = "."
        state["servers"] = root_servers(state["family"])
    state["tried"] = []


def _advance(state, info, now=None):
    """Move the walk on, given what just came back.

    Returns anything the hop should carry that is only knowable once the next
    move has been decided, such as the rows a brand new chain will need.
    """
    kind = info["kind"]

    # Recursive and direct mode are one question to one server. Whatever comes
    # back is the end of it. In particular a CNAME here is not something to
    # chase: the resolver already chased it and put the result in the same
    # message. Restarting at the root would be inventing work nobody did.
    if state["mode"] in ("recursive", "direct"):
        if kind in ("timeout", "unreachable", "servfail", "refused"):
            return None
        state["done"] = True
        return None

    if kind == "referral":
        addrs = _glue_for(info, state["family"])
        if addrs:
            state["zone"] = info["child"]
            state["servers"] = addrs
            state["tried"] = []
            return
        # No usable glue. Suspend this walk and go find one nameserver's
        # address, starting from the root like any other name.
        if state["subs"] >= MAX_SUBS:
            state["done"] = True
            state["error"] = "too many nameserver lookups"
            return
        state["subs"] += 1
        state["pending"].append({
            "target": state["target"],
            "qtype": state["qtype"],
            "zone": info["child"],
            "nsname": info["ns"][0],
            "chain": state["chain"],
        })
        state["chain_next"] += 1
        state["chain"] = state["chain_next"]
        state["qtype"] = "AAAA" if state["family"] == 6 else "A"
        _restart(state, info["ns"][0], now)
        # The detour is a whole new chain of zones the renderer has not
        # allocated rows for yet, so hand them over with the hop that caused it.
        return {"opens_chain": {"index": state["chain"],
                                "target": state["target"],
                                "kind": "glue",
                                "from_cache": state["zone"] != ".",
                                "rows": ancestry(state["target"])}}

    if kind == "answer":
        if state["pending"]:
            # A glue detour finished. Take the address it produced, restore the
            # question we suspended, and carry on from the zone we were handed.
            frame = state["pending"].pop()
            ips = [r["data"] for r in info["answer"]
                   if r["type"] in ("A", "AAAA")]
            if not ips:
                state["done"] = True
                state["error"] = "nameserver lookup produced no address"
                return
            state["target"] = frame["target"]
            state["qtype"] = frame["qtype"]
            state["zone"] = frame["zone"]
            state["chain"] = frame["chain"]
            state["servers"] = [{"name": frame["nsname"], "ip": ip}
                                for ip in ips]
            state["tried"] = []
            return {"resumes_chain": {"index": frame["chain"],
                                      "target": frame["target"],
                                      "zone": frame["zone"],
                                      "nsname": frame["nsname"],
                                      "address": ips[0]}}
        state["done"] = True
        return None

    if kind == "cname":
        if state["cnames"] >= MAX_CNAME:
            state["done"] = True
            state["error"] = "too many CNAMEs"
            return
        state["cnames"] += 1
        state["chain_next"] += 1
        state["chain"] = state["chain_next"]
        _restart(state, info["cname"], now)
        return {"opens_chain": {"index": state["chain"],
                                "target": state["target"],
                                "kind": "cname",
                                "from_cache": state["zone"] != ".",
                                "rows": ancestry(state["target"])}}

    if kind in ("nxdomain", "nodata"):
        state["done"] = True
        return

    # refused, servfail, timeout, unreachable, empty: stay put, try a sibling.
    return


def _glue_for(info, family):
    """Addresses we can actually use, in the family we were told to use."""
    want = "AAAA" if family == 6 else "A"
    out = []
    for ns in info["ns"]:
        for addr in info["glue"].get(ns, []):
            is_v6 = ":" in addr
            if (want == "AAAA") == is_v6:
                out.append({"name": ns, "ip": addr})
    return out
