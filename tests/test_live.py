"""Live tests against the real hierarchy.

These assert facts about the actual internet, so they fail if a zone changes.
That is the intent: if one starts failing, check whether the delegation really
moved before assuming the code broke.

  .venv/bin/python -m pytest tests/test_live.py -q
"""

import pytest

from app import walk

pytestmark = pytest.mark.asyncio


async def run(qname, qtype="A", limit=16, **kw):
    state = walk.start(qname, qtype, **kw)
    hops = []
    while not state.get("done") and len(hops) < limit:
        hop, state = await walk.step(state, timeout=4.0)
        if hop is None:
            break
        hops.append(hop)
    return hops, state


async def test_root_returns_a_referral_not_an_answer():
    hops, _ = await run("www.ohio.edu", limit=1)
    hop = hops[0]
    assert hop["kind"] == "referral"
    assert hop["zone"] == "."
    assert hop["child"] == "edu."
    assert hop["answer"] == [], "a referral has an empty answer section"
    assert hop["flags"]["aa"] is False, "a referral is not authoritative"
    assert len(hop["ns"]) == 13
    assert len(hop["glue"]) == 13, "the root supplies glue for edu"


async def test_edu_delegates_ohio_edu_with_no_glue():
    """The lesson this whole tool is built around. edu names ns4.oar.net for
    ohio.edu and supplies no address, because oar.net is out of bailiwick."""
    hops, _ = await run("www.ohio.edu", limit=2)
    hop = hops[1]
    assert hop["kind"] == "referral"
    assert hop["zone"] == "edu."
    assert hop["child"] == "ohio.edu."
    assert hop["glue"] == {}, "edu must not supply glue for ohio.edu"
    assert all(n.endswith(".oar.net.") for n in hop["ns"])


async def test_the_glue_detour_happens_and_resumes():
    hops, state = await run("www.ohio.edu")
    detours = [h for h in hops if h["sub"]]
    assert detours, "the missing glue must force a nameserver lookup"
    assert detours[0]["zone"] == ".", "the detour restarts at the root"
    resumed = [h for h in hops if h.get("resumes_chain")]
    assert resumed, "the detour must hand an address back and resume"
    assert state["done"] is True


async def test_www_ohio_edu_is_a_cname_across_a_zone():
    hops, _ = await run("www.ohio.edu")
    cnames = [h for h in hops if h["kind"] == "cname"]
    assert cnames, "www.ohio.edu is an alias"
    hop = cnames[0]
    assert hop["flags"]["aa"] is True
    assert hop["zone"] == "ohio.edu."
    assert hop["cname"].endswith("fastly.net.")
    assert hop.get("opens_chain"), "crossing a zone starts a new chain"


async def test_the_whole_walk_finishes_with_an_address():
    hops, state = await run("www.ohio.edu")
    assert state["done"] is True
    assert state.get("error") is None
    last = hops[-1]
    assert last["kind"] == "answer"
    assert any(r["type"] == "A" for r in last["answer"])


async def test_cloudflare_is_signed_end_to_end():
    hops, _ = await run("cloudflare.com", do=True)
    assert any(h["dnssec"]["ds"] for h in hops), "a DS must appear at com"
    last = hops[-1]
    assert last["kind"] == "answer"
    assert any(s["covers"] == "A" for s in last["dnssec"]["rrsig"]), \
        "the answer must carry an RRSIG"


async def test_ohio_edu_is_provably_unsigned():
    """edu returns NSEC3 rather than a DS: a signed proof of absence."""
    hops, _ = await run("ohio.edu", "DS", do=True)
    last = hops[-1]
    assert last["dnssec"]["nsec"], "edu must prove there is no DS"
    assert last["dnssec"]["state"] == "proven-unsigned"


async def test_nxdomain_arrives_authoritative():
    hops, state = await run("nosuchname.ohio.edu")
    last = hops[-1]
    assert last["kind"] == "nxdomain"
    assert last["flags"]["aa"] is True, "NXDOMAIN is an answer, not a failure"
    assert state["done"] is True


async def test_recursive_mode_is_exactly_one_query():
    hops, state = await run("www.ohio.edu", mode="recursive",
                            resolver="8.8.8.8")
    assert len(hops) == 1, "recursive mode asks once and is finished"
    assert hops[0]["flags"]["rd"] is True
    assert hops[0]["flags"]["ra"] is True
    assert state["done"] is True


async def test_recursive_resolves_the_alias_for_us():
    """The contrast that makes the lecture work: the resolver hands back the
    alias and the address together, in one message."""
    hops, _ = await run("www.ohio.edu", mode="recursive", resolver="8.8.8.8")
    hop = hops[0]
    assert hop["kind"] == "answer"
    assert hop["via_cname"] is True
    assert any(r["type"] == "A" for r in hop["answer"])


async def test_iterative_costs_far_more_than_recursive():
    it, _ = await run("www.ohio.edu")
    rec, _ = await run("www.ohio.edu", mode="recursive", resolver="8.8.8.8")
    assert len(it) > len(rec) * 4


async def test_address_family_is_honoured():
    hops, _ = await run("ohio.edu", "NS", family=6, limit=1)
    assert ":" in hops[0]["server"]["ip"], \
        "family 6 must reach the root over IPv6, not fall back to v4"


