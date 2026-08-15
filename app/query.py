"""One question, one server, no recursion, no cache.

This is the only place in dnsdance that touches a socket. Everything else builds
on it.

dnspython encodes and parses the message, but the transport is ours. The high
level helpers in dns.asyncquery do not report how many bytes came back, and
"MSG SIZE rcvd" is one of the numbers the lecture actually points at: it is why
the root referral needs EDNS, and why forcing a 512 byte buffer makes the TC bit
appear and the query move to TCP. Owning the socket also gives an honest elapsed
time and an explicit address family, which matters because this host has global
IPv6 and would otherwise reach the root servers over v6 while the slides say
198.41.0.4.
"""

import asyncio
import socket
import struct
import time

import dns.edns
import dns.exception
import dns.message
import dns.name
import dns.rcode
import dns.rdataclass
import dns.rdatatype

DNS_PORT = 53

# A response larger than this is a bug or an attack, not a DNS answer.
MAX_WIRE = 65535


class QueryFailure(Exception):
    """A query that produced no message at all: timeout, refused connection, no route."""

    def __init__(self, kind, detail):
        super().__init__(detail)
        self.kind = kind  # "timeout" or "unreachable"
        self.detail = detail


class Reply(object):
    """A real response, plus the measurements the lecture cares about."""

    def __init__(self, message, elapsed_ms, size, transport, server_ip, sent_size):
        self.message = message
        self.elapsed_ms = elapsed_ms
        self.size = size
        self.transport = transport
        self.server_ip = server_ip
        self.sent_size = sent_size


def build(qname, qtype, rd=False, do=False, cd=False, bufsize=4096):
    """Compose the question. Separate from sending so tests can inspect it."""
    q = dns.message.make_query(
        dns.name.from_text(qname),
        dns.rdatatype.from_text(qtype),
        dns.rdataclass.IN,
        want_dnssec=do,
    )
    q.flags &= ~dns.flags.RD
    if rd:
        q.flags |= dns.flags.RD
    if cd:
        q.flags |= dns.flags.CD
    if bufsize:
        q.use_edns(0, dns.flags.DO if do else 0, payload=bufsize)
    else:
        # No EDNS at all. The classic 512 byte limit, which is how you make a
        # root referral truncate on demand.
        q.use_edns(None)
    return q


async def _udp(wire, ip, family, timeout):
    loop = asyncio.get_running_loop()
    sock = socket.socket(family, socket.SOCK_DGRAM)
    try:
        sock.setblocking(False)
        # A connected UDP socket makes the kernel drop replies from anywhere
        # other than the server we asked, which is the off path spoofing check
        # a resolver would do itself.
        await asyncio.wait_for(loop.sock_connect(sock, (ip, DNS_PORT)), timeout)
        await loop.sock_sendall(sock, wire)
        data = await asyncio.wait_for(loop.sock_recv(sock, MAX_WIRE), timeout)
        return data
    finally:
        sock.close()


async def _tcp(wire, ip, family, timeout):
    fut = asyncio.open_connection(host=ip, port=DNS_PORT, family=family)
    reader, writer = await asyncio.wait_for(fut, timeout)
    try:
        writer.write(struct.pack("!H", len(wire)) + wire)
        await writer.drain()
        head = await asyncio.wait_for(reader.readexactly(2), timeout)
        (n,) = struct.unpack("!H", head)
        return await asyncio.wait_for(reader.readexactly(n), timeout)
    finally:
        writer.close()
        try:
            await writer.wait_closed()
        except Exception:
            pass


async def ask(ip, qname, qtype, rd=False, do=False, cd=False, tcp=False,
              timeout=2.0, bufsize=4096):
    """Send one query and return a Reply.

    Falls back to TCP when the answer comes back truncated, which is what a real
    resolver does and what dig prints as ";; Truncated, retrying in TCP mode".
    """
    family = socket.AF_INET6 if ":" in ip else socket.AF_INET
    q = build(qname, qtype, rd=rd, do=do, cd=cd, bufsize=bufsize)
    wire = q.to_wire()

    started = time.perf_counter()
    transport = "tcp" if tcp else "udp"
    try:
        if tcp:
            data = await _tcp(wire, ip, family, timeout)
        else:
            data = await _udp(wire, ip, family, timeout)
    except asyncio.TimeoutError:
        raise QueryFailure("timeout", "no response in %.1f seconds" % timeout)
    except (OSError, asyncio.IncompleteReadError) as exc:
        raise QueryFailure("unreachable", str(exc) or exc.__class__.__name__)

    try:
        msg = dns.message.from_wire(data, raise_on_truncation=False)
    except dns.exception.DNSException as exc:
        raise QueryFailure("unreachable", "malformed response: %s" % exc)

    size = len(data)

    # Truncated over UDP means retry over TCP. The first response still counted
    # as a real hop, so the caller sees the retry in the transport field.
    if not tcp and (msg.flags & dns.flags.TC):
        try:
            data = await _tcp(wire, ip, family, timeout)
            msg = dns.message.from_wire(data, raise_on_truncation=False)
            size = len(data)
            transport = "udp+tcp"
        except (asyncio.TimeoutError, OSError, asyncio.IncompleteReadError,
                dns.exception.DNSException):
            # Keep the truncated UDP answer. Showing a half answer with the TC
            # bit set teaches more than an error does.
            pass

    elapsed_ms = int(round((time.perf_counter() - started) * 1000))
    return Reply(msg, elapsed_ms, size, transport, ip, len(wire))
