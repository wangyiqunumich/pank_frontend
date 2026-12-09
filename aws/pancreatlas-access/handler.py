"""PanKgraph -> Pancreatlas access log (Lambda behind the PanKgraph user API).

Pancreatlas has no login of its own. PanKgraph therefore requires sign-in to open a
Pancreatlas link and records each one, so unusual bulk access ("data sweeping") can be
reviewed. Heavy use is flagged for review only; nothing is blocked.

Routes (Cognito access token required; the caller is always the token's `sub`)
  POST /me/pancreatlas/access  {url, label_groups?, source_path?}
       -> 201 {access_id, logged_at, url, today_views}. The client opens the returned url.
  GET  /me/pancreatlas/access?limit=&cursor=&before=YYYY-MM-DD
       -> 200 {items, next_cursor, summary}. Newest first; the caller's own records only.
          `before` starts the list at the end of that UTC day.

Table (one per partner log; records are kept indefinitely)
  user_id = Cognito sub
  sk      = "access#<logged_at>#<access_id>"  one record per opened link
          | "day#<YYYY-MM-DD>"                 that user's count for the UTC day
  GSI by-day (count_day, views) holds only the day counters, so a report can list
  the heaviest users of any day.
"""
import base64
import json
import logging
import os
import re
import unicodedata
import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from urllib.parse import urlsplit

import boto3
from botocore.exceptions import ClientError

log = logging.getLogger()
log.setLevel(logging.INFO)

TABLE_NAME = os.environ.get("ACCESS_TABLE", "pankgraph-pancreatlas-access")
APP_CLIENT_ID = os.environ.get("APP_CLIENT_ID", "7anmab22h1r3968o5tinp682kj")
ALLOWED_HOSTS = {h.strip().lower() for h in os.environ.get(
    "PANCREATLAS_HOSTS", "pancreatlas.org,www.pancreatlas.org").split(",") if h.strip()}
DAILY_THRESHOLD = int(os.environ.get("SWEEP_DAILY_THRESHOLD", "300"))
ROUTE = "/me/pancreatlas/access"
MAX_BODY_BYTES = 8_000
MAX_URL = 2048
MAX_LABEL_GROUPS = 20
PAGE_DEFAULT, PAGE_MAX = 20, 50
FIELDS = {"url", "label_groups", "source_path"}

# Pancreatlas page types, from its public routes. Anything else on an allowed host is a "page".
PATHS = [
    ("image", re.compile(r"^/datasets/(?P<dataset_id>[\w-]{1,64})/explore/(?P<image_id>[\w-]{1,64})/?$")),
    ("image", re.compile(r"^/explore-all-images/(?P<image_id>[\w-]{1,64})/?$")),
    ("omics", re.compile(r"^/datasets/(?P<dataset_id>[\w-]{1,64})/explore/omics/(?P<omics_id>[\w-]{1,64})/?$")),
    ("dataset", re.compile(r"^/datasets/(?P<dataset_id>[\w-]{1,64})(/.*)?$")),
]

_table = None


def table():
    global _table
    if _table is None:
        _table = boto3.resource("dynamodb").Table(TABLE_NAME)
    return _table


class BadRequest(ValueError):
    pass


# ---------------------------------------------------------------- helpers

def _json_default(value):
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    raise TypeError(type(value).__name__)


def response(status, body):
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json", "cache-control": "no-store"},
        "body": json.dumps(body, default=_json_default),
    }


def now():
    return datetime.now(timezone.utc)


def iso(moment):
    return moment.strftime("%Y-%m-%dT%H:%M:%S.") + f"{moment.microsecond // 1000:03d}Z"


def caller(event):
    claims = (((event.get("requestContext") or {}).get("authorizer") or {}).get("jwt") or {}).get("claims") or {}
    if claims.get("token_use") != "access" or claims.get("client_id") != APP_CLIENT_ID or not claims.get("sub"):
        return None
    return claims["sub"]


def _has_control(text):
    return any(unicodedata.category(ch).startswith("C") for ch in text)


