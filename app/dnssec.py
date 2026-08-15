"""Walk the chain of trust and actually check the signatures.

The rest of the tool collects DNSSEC records and labels them. This verifies
them: the root's key against a trust anchor typed into this file, every zone's
key against its parent's DS, and the answer against the key of the zone that
holds it. The verdict at the end is the real one, arrived at the way a
validating resolver arrives at it.

Two things make this simpler than it looks.

Validation does not care who handed you the records. A signature checks out or
it does not, so the DS and DNSKEY sets can come from any resolver rather than
from a second walk down the tree. What matters is asking with checking disabled,
because a validating resolver would otherwise refuse to hand over exactly the
broken data this is here to show.

An unsigned zone is not a failure. The parent proves the absence of a DS with
NSEC or NSEC3, and that proof is itself signed, so "insecure from here down" is
a verdict the chain reaches honestly rather than a hole in it.
"""

import dns.dnssec
import dns.name
import dns.rdataclass
import dns.rdatatype

from . import query, walk

# The IANA root trust anchors. This is the one thing in the whole tool that is
# believed rather than looked up, which is the point worth making out loud: a
# validator has to start from a key it was told out of band.
ANCHORS = [
    (20326, 8, 2,
     "E06D44B80B8F1D39A95C0B0D7C65D08458E880409BBC683457104237C7F8EC8D"),
    (38696, 8, 2,
     "683D2D0ACB8C9B712A1948B27F741219298D0A450D612C483AF444A4C0FB2B16"),
]

SECURE = "secure"
INSECURE = "insecure"
BOGUS = "bogus"


def _rrset(msg, name, rdtype):
    for rrset in msg.answer:
        if rrset.name == name and rrset.rdtype == rdtype:
            return rrset
    return None


def _rrsig(msg, name, covers):
    for rrset in msg.answer:
        if (rrset.name == name and rrset.rdtype == dns.rdatatype.RRSIG
                and rrset.covers == covers):
            return rrset
    return None


def _proof_of_absence(msg):
    """NSEC or NSEC3 in the authority section: the parent saying, with a
    signature, that there is no DS here."""
    for rrset in msg.authority:
        if rrset.rdtype in (dns.rdatatype.NSEC, dns.rdatatype.NSEC3):
            return True
    return False


async def _ask(resolver, name, rdtype, timeout):
    """Checking disabled on purpose: we want the raw records, including the
    broken ones, and we do our own checking."""
    return await query.ask(resolver, name, rdtype, rd=True, do=True, cd=True,
                           timeout=timeout)


