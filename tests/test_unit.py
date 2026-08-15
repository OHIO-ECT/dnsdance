"""Offline tests. No network, no server. These are the ones to keep green."""

import time

import dns.message
import dns.rdatatype
import pytest

from app import cmd, fmt, guard, walk


class FakeReply(object):
    def __init__(self, msg):
        self.message = msg
        self.elapsed_ms = 12
        self.size = 100
        self.transport = "udp"
        self.server_ip = "198.41.0.4"
        self.sent_size = 40


def wire(text_msg):
    """Build a response message from zone-ish text, the way a server would."""
    return dns.message.from_text(text_msg)


# ---- ancestry and rows -------------------------------------------------


def test_ancestry_is_root_first():
    assert walk.ancestry("www.ohio.edu") == [
        ".", "edu.", "ohio.edu.", "www.ohio.edu."
    ]


def test_ancestry_of_root():
    assert walk.ancestry(".") == ["."]


def test_root_servers_family():
    v4 = walk.root_servers(4)
    v6 = walk.root_servers(6)
    assert len(v4) == 13 and len(v6) == 13
    assert all(":" not in s["ip"] for s in v4)
    assert all(":" in s["ip"] for s in v6)


# ---- classification ----------------------------------------------------


REFERRAL = """id 1
opcode QUERY
rcode NOERROR
flags QR
;QUESTION
www.ohio.edu. IN A
;AUTHORITY
edu. 172800 IN NS a.edu-servers.net.
edu. 172800 IN NS b.edu-servers.net.
;ADDITIONAL
a.edu-servers.net. 172800 IN A 192.5.6.30
"""

NO_GLUE = """id 2
opcode QUERY
rcode NOERROR
flags QR
;QUESTION
www.ohio.edu. IN A
;AUTHORITY
ohio.edu. 172800 IN NS ns4.oar.net.
"""

ANSWER = """id 3
opcode QUERY
rcode NOERROR
flags QR AA
;QUESTION
www.ohio.edu. IN A
;ANSWER
www.ohio.edu. 300 IN A 192.0.2.1
"""

CNAME_ONLY = """id 4
opcode QUERY
rcode NOERROR
flags QR AA
;QUESTION
www.ohio.edu. IN A
;ANSWER
www.ohio.edu. 900 IN CNAME j.sni.global.fastly.net.
"""

CNAME_COMPLETE = """id 5
opcode QUERY
rcode NOERROR
flags QR AA RD RA
;QUESTION
www.ohio.edu. IN A
;ANSWER
www.ohio.edu. 60 IN CNAME j.sni.global.fastly.net.
j.sni.global.fastly.net. 56 IN A 146.75.78.132
"""

NODATA = """id 6
opcode QUERY
rcode NOERROR
flags QR AA
;QUESTION
ohio.edu. IN DS
;AUTHORITY
edu. 900 IN SOA a.edu-servers.net. n.verisign.com. 1 1 1 1 1
"""

NXDOMAIN = """id 7
opcode QUERY
rcode NXDOMAIN
flags QR AA
;QUESTION
nope.ohio.edu. IN A
;AUTHORITY
ohio.edu. 900 IN SOA ns4.oar.net. n.oar.net. 1 1 1 1 1
"""


def test_referral_with_glue():
    info = walk.classify(FakeReply(wire(REFERRAL)), "www.ohio.edu.", "A")
    assert info["kind"] == "referral"
    assert info["child"] == "edu."
    assert len(info["ns"]) == 2
    assert info["glue"]["a.edu-servers.net."] == ["192.5.6.30"]


def test_referral_without_glue():
    info = walk.classify(FakeReply(wire(NO_GLUE)), "www.ohio.edu.", "A")
    assert info["kind"] == "referral"
    assert info["child"] == "ohio.edu."
    assert info["glue"] == {}


def test_plain_answer():
    info = walk.classify(FakeReply(wire(ANSWER)), "www.ohio.edu.", "A")
    assert info["kind"] == "answer"
    assert info["via_cname"] is False


def test_cname_that_stops_short_is_a_chase():
    info = walk.classify(FakeReply(wire(CNAME_ONLY)), "www.ohio.edu.", "A")
    assert info["kind"] == "cname"
    assert info["cname"] == "j.sni.global.fastly.net."


def test_cname_completed_in_one_message_is_an_answer():
    """A resolver returns the alias and the target's record together. That is a
    finished answer, not something to chase, and getting this wrong sent the
    walk back to the root for a name that had already been resolved."""
    info = walk.classify(FakeReply(wire(CNAME_COMPLETE)), "www.ohio.edu.", "A")
    assert info["kind"] == "answer"
    assert info["via_cname"] is True
    assert info["cname"] == "j.sni.global.fastly.net."