def clean_url(value):
    if not isinstance(value, str) or not value.strip():
        raise BadRequest("url is required.")
    url = value.strip()
    if len(url) > MAX_URL or _has_control(url) or any(ch.isspace() for ch in url):
        raise BadRequest("url is not a valid Pancreatlas link.")
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        raise BadRequest("url is not a valid Pancreatlas link.")
    if parts.scheme != "https" or parts.username or parts.password or port not in (None, 443):
        raise BadRequest("url must be an https Pancreatlas link.")
    if (parts.hostname or "").lower() not in ALLOWED_HOSTS:
        raise BadRequest("url must point to Pancreatlas.")
    return url, parts


def describe(parts):
    """What the link opens, read from Pancreatlas's public URL patterns."""
    path = parts.path or "/"
    for kind, pattern in PATHS:
        match = pattern.match(path)
        if match:
            return {"resource_type": kind, **{k: v for k, v in match.groupdict().items() if v}}
    return {"resource_type": "page"}


def clean_label_groups(value):
    if value is None:
        return []
    if not isinstance(value, list) or len(value) > MAX_LABEL_GROUPS:
        raise BadRequest(f"label_groups must be a list of at most {MAX_LABEL_GROUPS} names.")
    out = []
    for item in value:
        if not isinstance(item, str):
            raise BadRequest("Each label group must be text.")
        name = unicodedata.normalize("NFC", " ".join(item.split()))
        if not name or len(name) > 100 or _has_control(name):
            raise BadRequest("Each label group must be 1-100 characters.")
        if name not in out:
            out.append(name)
    return out


def clean_source_path(value):
    if value is None or value == "":
        return None
    if isinstance(value, str):
        value = value[:512]   # long PanKgraph URLs are cut, not refused, so the link still opens
    if (not isinstance(value, str) or not value.startswith("/")
            or value.startswith("//") or _has_control(value) or any(ch.isspace() for ch in value)):
        raise BadRequest("source_path must be a PanKgraph path such as /result?q=INS.")
    return value


def parse_body(event):
    body = event.get("body") or ""
    if event.get("isBase64Encoded"):
        body = base64.b64decode(body).decode("utf-8")
    if len(body.encode("utf-8")) > MAX_BODY_BYTES:
        raise BadRequest("Request is too large.")
    try:
        data = json.loads(body or "{}")
    except json.JSONDecodeError:
        raise BadRequest("Request body must be JSON.")
    if not isinstance(data, dict):
        raise BadRequest("Request body must be a JSON object.")
    unknown = sorted(set(data) - FIELDS)
    if unknown:
        raise BadRequest("Unknown field(s): " + ", ".join(unknown) + ".")
    return data


def encode_cursor(key):
    return base64.urlsafe_b64encode(key["sk"].encode()).decode().rstrip("=")


def decode_cursor(cursor, user_id):
    try:
        sk = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode()
    except (ValueError, UnicodeDecodeError):
        raise BadRequest("cursor is not valid.")
    if not sk.startswith("access#") or len(sk) > 200:
        raise BadRequest("cursor is not valid.")
    # The partition key always comes from the token, so a cursor cannot reach another user.
    return {"user_id": user_id, "sk": sk}


PUBLIC_FIELDS = ("access_id", "logged_at", "url", "resource_type", "dataset_id", "image_id",
                 "omics_id", "label_groups", "source_path")


def public_item(item):
    return {name: item[name] for name in PUBLIC_FIELDS if name in item}


# ---------------------------------------------------------------- routes

