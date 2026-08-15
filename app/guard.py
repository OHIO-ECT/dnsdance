"""Rate limits and target validation.

The limit that matters is on queries per second leaving this host. dnsdance is a
public URL that sends DNS on request, so without a ceiling it is a free query
source for anyone who finds it.

Module level buckets are safe here only because the service runs a single
uvicorn worker on purpose. If that ever becomes two, this state is wrong and the
host wide limit silently doubles. The unit file and the README both say so.
"""

import ipaddress
import os
import time

import dns.name


def _num(key, default, cast=float):
    try:
        return cast(os.environ.get(key, default))
    except (TypeError, ValueError):
        return cast(default)


QPS = _num("DNSDANCE_QPS", 20)
BURST = _num("DNSDANCE_BURST", 40)
CLIENT_QPS = _num("DNSDANCE_CLIENT_QPS", 5)
CLIENT_BURST = _num("DNSDANCE_CLIENT_BURST", 10)
TIMEOUT = _num("DNSDANCE_TIMEOUT", 2.0)
TIMEOUT_MAX = _num("DNSDANCE_TIMEOUT_MAX", 5.0)
ALLOW_PRIVATE = os.environ.get("DNSDANCE_ALLOW_PRIVATE", "0") == "1"

MAX_QNAME = 253
MAX_LABELS = 127

# Underscore is in here because _dmarc, _sip and friends are real names people
# will want to look up in a lecture about DNS.
NAME_CHARS = set("abcdefghijklmnopqrstuvwxyz"
                 "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
                 "0123456789-._*")

# The local stub is a deliberate exception to the private address rule. Asking
# 127.0.0.53 what it has cached is a good demo and it cannot reach anything the
# tool could not reach anyway.
PRIVATE_ALLOWED = {"127.0.0.53", "127.0.0.54"}

# Ranges ipaddress does not report as private but which have no business being
# a query target from here. CGNAT is the one that matters: it is carrier space,
# not the public internet.
EXTRA_BLOCKED = [
    ipaddress.ip_network("100.64.0.0/10"),     # CGNAT, RFC 6598
    ipaddress.ip_network("192.0.0.0/24"),      # IETF protocol assignments
    ipaddress.ip_network("198.18.0.0/15"),     # benchmarking
    ipaddress.ip_network("64:ff9b::/96"),      # NAT64
]


class Denied(Exception):
    def __init__(self, status, detail):
        super().__init__(detail)
        self.status = status
        self.detail = detail


class Bucket(object):
    """Plain token bucket. Refills continuously, never blocks, just says no."""

    def __init__(self, rate, burst):
        self.rate = float(rate)
        self.burst = float(burst)
        self.tokens = float(burst)
        self.stamp = time.monotonic()

    def take(self, n=1):
        now = time.monotonic()
        self.tokens = min(self.burst, self.tokens + (now - self.stamp) * self.rate)
        self.stamp = now
        if self.tokens < n:
            return False
        self.tokens -= n
        return True


_host = Bucket(QPS, BURST)
_clients = {}
_clients_stamp = time.monotonic()


def _client_bucket(ip):
    global _clients_stamp
    now = time.monotonic()
    # Drop idle clients now and then so the map cannot grow without bound.
    if now - _clients_stamp > 300:
        cutoff = now - 300
        for key in [k for k, b in _clients.items() if b.stamp < cutoff]:
            del _clients[key]
        _clients_stamp = now
    if ip not in _clients:
        _clients[ip] = Bucket(CLIENT_QPS, CLIENT_BURST)
    return _clients[ip]


def spend(client_ip, n=1):
    """Charge one outbound query. Raises Denied with 429 when over budget."""
    if not _client_bucket(client_ip).take(n):
        raise Denied(429, "You are querying faster than %d per second. "
                          "Slow down and try again." % int(CLIENT_QPS))
    if not _host.take(n):
        raise Denied(429, "This server is at its limit of %d DNS queries per "
                          "second. Try again in a moment." % int(QPS))


def client_of(request):
    """The real client address, for the per client rate limit.

    Take the LAST entry, not the first. nginx sets X-Forwarded-For with
    $proxy_add_x_forwarded_for, which appends the peer address to whatever the
    client already sent. A client that sends its own X-Forwarded-For therefore
    controls every entry except the final one, so reading the first entry lets
    anyone rotate a header and walk straight past the per client bucket.

    There is exactly one proxy in front of this, so the last entry is it.
    """
    fwd = request.headers.get("x-forwarded-for", "")
    if fwd:
        parts = [p.strip() for p in fwd.split(",") if p.strip()]
        if parts:
            return parts[-1]
    return request.client.host if request.client else "unknown"


def check_name(qname):
    if not qname or len(qname) > MAX_QNAME:
        raise Denied(400, "A DNS name is at most %d characters." % MAX_QNAME)
    # dnspython will happily accept "not a name" by escaping the spaces into
    # \032, which then goes out on the wire as a real query for a real junk
    # name. Check the characters before it gets that chance.
    if not all(c in NAME_CHARS for c in qname):
        raise Denied(400, "A DNS name holds letters, digits, hyphens and dots. "
                          "Check what you typed.")
    try:
        n = dns.name.from_text(qname)
    except Exception:
        raise Denied(400, "That is not a valid DNS name.")
    if len(n.labels) > MAX_LABELS:
        raise Denied(400, "That name has too many labels.")
    for label in n.labels:
        if len(label) > 63:
            raise Denied(400, "One of those labels is longer than 63 "
                              "characters, which DNS does not allow.")
    return n.to_text()


def check_target(ip):
    """Refuse to aim the tool at private address space.

    Without this, a public URL on an ohio.edu address becomes a probe into the
    internal network. 127.0.0.53 is allowed on purpose.
    """
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        raise Denied(400, "That is not an IP address. Give a nameserver address "
                          "rather than a name.")
    if ALLOW_PRIVATE or ip in PRIVATE_ALLOWED:
        return ip
    if (addr.is_private or addr.is_loopback or addr.is_link_local
            or addr.is_multicast or addr.is_reserved or addr.is_unspecified):
        raise Denied(403, "dnsdance does not query private address space. "
                          "Point it at a public nameserver.")
    for net in EXTRA_BLOCKED:
        if addr.version == net.version and addr in net:
            raise Denied(403, "dnsdance does not query reserved address space. "
                              "Point it at a public nameserver.")
    return ip


def check_timeout(value):
    try:
        t = float(value)
    except (TypeError, ValueError):
        return TIMEOUT
    return max(0.1, min(t, TIMEOUT_MAX))
