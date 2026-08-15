"""The terminal.

A typed line never reaches a shell. It is parsed into the same structured
parameters the step API already takes, and dnspython does the work, so there is
no command injection surface to worry about at all. The grammar is the useful
subset of dig plus a few local verbs.
"""

import shlex

import dns.name

from . import fmt, guard, walk

TYPES = ("A", "AAAA", "CNAME", "NS", "MX", "TXT", "SOA", "DS", "DNSKEY",
         "PTR", "SRV", "CAA", "ANY")

HELP = """dnsdance terminal. Real queries, sent from this server.

  dig <name> [type]            walk it from the root, one block per level
  dig @<server> <name> [type]  ask one server one question
  dig +trace <name> [type]     the same walk, printed the way dig prints it
  dig +norecurse <name>        do not set the recursion desired bit
  dig +dnssec <name>           set the DO bit and show DS, RRSIG and NSEC
  dig +tcp <name>              use TCP instead of UDP
  dig +short <name>            just the answer data
  dig +bufsize=512 <name>      shrink the EDNS buffer and watch TC appear
  dig -x <address>             reverse lookup, walking in-addr.arpa
  dig -4 | -6                  choose the address family
  host <name>                  short form lookup
  resolvers                    the recursive resolvers this tool knows
  presets                      the built in lecture examples
  help                         this text
  clear                        clear the screen

Everything printed here is a real response from a real nameserver. Retype any
command line shown above a block in your own terminal and you will get the same
thing back."""


class ParseError(Exception):
    pass


def parse(line, family=4):
    """Turn a command line into a request. Raises ParseError with plain words."""
    try:
        parts = shlex.split(line.strip())
    except ValueError:
        raise ParseError("unbalanced quotes in that command")
    if not parts:
        raise ParseError("")

    verb = parts[0].lower()
    if verb in ("help", "?", "clear", "resolvers", "presets", "learned"):
        return {"verb": verb}

    if verb == "cat" and len(parts) > 1 and parts[1].endswith("resolv.conf"):
        return {"verb": "resolvconf"}

    if verb not in ("dig", "host", "nslookup"):
        raise ParseError("%s is not a command here. Try help." % verb)

    req = {"verb": "dig", "server": None, "qname": None, "qtype": None,
           "trace": False, "rd": True, "do": False, "cd": False, "tcp": False,
           "short": False, "family": family, "bufsize": 4096, "reverse": False}

    if verb == "host":
        req["short"] = True

    for tok in parts[1:]:
        if tok.startswith("@"):
            req["server"] = tok[1:]
        elif tok == "-x":
            req["reverse"] = True
        elif tok == "-4":
            req["family"] = 4
        elif tok == "-6":
            req["family"] = 6
        elif tok.startswith("+"):
            flag = tok[1:].lower()
            if flag in ("trace",):
                req["trace"] = True
            elif flag in ("norecurse", "norec"):
                req["rd"] = False
            elif flag in ("recurse", "rec"):
                req["rd"] = True
            elif flag in ("dnssec", "do"):
                req["do"] = True
            elif flag in ("cd", "cdflag"):
                req["cd"] = True
            elif flag == "tcp":
                req["tcp"] = True
            elif flag == "short":
                req["short"] = True
            elif flag.startswith("bufsize="):
                try:
                    req["bufsize"] = max(0, min(int(flag.split("=", 1)[1]), 4096))
                except ValueError:
                    raise ParseError("bufsize wants a number, as in +bufsize=512")
            else:
                raise ParseError("dnsdance does not know the option +%s" % flag)
        elif tok.upper() in TYPES and req["qname"] is not None:
            req["qtype"] = tok.upper()
        elif req["qname"] is None:
            req["qname"] = tok
        else:
            raise ParseError("did not expect %s" % tok)

    if not req["qname"]:
        raise ParseError("give a name to look up, as in  dig www.ohio.edu")

    # dig -x wants an address, and an address typed on its own means the same
    # thing whether or not the flag was given.
    rev = walk.reverse_of(req["qname"])
    if rev:
        req["qname"] = rev
        req["qtype"] = "PTR"
    elif req["reverse"]:
        raise ParseError("dig -x wants an address, as in  dig -x 8.8.8.8")
    req["qtype"] = req["qtype"] or "A"
    return req