def record_access(user_id, event):
    data = parse_body(event)
    url, parts = clean_url(data.get("url"))
    label_groups = clean_label_groups(data.get("label_groups"))
    source_path = clean_source_path(data.get("source_path"))
    http = (event.get("requestContext") or {}).get("http") or {}

    moment = now()
    logged_at, day = iso(moment), moment.strftime("%Y-%m-%d")
    views = int(table().update_item(
        Key={"user_id": user_id, "sk": f"day#{day}"},
        UpdateExpression="ADD #views :one SET count_day = :day, last_at = :at, first_at = if_not_exists(first_at, :at)",
        ExpressionAttributeNames={"#views": "views"},
        ExpressionAttributeValues={":one": 1, ":day": day, ":at": logged_at},
        ReturnValues="UPDATED_NEW",
    )["Attributes"]["views"])
    flagged = views > DAILY_THRESHOLD

    access_id = uuid.uuid4().hex
    item = {
        "user_id": user_id,
        "sk": f"access#{logged_at}#{access_id}",
        "access_id": access_id,
        "logged_at": logged_at,
        "day": day,
        "url": url,
        "host": parts.hostname.lower(),
        **describe(parts),
        "ip": http.get("sourceIp") or None,
        "user_agent": (http.get("userAgent") or "")[:512] or None,
        "day_views": views,
        "flagged": flagged,
    }
    if label_groups:
        item["label_groups"] = label_groups
    if source_path:
        item["source_path"] = source_path
    table().put_item(Item={k: v for k, v in item.items() if v is not None})

    if views == DAILY_THRESHOLD + 1:
        # Logged once per user and day, when the threshold is first passed.
        log.warning(json.dumps({"event": "pancreatlas_heavy_use", "user_id": user_id, "day": day,
                                "views": views, "threshold": DAILY_THRESHOLD}))
    return response(201, {"access_id": access_id, "logged_at": logged_at, "url": url, "today_views": views})


def summary(user_id):
    today = now().date()
    start = (today - timedelta(days=29)).isoformat()
    out = table().query(
        KeyConditionExpression="user_id = :u AND sk BETWEEN :a AND :b",
        ExpressionAttributeValues={":u": user_id, ":a": f"day#{start}", ":b": f"day#{today.isoformat()}"},
    )
    counts = {item["sk"][4:]: int(item.get("views", 0)) for item in out.get("Items", [])}
    return {"today": counts.get(today.isoformat(), 0), "last_30_days": sum(counts.values())}


def list_access(user_id, event):
    params = event.get("queryStringParameters") or {}
    try:
        limit = int(params.get("limit") or PAGE_DEFAULT)
    except ValueError:
        raise BadRequest("limit must be a number.")
    limit = max(1, min(limit, PAGE_MAX))
    query = {
        "KeyConditionExpression": "user_id = :u AND begins_with(sk, :p)",
        "ExpressionAttributeValues": {":u": user_id, ":p": "access#"},
        "ScanIndexForward": False,
        "Limit": limit,
    }
    before = params.get("before")
    if before:
        # Records on or before this UTC day: sort keys start with the time, and "~" sorts
        # after every character used in the rest of the key.
        try:
            day = date.fromisoformat(before) if len(before) == 10 else None
        except ValueError:
            day = None
        if day is None:
            raise BadRequest("before must be a date like 2026-12-09.")
        query["KeyConditionExpression"] = "user_id = :u AND sk BETWEEN :a AND :b"
        query["ExpressionAttributeValues"] = {":u": user_id, ":a": "access#", ":b": f"access#{day.isoformat()}T~"}
    cursor = params.get("cursor")
    if cursor:
        query["ExclusiveStartKey"] = decode_cursor(cursor, user_id)
    out = table().query(**query)
    body = {
        "items": [public_item(item) for item in out.get("Items", [])],
        "next_cursor": encode_cursor(out["LastEvaluatedKey"]) if out.get("LastEvaluatedKey") else None,
    }
    if not cursor:
        body["summary"] = summary(user_id)
    return response(200, body)


def lambda_handler(event, _context):
    route = event.get("routeKey", "")
    user_id = caller(event)
    if user_id is None:
        log.info(json.dumps({"route": route, "status": 401}))
        return response(401, {"error": "Sign in to open Pancreatlas images."})
    try:
        if route == f"POST {ROUTE}":
            result = record_access(user_id, event)
        elif route == f"GET {ROUTE}":
            result = list_access(user_id, event)
        else:
            result = response(404, {"error": "Not found."})
    except BadRequest as exc:
        result = response(400, {"error": str(exc)})
    except ClientError as exc:
        log.error(json.dumps({"route": route, "aws_error": exc.response.get("Error", {}).get("Code", "")}))
        result = response(500, {"error": "The Pancreatlas access log had a problem. Try again later."})
    log.info(json.dumps({"route": route, "user_id": user_id, "status": result["statusCode"]}))
    return result
