"""Entry ID generation.

The schema (spec §4) calls for UUID v7 entry IDs. ``uuid.uuid7`` exists in
the stdlib on Python 3.14+, but the production Docker image runs Python 3.11
where it is unavailable. We prefer the stdlib generator when present and
otherwise fall back to a spec-compliant RFC 9562 UUID v7 implementation so the
IDs remain time-ordered on every supported runtime.
"""

import os
import time
import uuid


def _uuid7_fallback() -> uuid.UUID:
    """Generate a UUID v7 (RFC 9562) without stdlib support.

    Layout: 48-bit Unix millisecond timestamp | version (4 bits) |
    12 bits randomness | variant (2 bits) | 62 bits randomness.
    """
    unix_ms = int(time.time() * 1000) & ((1 << 48) - 1)
    rand = int.from_bytes(os.urandom(10), "big")
    rand_a = (rand >> 62) & 0xFFF  # 12 bits
    rand_b = rand & ((1 << 62) - 1)  # 62 bits
    value = (
        (unix_ms << 80)
        | (0x7 << 76)  # version 7
        | (rand_a << 64)
        | (0b10 << 62)  # variant
        | rand_b
    )
    return uuid.UUID(int=value)


def new_entry_id() -> str:
    """Return a new UUID v7 string for a snapshot entry."""
    stdlib_uuid7 = getattr(uuid, "uuid7", None)
    if stdlib_uuid7 is not None:
        return str(stdlib_uuid7())
    return str(_uuid7_fallback())
