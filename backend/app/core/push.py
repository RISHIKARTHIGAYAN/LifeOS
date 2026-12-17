import asyncio
import json
from typing import Protocol

from pywebpush import WebPushException, webpush

from app.core.config import Settings


class PushUnavailableError(RuntimeError):
    """Raised when Web Push VAPID keys are not configured or transient push error occurs."""


class PushSubscriptionExpiredError(RuntimeError):
    """Raised when push endpoint returns 404 or 410 Gone."""


class PushProvider(Protocol):
    async def send_push(
        self,
        *,
        endpoint: str,
        p256dh_key: str,
        auth_key: str,
        title: str,
        body: str,
        action_url: str | None = None,
    ) -> None: ...


class PyWebPushProvider:
    """Standard W3C Web Push delivery using VAPID keys."""

    def __init__(self, settings: Settings) -> None:
        self._private_key = settings.vapid_private_key
        self._subject = settings.vapid_subject

    def _send_sync(
        self,
        *,
        endpoint: str,
        p256dh_key: str,
        auth_key: str,
        payload_json: str,
    ) -> None:
        try:
            webpush(
                subscription_info={
                    "endpoint": endpoint,
                    "keys": {"p256dh": p256dh_key, "auth": auth_key},
                },
                data=payload_json,
                vapid_private_key=self._private_key,
                vapid_claims={"sub": self._subject},
                ttl=3600,
            )
        except WebPushException as exc:
            status_code = getattr(getattr(exc, "response", None), "status_code", None)
            if status_code in (404, 410):
                raise PushSubscriptionExpiredError("Push subscription expired") from exc
            raise PushUnavailableError(f"Web Push failed (status={status_code})") from exc

    async def send_push(
        self,
        *,
        endpoint: str,
        p256dh_key: str,
        auth_key: str,
        title: str,
        body: str,
        action_url: str | None = None,
    ) -> None:
        if not self._private_key:
            raise PushUnavailableError("VAPID private key is not configured")

        payload_json = json.dumps(
            {
                "title": title,
                "body": body,
                "url": action_url or "/notifications",
            }
        )
        await asyncio.to_thread(
            self._send_sync,
            endpoint=endpoint,
            p256dh_key=p256dh_key,
            auth_key=auth_key,
            payload_json=payload_json,
        )


class UnconfiguredPushProvider:
    async def send_push(
        self,
        *,
        endpoint: str,
        p256dh_key: str,
        auth_key: str,
        title: str,
        body: str,
        action_url: str | None = None,
    ) -> None:
        del endpoint, p256dh_key, auth_key, title, body, action_url
        raise PushUnavailableError("Web Push VAPID credentials are not configured")


def get_push_provider(settings: Settings) -> PushProvider:
    if settings.vapid_private_key and settings.vapid_public_key:
        return PyWebPushProvider(settings)
    return UnconfiguredPushProvider()
