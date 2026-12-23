"""One place that turns HTTP failures into ProviderErrors with plain messages."""

import httpx

from app.core.money import loads_decimal
from app.providers.base import AuthFailed, NotFound, ProviderUnavailable, RateLimited


def get_text(client: httpx.Client, source_name: str, url: str, **kwargs) -> str:
    try:
        resp = client.get(url, **kwargs)
    except httpx.TimeoutException as exc:
        raise ProviderUnavailable(f"{source_name} took too long to respond.") from exc
    except httpx.HTTPError as exc:
        raise ProviderUnavailable(f"Couldn't reach {source_name}.") from exc

    if resp.status_code == 429:
        raise RateLimited(f"{source_name} rate limit reached (for the free plan, daily credits may be used up).")
    if resp.status_code in (401, 403):
        raise AuthFailed(f"{source_name} rejected the request. Check its API key in backend/.env.")
    if resp.status_code == 404:
        raise NotFound(f"{source_name} has no such item.")
    if resp.status_code >= 400:
        raise ProviderUnavailable(f"{source_name} returned an error (HTTP {resp.status_code}).")
    return resp.text


def parse(text: str):
    return loads_decimal(text)