def test_nodata_is_not_nxdomain():
    info = walk.classify(FakeReply(wire(NODATA)), "ohio.edu.", "DS")
    assert info["kind"] == "nodata"
    assert info["soa_zone"] == "edu."


def test_nxdomain():
    info = walk.classify(FakeReply(wire(NXDOMAIN)), "nope.ohio.edu.", "A")
    assert info["kind"] == "nxdomain"


def test_classify_does_not_set_a_zone_key():
    """The hop's zone is the zone of the server asked, and step() restores it
    after merging. classify must not own that name."""
    info = walk.classify(FakeReply(wire(REFERRAL)), "www.ohio.edu.", "A")
    assert "zone" not in info
    assert "soa_zone" in info


# ---- glue selection ----------------------------------------------------


def test_glue_for_family_filters_v6():
    info = {
        "ns": ["a.example."],
        "glue": {"a.example.": ["192.0.2.1", "2001:db8::1"]},
    }
    v4 = walk._glue_for(info, 4)
    v6 = walk._glue_for(info, 6)
    assert [g["ip"] for g in v4] == ["192.0.2.1"]
    assert [g["ip"] for g in v6] == ["2001:db8::1"]


# ---- state machine -----------------------------------------------------


def test_chain_ids_are_never_reused():
    """A detour opens a chain and resuming restores the old id. Allocating from
    a counter that only goes up stops a later alias colliding with it."""
    state = walk.start("www.ohio.edu", "A")
    info = walk.classify(FakeReply(wire(NO_GLUE)), "www.ohio.edu.", "A")
    extras = walk._advance(state, info)
    assert extras["opens_chain"]["index"] == 1
    assert state["chain"] == 1

    done = walk.classify(FakeReply(wire(
        "id 9\nopcode QUERY\nrcode NOERROR\nflags QR AA\n;QUESTION\n"
        "ns4.oar.net. IN A\n;ANSWER\nns4.oar.net. 86400 IN A 199.18.199.2\n"
    )), "ns4.oar.net.", "A")
    state["target"] = "ns4.oar.net."
    state["qtype"] = "A"
    walk._advance(state, done)
    assert state["chain"] == 0

    cn = walk.classify(FakeReply(wire(CNAME_ONLY)), "www.ohio.edu.", "A")
    state["target"] = "www.ohio.edu."
    extras = walk._advance(state, cn)
    assert extras["opens_chain"]["index"] == 2


def test_recursive_mode_never_chases_a_cname():
    """The resolver already chased it. Restarting at the root invents work
    nobody did."""
    state = walk.start("www.ohio.edu", "A", mode="recursive",
                       resolver="8.8.8.8")
    info = walk.classify(FakeReply(wire(CNAME_ONLY)), "www.ohio.edu.", "A")
    walk._advance(state, info)
    assert state["done"] is True
    assert state["zone"] == "resolver"


def test_failure_stays_at_the_same_level():
    state = walk.start("www.ohio.edu", "A")
    before = state["zone"]
    walk._advance(state, {"kind": "refused"})
    assert state["zone"] == before
    assert state["done"] is False


# ---- guard -------------------------------------------------------------


def test_name_with_spaces_is_refused():
    """dnspython escapes a space into \\032 and sends it as a real query, so the
    characters have to be checked before it gets the chance."""
    with pytest.raises(guard.Denied):
        guard.check_name("not a name!!")


def test_underscore_names_are_allowed():
    assert guard.check_name("_dmarc.ohio.edu") == "_dmarc.ohio.edu."


def test_overlong_label_refused():
    with pytest.raises(guard.Denied):
        guard.check_name("a" * 64 + ".ohio.edu")


def test_overlong_name_refused():
    with pytest.raises(guard.Denied):
        guard.check_name(("a." * 130) + "edu")


@pytest.mark.parametrize("ip", [
    "192.168.1.1", "10.0.0.1", "172.16.0.1", "127.0.0.1",
    "169.254.1.1", "100.64.0.1", "224.0.0.1", "::1", "fe80::1",
])
def test_private_targets_refused(ip):
    with pytest.raises(guard.Denied):
        guard.check_target(ip)


def test_local_stub_allowed_on_purpose():
    assert guard.check_target("127.0.0.53") == "127.0.0.53"


def test_public_target_allowed():
    assert guard.check_target("198.41.0.4") == "198.41.0.4"


def test_hostname_as_target_refused():
    with pytest.raises(guard.Denied):
        guard.check_target("a.root-servers.net")


