"""Direct Meta authentication templates. Codes are verified locally, never logged."""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.request

from django.conf import settings

# Any country (owner, 14 Nov 2026): the same rule every mobile field uses.
from apps.platform_app.mobile import E164_ANY


class MetaWhatsAppError(Exception):
    def __init__(self, code="provider_error", detail=""):
        super().__init__("WhatsApp delivery could not be confirmed.")
        self.code = code
        # Meta's own reason (status, code, subcode, message). It never holds the
        # token or the one-time code; it is what the log needs to say WHY.
        self.detail = detail


def send_otp(mobile: str, code: str) -> str:
    key = getattr(settings, "META_WHATSAPP_ACCESS_TOKEN", "")
    phone = getattr(settings, "META_WHATSAPP_PHONE_NUMBER_ID", "")
    if (
        not key
        or not re.fullmatch(r"[0-9]+", phone)
        or not E164_ANY.fullmatch(mobile)
        or not re.fullmatch(r"[0-9]{6}", code)
    ):
        raise MetaWhatsAppError(
            "invalid_configuration",
            f"config token_set={bool(key)} phone_id_numeric={bool(re.fullmatch(r'[0-9]+', phone))}",
        )
    payload = {
        "messaging_product": "whatsapp",
        "to": mobile[1:],
        "type": "template",
        "template": {
            "name": settings.META_WHATSAPP_TEMPLATE,
            "language": {"code": "en"},
            "components": [
                {"type": "body", "parameters": [{"type": "text", "text": code}]},
                {
                    "type": "button",
                    "sub_type": "url",
                    "index": "0",
                    "parameters": [{"type": "text", "text": code}],
                },
            ],
        },
    }
    req = urllib.request.Request(
        "https://graph.facebook.com/v23.0/" + phone + "/messages",
        data=json.dumps(payload).encode(),
        headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as response:
            body = json.loads(response.read().decode())
    except urllib.error.HTTPError as exc:
        try:
            info = json.loads(exc.read()).get("error", {})
            error = info.get("code", "provider_error")
            detail = (
                f"http={exc.code} code={error} subcode={info.get('error_subcode')} "
                f"type={info.get('type')} message={str(info.get('message', ''))[:300]}"
            )
        except (ValueError, AttributeError):
            error, detail = "provider_error", f"http={exc.code} unreadable body"
        raise MetaWhatsAppError(str(error), detail) from exc
    except (urllib.error.URLError, OSError, ValueError, UnicodeDecodeError) as exc:
        raise MetaWhatsAppError(detail=f"network {type(exc).__name__}: {exc}"[:300]) from exc
    try:
        message_id = body["messages"][0]["id"]
        if not isinstance(message_id, str) or not message_id.startswith("wamid."):
            raise ValueError()
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise MetaWhatsAppError(detail="reply had no wamid message id") from exc
    return message_id
