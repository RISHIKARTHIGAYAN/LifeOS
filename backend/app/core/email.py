import html
import logging
from typing import Protocol
from uuid import uuid4

import httpx

from app.core.config import Settings

logger = logging.getLogger(__name__)


class EmailUnavailableError(RuntimeError):
    """Raised when email provider is not configured or temporarily unreachable."""


class EmailProvider(Protocol):
    async def send_email(
        self,
        *,
        to_email: str,
        subject: str,
        html_body: str,
        text_body: str,
    ) -> str: ...


def render_notification_email(
    *,
    title: str,
    body: str,
    action_label: str = "Open LifeOS",
) -> tuple[str, str]:
    """Render concise, XSS-safe HTML and plain-text notification email content."""
    safe_title = html.escape(title)
    safe_body = html.escape(body)
    safe_label = html.escape(action_label)

    html_content = (
        "<!DOCTYPE html><html><body style='font-family:sans-serif;color:#0f172a;padding:20px;'>"
        f"<h2 style='margin:0 0 12px 0;font-size:18px;'>{safe_title}</h2>"
        f"<p style='margin:0 0 16px 0;font-size:14px;line-height:1.5;'>{safe_body}</p>"
        f"<p style='margin:0;font-size:12px;color:#64748b;'>{safe_label}</p>"
        "</body></html>"
    )
    text_content = f"{title}\n\n{body}\n\n— LifeOS"
    return html_content, text_content


class ResendEmailProvider:
    """Resend transactional email provider via REST API."""

    def __init__(self, settings: Settings) -> None:
        self._api_key = settings.resend_api_key
        self._from_address = settings.email_from_address
        self._timeout = float(settings.email_timeout_seconds)

    async def send_email(
        self,
        *,
        to_email: str,
        subject: str,
        html_body: str,
        text_body: str,
    ) -> str:
        if not self._api_key:
            raise EmailUnavailableError("Resend API key is not configured")

        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.post(
                    "https://api.resend.com/emails",
                    headers={
                        "Authorization": f"Bearer {self._api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "from": self._from_address,
                        "to": [to_email],
                        "subject": subject,
                        "html": html_body,
                        "text": text_body,
                    },
                )
        except httpx.HTTPError as exc:
            raise EmailUnavailableError(
                f"Email network failure: {exc.__class__.__name__}"
            ) from exc

        if resp.status_code >= 500 or resp.status_code == 429:
            raise EmailUnavailableError(f"Resend temporary error: HTTP {resp.status_code}")
        if resp.status_code not in (200, 201):
            raise EmailUnavailableError(f"Resend rejected request: HTTP {resp.status_code}")

        data = resp.json()
        return str(data.get("id", ""))


def render_auth_action_email(
    *,
    title: str,
    intro: str,
    action_label: str,
    action_url: str,
    expires_note: str,
) -> tuple[str, str]:
    """Render XSS-safe HTML and plain-text authentication action email."""
    safe_title = html.escape(title)
    safe_intro = html.escape(intro)
    safe_label = html.escape(action_label)
    safe_url = html.escape(action_url, quote=True)
    safe_expires = html.escape(expires_note)

    html_content = (
        "<!DOCTYPE html><html><body style='font-family:sans-serif;color:#0f172a;padding:20px;'>"
        f"<h2 style='margin:0 0 12px 0;font-size:18px;'>{safe_title}</h2>"
        f"<p style='margin:0 0 16px 0;font-size:14px;line-height:1.5;'>{safe_intro}</p>"
        f"<p style='margin:0 0 16px 0;'><a href='{safe_url}' "
        "style='display:inline-block;background:#0f172a;color:#ffffff;"
        "padding:10px 18px;border-radius:8px;text-decoration:none;font-size:14px;'>"
        f"{safe_label}</a></p>"
        f"<p style='margin:0;font-size:12px;color:#64748b;'>{safe_expires}</p>"
        "</body></html>"
    )
    text_content = (
        f"{title}\n\n{intro}\n\n{action_label}: {action_url}\n\n{expires_note}\n\n— LifeOS"
    )
    return html_content, text_content


class ConsoleEmailProvider:
    """Development/test-only email provider that logs messages to the console."""

    async def send_email(
        self,
        *,
        to_email: str,
        subject: str,
        html_body: str,
        text_body: str,
    ) -> str:
        del html_body
        logger.info(
            "ConsoleEmailProvider [to=%s] [subject=%s]\n%s",
            to_email,
            subject,
            text_body,
        )
        return f"console-{uuid4()}"


class UnconfiguredEmailProvider:
    async def send_email(
        self,
        *,
        to_email: str,
        subject: str,
        html_body: str,
        text_body: str,
    ) -> str:
        del to_email, subject, html_body, text_body
        raise EmailUnavailableError("Email delivery provider is not configured")


def get_email_provider(settings: Settings) -> EmailProvider:
    if settings.resend_api_key:
        return ResendEmailProvider(settings)
    if settings.environment in {"development", "test"}:
        return ConsoleEmailProvider()
    return UnconfiguredEmailProvider()