def test_timeout_is_clamped():
    assert guard.check_timeout(900) == guard.TIMEOUT_MAX
    assert guard.check_timeout(-5) == 0.1
    assert guard.check_timeout("nonsense") == guard.TIMEOUT


def test_bucket_refills():
    b = guard.Bucket(rate=10, burst=2)
    assert b.take() and b.take()
    assert not b.take()
    b.stamp -= 1.0  # pretend a second went by
    assert b.take()


# ---- command parsing ---------------------------------------------------


def test_parse_plain_dig():
    r = cmd.parse("dig www.ohio.edu")
    assert r["qname"] == "www.ohio.edu"
    assert r["qtype"] == "A"
    assert r["rd"] is True


def test_parse_server_and_flags():
    r = cmd.parse("dig -4 +norecurse +dnssec @198.41.0.4 ohio.edu NS")
    assert r["server"] == "198.41.0.4"
    assert r["qname"] == "ohio.edu"
    assert r["qtype"] == "NS"
    assert r["rd"] is False
    assert r["do"] is True
    assert r["family"] == 4


def test_parse_bufsize():
    assert cmd.parse("dig +bufsize=512 ohio.edu")["bufsize"] == 512


def test_parse_rejects_unknown_option():
    with pytest.raises(cmd.ParseError):
        cmd.parse("dig +nonsense ohio.edu")


def test_parse_rejects_unknown_verb():
    with pytest.raises(cmd.ParseError):
        cmd.parse("rm -rf /")


def test_parse_requires_a_name():
    with pytest.raises(cmd.ParseError):
        cmd.parse("dig +trace")


def test_host_is_short_form():
    assert cmd.parse("host ohio.edu")["short"] is True


# ---- dig formatting ----------------------------------------------------


def test_dig_text_looks_like_dig():
    state = walk.start("www.ohio.edu", "A")
    server = {"name": "a.root-servers.net.", "ip": "198.41.0.4"}
    text = fmt.dig_text(FakeReply(wire(REFERRAL)), state, server)
    assert ";; ->>HEADER<<- opcode: QUERY, status: NOERROR" in text
    assert ";; flags: qr;" in text
    assert ";; AUTHORITY SECTION:" in text
    assert ";; Query time: 12 msec" in text
    assert ";; SERVER: 198.41.0.4#53(a.root-servers.net) (UDP)" in text
    assert ";; MSG SIZE  rcvd: 100" in text


def test_command_is_reproducible():
    state = walk.start("www.ohio.edu", "A", do=True)
    server = {"name": "a.root-servers.net.", "ip": "198.41.0.4"}
    assert fmt.command(server, state) == (
        "dig -4 +norecurse +dnssec @198.41.0.4 www.ohio.edu A"
    )


def test_timeout_prints_no_header():
    state = walk.start("www.ohio.edu", "A")
    server = {"name": "a.root-servers.net.", "ip": "198.41.0.4"}
    exc = type("E", (), {"kind": "timeout", "detail": "x"})()
    text = fmt.failure_text(server, state, exc, 2.0)
    assert "->>HEADER<<-" not in text
    assert "no servers could be reached" in text


# ---- client identification ---------------------------------------------


class FakeRequest(object):
    def __init__(self, headers, peer="127.0.0.1"):
        self.headers = headers
        self.client = type("C", (), {"host": peer})()


def test_forged_forwarded_for_cannot_bypass_the_per_client_limit():
    """nginx appends the peer with $proxy_add_x_forwarded_for, so a client that
    sends its own header controls every entry but the last. Reading the first
    would let anyone rotate a header past the per client bucket."""
    req = FakeRequest({"x-forwarded-for": "1.2.3.4, 203.0.113.9"})
    assert guard.client_of(req) == "203.0.113.9"


def test_single_forwarded_for_is_the_client():
    req = FakeRequest({"x-forwarded-for": "203.0.113.9"})
    assert guard.client_of(req) == "203.0.113.9"


def test_no_forwarded_for_falls_back_to_the_peer():
    req = FakeRequest({}, peer="198.51.100.7")
    assert guard.client_of(req) == "198.51.100.7"


# ---- reverse lookups ---------------------------------------------------


def test_reverse_of_ipv4():
    assert walk.reverse_of("8.8.8.8") == "8.8.8.8.in-addr.arpa."


def test_reverse_of_ipv6():
    assert walk.reverse_of("2001:4860:4860::8888").endswith(".ip6.arpa.")


def test_reverse_of_a_name_is_not_a_reverse():
    assert walk.reverse_of("www.ohio.edu") is None
    assert walk.reverse_of("") is None