async def validate_chain(qname, qtype, resolver="8.8.8.8", timeout=3.0):
    """Every link from the root down, each with its own verdict."""
    links = []
    qname = dns.name.from_text(qname)
    want = dns.rdatatype.from_text(qtype)
    keys = {}
    status = SECURE

    def link(zone, state, detail):
        links.append({"zone": zone, "state": state, "detail": detail})

    # ---- the root, against the anchor typed in above -------------------
    try:
        reply = await _ask(resolver, ".", "DNSKEY", timeout)
        root_keys = _rrset(reply.message, dns.name.root, dns.rdatatype.DNSKEY)
        sig = _rrsig(reply.message, dns.name.root, dns.rdatatype.DNSKEY)
        if not root_keys or not sig:
            link(".", BOGUS, "the root would not give up its keys")
            return {"status": BOGUS, "links": links}

        matched = None
        for key in root_keys:
            if key.flags != 257:
                continue
            ds = dns.dnssec.make_ds(dns.name.root, key, "SHA256")
            for tag, alg, dtype, digest in ANCHORS:
                if (ds.key_tag == tag and ds.algorithm == alg
                        and ds.digest_type == dtype
                        and ds.to_text().split()[-1].upper() == digest):
                    matched = ds.key_tag
                    break
            if matched:
                break
        if not matched:
            link(".", BOGUS,
                 "no root key matched a trust anchor we were told to believe")
            return {"status": BOGUS, "links": links}

        dns.dnssec.validate(root_keys, sig, {dns.name.root: root_keys})
        keys[dns.name.root] = root_keys
        link(".", SECURE,
             "the root key with tag %d matches the anchor, and the key set "
             "signs itself" % matched)
    except dns.dnssec.ValidationFailure as exc:
        link(".", BOGUS, "the root key set does not verify: %s" % exc)
        return {"status": BOGUS, "links": links}
    except Exception as exc:
        link(".", BOGUS, "could not reach the root keys: %s" % exc)
        return {"status": BOGUS, "links": links}

    # ---- down the tree, one delegation at a time -----------------------
    zones = [dns.name.from_text(z) for z in walk.ancestry(qname.to_text())]
    signed_zone = dns.name.root

    for zone in zones[1:]:
        parent = zone.parent()
        if parent not in keys:
            break
        try:
            reply = await _ask(resolver, zone.to_text(), "DS", timeout)
            ds_set = _rrset(reply.message, zone, dns.rdatatype.DS)
            if not ds_set:
                if _proof_of_absence(reply.message):
                    link(zone.to_text(), INSECURE,
                         "%s publishes no DS for this zone and proves it with "
                         "NSEC, so everything below here is unsigned by "
                         "design" % parent.to_text())
                    status = INSECURE
                else:
                    link(zone.to_text(), INSECURE,
                         "no DS and no proof of its absence")
                    status = INSECURE
                break

            ds_sig = _rrsig(reply.message, zone, dns.rdatatype.DS)
            if not ds_sig:
                link(zone.to_text(), BOGUS, "the DS arrived unsigned")
                return {"status": BOGUS, "links": links}
            dns.dnssec.validate(ds_set, ds_sig, {parent: keys[parent]})

            reply = await _ask(resolver, zone.to_text(), "DNSKEY", timeout)
            key_set = _rrset(reply.message, zone, dns.rdatatype.DNSKEY)
            key_sig = _rrsig(reply.message, zone, dns.rdatatype.DNSKEY)
            if not key_set or not key_sig:
                link(zone.to_text(), BOGUS, "the zone would not give up its keys")
                return {"status": BOGUS, "links": links}

            hashed = None
            for key in key_set:
                if key.flags != 257:
                    continue
                for ds in ds_set:
                    made = dns.dnssec.make_ds(
                        zone, key, dns.dnssec.DSDigest(ds.digest_type).name)
                    if made == ds:
                        hashed = ds.key_tag
                        break
                if hashed:
                    break
            if not hashed:
                link(zone.to_text(), BOGUS,
                     "no key in this zone hashes to the DS its parent "
                     "published")
                return {"status": BOGUS, "links": links}

            dns.dnssec.validate(key_set, key_sig, {zone: key_set})
            keys[zone] = key_set
            signed_zone = zone
            link(zone.to_text(), SECURE,
                 "the DS from %s is signed, and key %d in this zone hashes to "
                 "it" % (parent.to_text(), hashed))
        except dns.dnssec.ValidationFailure as exc:
            link(zone.to_text(), BOGUS, "signature check failed: %s" % exc)
            return {"status": BOGUS, "links": links}
        except Exception as exc:
            link(zone.to_text(), BOGUS, "could not check this link: %s" % exc)
            return {"status": BOGUS, "links": links}

    # ---- and finally the answer itself ---------------------------------
    if status == INSECURE:
        return {"status": INSECURE, "links": links,
                "answer": "nothing below an unsigned zone can be verified, "
                          "and that is not the same as being wrong"}

    try:
        reply = await _ask(resolver, qname.to_text(), qtype, timeout)
        answer = _rrset(reply.message, qname, want)
        sig = _rrsig(reply.message, qname, want)
        if not answer:
            link(qname.to_text(), INSECURE, "no %s record to check" % qtype)
            return {"status": INSECURE, "links": links}
        if not sig:
            link(qname.to_text(), BOGUS,
                 "the answer arrived without a signature, inside a signed zone")
            return {"status": BOGUS, "links": links}
        dns.dnssec.validate(answer, sig, {signed_zone: keys[signed_zone]})
        link(qname.to_text(), SECURE,
             "the %s record is signed by %s and the signature checks out"
             % (qtype, signed_zone.to_text()))
    except dns.dnssec.ValidationFailure as exc:
        link(qname.to_text(), BOGUS,
             "the answer does not verify against the zone's key: %s" % exc)
        return {"status": BOGUS, "links": links}
    except Exception as exc:
        link(qname.to_text(), BOGUS, "could not check the answer: %s" % exc)
        return {"status": BOGUS, "links": links}

    return {"status": status, "links": links}
