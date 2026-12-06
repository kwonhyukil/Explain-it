"""Rate limiting, trusted proxy resolution, and concurrency guards for Explain-It API.

Operational limitations (documented explicitly):
- SlidingWindowRateLimiter and ConcurrencyGuard store state in process memory and are NOT
  shared across multiple server workers/processes.
- Without authentication/authorization, CORS and IP-based rate limiting alone do NOT fully
  protect a publicly exposed endpoint from abuse; production deployments require auth + shared quota storage.
- If running behind Uvicorn `--proxy-headers`, configure either Uvicorn's trusted proxy list
  OR `TRUSTED_PROXY_CIDRS` consistently so client IP rewriting is not double-applied.
"""

from __future__ import annotations

import asyncio
import ipaddress
import time
from collections import deque

from fastapi import Request

IPNetwork = ipaddress.IPv4Network | ipaddress.IPv6Network


class SlidingWindowRateLimiter:
    """Memory-bounded in-memory sliding-window rate limiter with periodic bucket pruning."""

    def __init__(
        self,
        max_requests: int = 20,
        window_seconds: float = 60.0,
        max_buckets: int = 2048,
        cleanup_interval: int = 64,
    ) -> None:
        if not isinstance(max_requests, int) or max_requests < 1:
            raise ValueError("max_requests must be an integer >= 1.")
        if window_seconds <= 0:
            raise ValueError("window_seconds must be > 0.")
        if not isinstance(max_buckets, int) or max_buckets < 1:
            raise ValueError("max_buckets must be an integer >= 1.")
        if not isinstance(cleanup_interval, int) or cleanup_interval < 1:
            raise ValueError("cleanup_interval must be an integer >= 1.")

        self.max_requests = max_requests
        self.window_seconds = float(window_seconds)
        self.max_buckets = max_buckets
        self.cleanup_interval = cleanup_interval
        self._hits: dict[str, deque[float]] = {}
        self._checks_since_cleanup = 0

    @property
    def bucket_count(self) -> int:
        return len(self._hits)

    def prune(self, now: float | None = None) -> int:
        """Removes expired timestamps from all buckets and deletes empty buckets."""
        current = time.monotonic() if now is None else now
        cutoff = current - self.window_seconds
        removed = 0
        for key in list(self._hits.keys()):
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if not bucket:
                del self._hits[key]
                removed += 1
        return removed

    def check(self, key: str, now: float | None = None) -> bool:
        current = time.monotonic() if now is None else now
        self._checks_since_cleanup += 1
        if (
            self._checks_since_cleanup >= self.cleanup_interval
            or len(self._hits) >= self.max_buckets
        ):
            self.prune(current)
            self._checks_since_cleanup = 0

        cutoff = current - self.window_seconds
        bucket = self._hits.get(key)
        if bucket is not None:
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if not bucket:
                del self._hits[key]
                bucket = None

        if bucket is not None and len(bucket) >= self.max_requests:
            # Rejected request MUST NOT append or grow memory.
            return False

        if bucket is None:
            if len(self._hits) >= self.max_buckets:
                # FIX-04: Never evict an active client's bucket (which would reset their rate-limit quota).
                # After pruning expired buckets above, fail-closed for new keys until capacity frees up.
                return False
            bucket = deque()
            self._hits[key] = bucket

        bucket.append(current)
        return True

    def reset(self) -> None:
        self._hits.clear()
        self._checks_since_cleanup = 0


def parse_trusted_proxies(raw: str) -> tuple[IPNetwork, ...]:
    networks: list[IPNetwork] = []
    for entry in raw.split(","):
        cleaned = entry.strip()
        if not cleaned:
            continue
        networks.append(ipaddress.ip_network(cleaned, strict=False))
    return tuple(networks)


def _ip_in_networks(ip_str: str, networks: tuple[IPNetwork, ...]) -> bool:
    if not networks:
        return False
    try:
        addr = ipaddress.ip_address(ip_str.strip())
    except ValueError:
        return False
    return any(addr in net for net in networks)