def test_dig_minus_x_becomes_a_ptr_walk():
    r = cmd.parse("dig -x 8.8.8.8")
    assert r["qname"] == "8.8.8.8.in-addr.arpa."
    assert r["qtype"] == "PTR"


def test_a_bare_address_is_a_reverse_walk_too():
    r = cmd.parse("dig 8.8.8.8")
    assert r["qname"] == "8.8.8.8.in-addr.arpa."
    assert r["qtype"] == "PTR"


def test_dig_minus_x_needs_an_address():
    with pytest.raises(cmd.ParseError):
        cmd.parse("dig -x www.ohio.edu")


# ---- preferring a nameserver -------------------------------------------


SET = [{"name": "a.", "ip": "192.0.2.1"},
       {"name": "b.", "ip": "192.0.2.2"},
       {"name": "c.", "ip": "192.0.2.3"}]


def test_pick_takes_the_first_untried_by_default():
    assert walk._pick(SET, [])["ip"] == "192.0.2.1"
    assert walk._pick(SET, ["192.0.2.1"])["ip"] == "192.0.2.2"


def test_pick_honours_a_preference():
    assert walk._pick(SET, [], "192.0.2.3")["ip"] == "192.0.2.3"


def test_pick_ignores_a_preference_not_on_offer():
    """The browser may name a server; it may not invent one."""
    assert walk._pick(SET, [], "198.51.100.9")["ip"] == "192.0.2.1"


def test_pick_ignores_a_preference_already_tried():
    assert walk._pick(SET, ["192.0.2.3"], "192.0.2.3")["ip"] == "192.0.2.1"


# ---- the resolver's cache ----------------------------------------------


def _entry(records, ttl, age=0):
    return {"records": records, "at": time.time() - age, "ttl": ttl}


def test_cache_hit_and_expiry():
    c = walk.new_cache()
    now = time.time()
    c["answers"]["a.example.|A"] = _entry(
        [{"name": "a.example.", "ttl": 60, "class": "IN", "type": "A",
          "data": "192.0.2.1"}], 60)
    hit = walk.cache_get(c, "a.example.", "A", now)
    assert hit and hit["ttl_left"] <= 60
    assert walk.cache_get(c, "a.example.", "A", now + 61) is None, \
        "an entry past its TTL is not a hit"


def test_cache_follows_an_alias_to_a_cached_target():
    """The case the lecture actually hits: www.ohio.edu is a CNAME, so a
    resolver holding both the alias and the target can answer neither."""
    c = walk.new_cache()
    now = time.time()
    c["cnames"]["www.example.'"[:-1]] = None
    c["cnames"]["www.example."] = {
        "target": "cdn.example.", "at": now, "ttl": 300,
        "records": [{"name": "www.example.", "ttl": 300, "class": "IN",
                     "type": "CNAME", "data": "cdn.example."}]}
    c["answers"]["cdn.example.|A"] = _entry(
        [{"name": "cdn.example.", "ttl": 60, "class": "IN", "type": "A",
          "data": "192.0.2.9"}], 60)
    hit = walk.cache_get(c, "www.example.", "A", now)
    assert hit is not None
    assert hit["via"] == ["cdn.example."]
    assert len(hit["records"]) == 2, "the alias and the address both come back"
    assert hit["ttl_left"] <= 60, "the shortest life in the chain governs"


def test_cache_start_finds_the_deepest_live_delegation():
    """The half of caching that survives when the answer does not."""
    c = walk.new_cache()
    now = time.time()
    c["delegations"]["edu."] = {
        "servers": [{"name": "a.", "ip": "192.0.2.1"}], "at": now, "ttl": 172800}
    c["delegations"]["ohio.edu."] = {
        "servers": [{"name": "b.", "ip": "192.0.2.2"}], "at": now, "ttl": 172800}
    best = walk.cache_start(c, "www.ohio.edu.", 4, now)
    assert best["zone"] == "ohio.edu.", "deepest wins, not first"
    assert walk.cache_start(c, "www.ohio.edu.", 4, now + 172801) is None


def test_cache_start_respects_the_address_family():
    c = walk.new_cache()
    now = time.time()
    c["delegations"]["edu."] = {
        "servers": [{"name": "a.", "ip": "192.0.2.1"}], "at": now, "ttl": 900}
    assert walk.cache_start(c, "x.edu.", 4, now) is not None
    assert walk.cache_start(c, "x.edu.", 6, now) is None


def test_cache_is_bounded():
    c = walk.new_cache()
    for i in range(walk.MAX_CACHE + 20):
        walk._keep(c["answers"], "n%d." % i, _entry([], 60))
    assert len(c["answers"]) == walk.MAX_CACHE
