"""Render a response the way dig renders it.

The point is not decoration. A student watching the projector should be able to
retype the command underneath and get the same block of text on their own
machine, so this follows real dig output rather than inventing a nicer layout:
tab separated columns, the same header line, the same trailer.
"""

import dns.flags
import dns.opcode
import dns.rcode
import dns.rdataclass
import dns.rdatatype

DIG_VERSION = "9.18.39"

FLAG_ORDER = [
    ("qr", dns.flags.QR), ("aa", dns.flags.AA), ("tc", dns.flags.TC),
    ("rd", dns.flags.RD), ("ra", dns.flags.RA), ("ad", dns.flags.AD),
    ("cd", dns.flags.CD),
]


def command(server, state):
    """The exact command that reproduces this one hop."""
    bits = ["dig"]
    if state.get("family") == 6:
        bits.append("-6")
    else:
        bits.append("-4")
    if not state.get("mode") == "recursive":
        bits.append("+norecurse")
    if state.get("do"):
        bits.append("+dnssec")
    if state.get("cd"):
        bits.append("+cd")
    if state.get("tcp"):
        bits.append("+tcp")
    if state.get("bufsize") and state["bufsize"] != 4096:
        bits.append("+bufsize=%d" % state["bufsize"])
    bits.append("@%s" % server["ip"])
    bits.append(state["target"].rstrip(".") or ".")
    bits.append(state["qtype"])
    return " ".join(bits)


def _flags_text(msg):
    return " ".join(name for name, bit in FLAG_ORDER if msg.flags & bit)


def _pad(name):
    """dig pads the owner name to the next 8 column tab stop, minimum one tab."""
    n = len(name)
    stops = (n // 8) + 1
    return name + "\t" * max(1, 4 - stops + 1)


def _section(title, rrsets, comment=False):
    if not rrsets:
        return []
    out = [";; %s SECTION:" % title]
    for rrset in rrsets:
        for rd in rrset:
            out.append("%s%d\t%s\t%s\t%s" % (
                _pad(rrset.name.to_text()),
                rrset.ttl,
                dns.rdataclass.to_text(rrset.rdclass),
                dns.rdatatype.to_text(rrset.rdtype),
                rd.to_text(),
            ))
    out.append("")
    return out


def dig_text(reply, state, server):
    msg = reply.message
    lines = []
    lines.append("; <<>> DiG %s <<>> %s" % (DIG_VERSION, _argline(server, state)))
    lines.append(";; global options: +cmd")
    lines.append(";; Got answer:")
    lines.append(";; ->>HEADER<<- opcode: %s, status: %s, id: %d" % (
        dns.opcode.to_text(msg.opcode()),
        dns.rcode.to_text(msg.rcode()),
        msg.id,
    ))
    lines.append(";; flags: %s; QUERY: %d, ANSWER: %d, AUTHORITY: %d, ADDITIONAL: %d" % (
        _flags_text(msg),
        len(msg.question), len(msg.answer), len(msg.authority),
        sum(len(rs) for rs in msg.additional),
    ))
    lines.append("")

    opt = msg.opt
    if opt is not None:
        lines.append(";; OPT PSEUDOSECTION:")
        lines.append("; EDNS: version: %d, flags:%s; udp: %d" % (
            msg.edns,
            " do" if msg.ednsflags & dns.flags.DO else "",
            msg.payload,
        ))

    if msg.question:
        lines.append(";; QUESTION SECTION:")
        for q in msg.question:
            lines.append(";%s\t\t%s\t%s" % (
                q.name.to_text(),
                dns.rdataclass.to_text(q.rdclass),
                dns.rdatatype.to_text(q.rdtype),
            ))
        lines.append("")

    lines += _section("ANSWER", msg.answer)
    lines += _section("AUTHORITY", msg.authority)
    # dig does not print the OPT record in the additional section as an RR.
    extra = [rs for rs in msg.additional if rs.rdtype != dns.rdatatype.OPT]
    lines += _section("ADDITIONAL", extra)

    lines.append(";; Query time: %d msec" % reply.elapsed_ms)
    label = server.get("name") or server["ip"]
    lines.append(";; SERVER: %s#53(%s) (%s)" % (
        server["ip"], label.rstrip(".") or server["ip"],
        reply.transport.upper().replace("UDP+TCP", "TCP"),
    ))
    lines.append(";; MSG SIZE  rcvd: %d" % reply.size)

    if reply.transport == "udp+tcp":
        lines.insert(2, ";; Truncated, retrying in TCP mode.")

    return "\n".join(lines)


def _argline(server, state):
    bits = []
    if state.get("family") == 6:
        bits.append("-6")
    else:
        bits.append("-4")
    if state.get("mode") != "recursive":
        bits.append("+norecurse")
    if state.get("do"):
        bits.append("+dnssec")
    bits.append("@%s" % server["ip"])
    bits.append(state["target"].rstrip(".") or ".")
    bits.append(state["qtype"])
    return " ".join(bits)


def failure_text(server, state, exc, timeout):
    """A timeout prints no header at all, which is what real dig does."""
    label = server.get("name") or server["ip"]
    if exc.kind == "timeout":
        return "\n".join([
            "; <<>> DiG %s <<>> %s" % (DIG_VERSION, _argline(server, state)),
            ";; global options: +cmd",
            ";; communications error to %s#53: timed out" % server["ip"],
            ";; communications error to %s#53: timed out" % server["ip"],
            ";; communications error to %s#53: timed out" % server["ip"],
            "",
            ";; no servers could be reached",
            "",
            ";; (%s did not answer within %.0f seconds)" % (
                label.rstrip("."), timeout),
        ])
    return "\n".join([
        "; <<>> DiG %s <<>> %s" % (DIG_VERSION, _argline(server, state)),
        ";; global options: +cmd",
        ";; communications error to %s#53: %s" % (server["ip"], exc.detail),
        "",
        ";; no servers could be reached",
    ])


def cache_text(state, hit):
    """What dig prints when your resolver answers from cache: an ordinary
    answer with a query time of nothing, and a TTL already counting down."""
    lines = [
        "; <<>> DiG %s <<>> %s" % (DIG_VERSION,
                                   state["target"].rstrip(".") + " "
                                   + state["qtype"]),
        ";; global options: +cmd",
        ";; Got answer:",
        ";; ->>HEADER<<- opcode: QUERY, status: NOERROR, id: 0",
        ";; flags: qr rd ra; QUERY: 1, ANSWER: %d, AUTHORITY: 0, ADDITIONAL: 0"
        % len(hit["records"]),
        "",
        ";; ANSWER SECTION:",
    ]
    for r in hit["records"]:
        lines.append("%s%d\t%s\t%s\t%s" % (
            _pad(r["name"]), r["ttl"], r["class"], r["type"], r["data"]))
    lines += [
        "",
        ";; Query time: 0 msec",
        ";; SERVER: the resolver's cache (no packet sent)",
        ";; (%d seconds of this answer's life remain)" % hit["ttl_left"],
    ]
    return "\n".join(lines)