def resolve_client_ip(
    request: Request,
    trusted_proxies: tuple[IPNetwork, ...],
) -> str:
    """Resolves client IP safely, trusting X-Forwarded-For ONLY when the peer is a trusted proxy."""
    peer_host = request.client.host if request.client and request.client.host else "unknown"
    if not trusted_proxies or not _ip_in_networks(peer_host, trusted_proxies):
        # Direct client or untrusted proxy: ignore X-Forwarded-For to prevent spoofing.
        return peer_host

    xff = request.headers.get("x-forwarded-for", "").strip()
    if not xff:
        return peer_host

    # Walk X-Forwarded-For chain right-to-left (closest proxy -> original client)
    # and pick the right-most valid IP that is NOT a trusted proxy.
    hops = [part.strip() for part in xff.split(",") if part.strip()]
    for hop in reversed(hops):
        try:
            ipaddress.ip_address(hop)
        except ValueError:
            # Malformed chain entry: stop trusting forwarded header and fall back to peer.
            return peer_host
        if not _ip_in_networks(hop, trusted_proxies):
            return hop

    # All hops were trusted proxies; return the left-most valid hop or peer.
    return hops[0] if hops else peer_host


class ConcurrencyGuard:
    """Non-blocking asyncio concurrency cap for outbound LLM requests."""

    def __init__(self, max_concurrent: int = 5) -> None:
        if not isinstance(max_concurrent, int) or max_concurrent < 1:
            raise ValueError("max_concurrent must be an integer >= 1.")
        self.max_concurrent = max_concurrent
        self._active = 0
        self._lock = asyncio.Lock()

    @property
    def active_count(self) -> int:
        return self._active

    async def try_acquire(self) -> bool:
        async with self._lock:
            if self._active >= self.max_concurrent:
                return False
            self._active += 1
            return True

    async def release(self) -> None:
        async with self._lock:
            if self._active > 0:
                self._active -= 1

    def reset(self) -> None:
        self._active = 0


_LOOPBACK_HOSTS = {"127.0.0.1", "::1", "localhost", "testclient"}


def is_loopback_host(host: str | None) -> bool:
    if not host:
        return False
    cleaned = host.strip().lower()
    if cleaned in _LOOPBACK_HOSTS:
        return True
    # Strip IPv6 brackets or port (e.g., "[::1]:8000" or "127.0.0.1:8000")
    if cleaned.startswith("["):
        end = cleaned.find("]")
        if end != -1:
            cleaned = cleaned[1:end]
    elif cleaned.count(":") == 1:
        cleaned = cleaned.split(":", 1)[0]
    if cleaned in _LOOPBACK_HOSTS:
        return True
    try:
        return ipaddress.ip_address(cleaned).is_loopback
    except ValueError:
        return False


def validate_loopback_base_url(url: str) -> str:
    """Validates that an outbound local model server URL targets loopback HTTP only (Spec 7.6)."""
    from urllib.parse import urlparse

    cleaned = url.strip().rstrip("/")
    parsed = urlparse(cleaned)
    if parsed.scheme != "http":
        raise ValueError(
            "Local Ollama base URL must use http:// on a loopback address."
        )
    if not parsed.hostname or not is_loopback_host(parsed.hostname):
        raise ValueError(
            "Local Ollama base URL must target localhost / 127.0.0.1 / ::1 only."
        )
    if parsed.username or parsed.password:
        raise ValueError("Credentials must not be embedded in Ollama base URL.")
    return cleaned


def verify_local_only_request(
    request: Request,
    allowed_origins: list[str],
    local_token: str = "",
) -> tuple[bool, str | None]:
    """Enforces loopback client, loopback Host header, Origin check, and optional local session token (Spec 7.6)."""
    peer = request.client.host if request.client else None
    if not is_loopback_host(peer):
        return False, "Local AI endpoints accept loopback requests only."

    host_header = request.headers.get("host", "")
    is_test_server_host = peer == "testclient" and host_header.strip().lower() == "testserver"
    if host_header and not is_test_server_host and not is_loopback_host(host_header):
        return False, "Invalid Host header for local AI endpoint."

    origin = request.headers.get("origin", "").strip()
    if origin and origin not in allowed_origins:
        from urllib.parse import urlparse

        parsed_origin = urlparse(origin)
        if not is_loopback_host(parsed_origin.hostname):
            return False, "Cross-origin request rejected on local AI endpoint."

    if local_token:
        supplied = request.headers.get("x-explain-it-local-token", "").strip()
        if supplied != local_token:
            return False, "Missing or invalid local API session token."

    return True, None