async def test_truncation_forces_tcp():
    """Shrink the EDNS buffer and the root referral no longer fits, so the TC
    bit comes back and the query is repeated over TCP."""
    state = walk.start("com", "NS", bufsize=0)
    hop, _ = await walk.step(state, timeout=4.0)
    assert hop["transport"] == "udp+tcp", \
        "a 512 byte answer must truncate and retry over TCP"


async def test_every_hop_carries_a_reproducible_command():
    hops, _ = await run("ohio.edu", "NS")
    for hop in hops:
        assert hop["command"].startswith("dig ")
        assert hop["server"]["ip"] in hop["command"]
        assert ";; ->>HEADER<<-" in hop["text"]


async def test_reverse_walk_reaches_in_addr_arpa():
    """An address walks the same tree with the octets written backwards."""
    hops, state = await run("8.8.8.8.in-addr.arpa", "PTR", limit=16)
    assert state["done"] is True
    zones = [h["zone"] for h in hops]
    assert "in-addr.arpa." in zones, "the walk must pass through in-addr.arpa"
    last = hops[-1]
    assert last["kind"] == "answer"
    assert any(r["type"] == "PTR" for r in last["answer"])


async def test_preferring_a_nameserver_actually_asks_it():
    state = walk.start("ohio.edu", "NS")
    wanted = state["servers"][7]
    hop, _ = await walk.step(state, timeout=4.0, prefer=wanted["ip"])
    assert hop["server"]["ip"] == wanted["ip"]
    assert hop["kind"] == "referral", "any root server answers the same way"


async def test_the_walk_works_from_any_of_the_root_servers():
    """The redundancy the referral is asserting, actually checked."""
    for i in (0, 4, 11):
        state = walk.start("ohio.edu", "NS")
        pick = state["servers"][i]
        hop, state = await walk.step(state, timeout=4.0, prefer=pick["ip"])
        assert hop["child"] == "edu.", "%s gave a different answer" % pick["name"]


async def test_a_second_client_pays_nothing():
    """The caching lesson, measured. One resolver, two people, same question."""
    cache = walk.new_cache()
    first, state = await run("www.ohio.edu", cache=cache)
    assert len(first) > 4, "the first client walks the tree"
    assert all(h["kind"] != "cached" for h in first), "nothing to hit yet"

    warm = state["cache"]
    second, state2 = await run("www.ohio.edu", cache=warm, client=2)
    assert len(second) == 1, "the second client asks nobody"
    assert second[0]["kind"] == "cached"
    assert second[0]["bytes"] == 0 and second[0]["elapsed_ms"] == 0
    assert state2["queries"] == 0, "no packet may leave for a cache hit"
    assert second[0]["ttl_left"] > 0


async def test_an_expired_answer_still_leaves_the_delegations_warm():
    """The sharper half. A root referral lives two days and the Fastly answer
    sixty seconds, so the next client re-walks only the bottom of the tree."""
    cache = walk.new_cache()
    first, state = await run("www.ohio.edu", cache=cache)
    warm = state["cache"]

    for entry in list(warm["answers"].values()) + list(warm["cnames"].values()):
        if entry["ttl"] < 3600:
            entry["at"] -= 3600

    later, _ = await run("www.ohio.edu", cache=warm, client=3)
    real = [h for h in later if h["kind"] != "cached"]
    assert len(real) < len(first), "the delegations must still be worth something"
    assert real[0]["zone"] != ".", "a warm resolver does not start at the root"


async def test_a_new_name_under_a_warm_delegation_skips_the_top():
    cache = walk.new_cache()
    _, state = await run("www.ohio.edu", cache=cache)
    hops, _ = await run("ohio.edu", "NS", cache=state["cache"], client=2)
    real = [h for h in hops if h["kind"] != "cached"]
    assert real and real[0]["zone"] != ".", \
        "edu is already known, so the root is not asked again"


async def test_the_chain_of_trust_verifies_a_signed_zone():
    """Not collected and labelled: actually checked, against the root anchor."""
    from app import dnssec
    r = await dnssec.validate_chain("cloudflare.com", "A", timeout=5.0)
    assert r["status"] == dnssec.SECURE
    zones = [l["zone"] for l in r["links"]]
    assert zones[0] == "." and "com." in zones
    assert all(l["state"] == dnssec.SECURE for l in r["links"])


async def test_an_unsigned_zone_is_insecure_not_bogus():
    """ohio.edu has no DS and edu proves it, so the chain stops honestly."""
    from app import dnssec
    r = await dnssec.validate_chain("www.ohio.edu", "A", timeout=5.0)
    assert r["status"] == dnssec.INSECURE
    last = r["links"][-1]
    assert last["zone"] == "ohio.edu."
    assert last["state"] == dnssec.INSECURE


async def test_a_broken_signature_is_bogus():
    """dnssec-failed.org exists to fail, and it must fail here too."""
    from app import dnssec
    r = await dnssec.validate_chain("dnssec-failed.org", "A", timeout=5.0)
    assert r["status"] == dnssec.BOGUS
    assert r["links"][0]["state"] == dnssec.SECURE, "the root still checks out"
    assert any(l["state"] == dnssec.BOGUS for l in r["links"])