def _short(hop):
    out = []
    for r in hop.get("answer", []):
        if r["type"] not in ("RRSIG",):
            out.append(r["data"])
    return "\n".join(out)


async def run(line, family=4, request=None):
    """Execute a parsed line and return the text the terminal should print."""
    from .main import PRESETS, RESOLVERS  # local import avoids a cycle

    try:
        req = parse(line, family=family)
    except ParseError as exc:
        return {"text": str(exc) or "", "kind": "err"}

    verb = req["verb"]
    if verb in ("help", "?"):
        return {"text": HELP, "kind": "sys"}
    if verb == "clear":
        return {"text": "", "kind": "clear"}
    if verb == "resolvers":
        rows = ["%-12s %-16s %s" % (r["label"], r["ip"], r["note"])
                for r in RESOLVERS]
        return {"text": "\n".join(rows), "kind": "sys"}
    if verb == "presets":
        rows = ["%-28s %s %s" % (p["label"], p["qname"], p["qtype"])
                for p in PRESETS]
        return {"text": "\n".join(rows), "kind": "sys"}
    if verb == "resolvconf":
        return {"text": "nameserver 127.0.0.53\nsearch ohio.edu\n"
                        "options edns0 trust-ad\n\n"
                        "; that is this server's stub. Yours will differ, and "
                        "that difference is the point.", "kind": "sys"}
    if verb == "learned":
        return {"text": "The learned pane on the right holds this.",
                "kind": "sys"}

    client = guard.client_of(request) if request is not None else "local"
    qname = guard.check_name(req["qname"])
    timeout = guard.TIMEOUT

    # dig @server means one question to one server, and nothing else.
    if req["server"] and not req["trace"]:
        ip = guard.check_target(req["server"])
        guard.spend(client, 1)
        state = walk.start(qname, req["qtype"], mode="direct",
                           family=req["family"], do=req["do"], cd=req["cd"],
                           tcp=req["tcp"], resolver=ip, bufsize=req["bufsize"])
        hop, state = await walk.step(state, timeout=timeout)
        text = _short(hop) if req["short"] else hop["text"]
        return {"text": text, "kind": "out", "hops": [hop], "state": state}

    # Everything else is a walk. +trace prints it the way dig does.
    mode = "iterative" if (req["trace"] or not req["rd"]) else "recursive"
    resolver = None
    if mode == "recursive":
        resolver = RESOLVERS[0]["ip"]

    state = walk.start(qname, req["qtype"], mode=mode, family=req["family"],
                       do=req["do"], cd=req["cd"], tcp=req["tcp"],
                       resolver=resolver, bufsize=req["bufsize"])
    hops = []
    while not state.get("done") and len(hops) < walk.MAX_HOPS:
        guard.spend(client, 1)
        hop, state = await walk.step(state, timeout=timeout)
        if hop is None:
            break
        hops.append(hop)

    if req["short"] and hops:
        return {"text": _short(hops[-1]), "kind": "out", "hops": hops,
                "state": state}
    if req["trace"]:
        return {"text": trace_text(hops, state), "kind": "out", "hops": hops,
                "state": state}
    if hops:
        return {"text": hops[-1]["text"], "kind": "out", "hops": hops,
                "state": state}
    return {"text": ";; no servers could be reached", "kind": "err"}


def trace_text(hops, state):
    """One block per delegation level, the way dig +trace prints it."""
    out = []
    for hop in hops:
        rrs = hop.get("authority") or hop.get("answer") or []
        for r in rrs:
            if r["type"] in ("NS", "DS", "RRSIG", "A", "AAAA", "CNAME",
                             "NSEC3", "SOA"):
                out.append("%s\t%d\tIN\t%s\t%s" % (
                    r["name"], r["ttl"], r["type"], r["data"]))
        label = hop["server"].get("name") or hop["server"]["ip"]
        out.append(";; Received %d bytes from %s#53(%s) in %d ms" % (
            hop.get("bytes", 0), hop["server"]["ip"],
            label.rstrip(".") or hop["server"]["ip"], hop.get("elapsed_ms", 0)))
        out.append("")
        if hop.get("kind") == "referral" and not hop.get("glue"):
            out.append(";; no glue supplied for %s, the resolver has to look "
                       "the nameserver up first" % (hop.get("child") or ""))
            out.append("")
    if state.get("error"):
        out.append(";; the walk stops here: %s" % state["error"])
    return "\n".join(out)
