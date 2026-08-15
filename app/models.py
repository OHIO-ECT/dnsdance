"""Request and response schemas.

The walk state travels to the browser and back on every step. It is treated as
untrusted on the way in: guard.py revalidates every address and every bound
rather than assuming the blob came back unedited.
"""

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field

MODES = ("iterative", "recursive", "direct")
TYPES = ("A", "AAAA", "CNAME", "NS", "MX", "TXT", "SOA", "DS", "DNSKEY",
         "PTR", "SRV", "CAA", "ANY")


class StartRequest(BaseModel):
    qname: str = Field(max_length=253)
    qtype: str = "A"
    mode: str = "iterative"
    family: int = 4
    dnssec: bool = False
    cd: bool = False
    tcp: bool = False
    bufsize: int = 4096
    resolver: Optional[str] = None
    # What the resolver already holds, carried by the browser. Untrusted:
    # guard and main revalidate it before anything is answered from it.
    cache: Optional[Dict[str, Any]] = None
    client: int = 1


class StepRequest(BaseModel):
    state: Dict[str, Any]
    timeout: float = 2.0
    # Which of the nameservers the referral named the browser would like asked.
    # Advisory: walk.py ignores anything that was not on offer.
    prefer: Optional[str] = None


class WalkRequest(StartRequest):
    timeout: float = 2.0
    limit: int = 32


class CompareRequest(BaseModel):
    qname: str = Field(max_length=253)
    qtype: str = "A"
    dnssec: bool = True
    cd: bool = False
    family: int = 4


class ValidateRequest(BaseModel):
    qname: str = Field(max_length=253)
    qtype: str = "A"
    resolver: Optional[str] = None


class CommandRequest(BaseModel):
    line: str = Field(max_length=400)
    family: int = 4


class Plan(BaseModel):
    """What the renderer needs before the first packet is sent.

    rows is the ancestry of the query name. Allocating rows from it up front is
    what stops the diagram jumping every time the walk uncovers a new level.
    """

    rows: List[str]
    qname: str
    qtype: str
    mode: str
