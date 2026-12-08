"""PanKgraph user profile API (Lambda behind an HTTP API with a Cognito JWT authorizer).

Routes
  GET /me/profile  -> the signed-in user's profile ({"exists": false, ...} before the first save)
  PUT /me/profile  -> create or update the signed-in user's profile

The caller is always the user named by the verified access token (`sub`); there is no
way to read or write another user's row. Passwords never pass through here: Cognito
keeps them.

Adding a profile column: add one entry to FIELDS (name -> validator). DynamoDB is
schemaless, so no table change is needed.
"""
import json
import logging
import os
import re
import unicodedata
from datetime import datetime, timezone

import boto3
from botocore.exceptions import ClientError

log = logging.getLogger()
log.setLevel(logging.INFO)

TABLE_NAME = os.environ.get("USERS_TABLE", "pankgraph-users")
USER_POOL_ID = os.environ.get("USER_POOL_ID", "us-east-1_yUEKWJIVn")
APP_CLIENT_ID = os.environ.get("APP_CLIENT_ID", "7anmab22h1r3968o5tinp682kj")
MAX_BODY_BYTES = 10_000

_table = None
_idp = None


def table():
    global _table
    if _table is None:
        _table = boto3.resource("dynamodb").Table(TABLE_NAME)
    return _table


def idp():
    global _idp
    if _idp is None:
        _idp = boto3.client("cognito-idp")
    return _idp


class BadRequest(ValueError):
    pass


# ---------------------------------------------------------------- validators
# Each validator gets the raw JSON value and returns the cleaned value, or None to
# clear the field. It raises BadRequest with a user-facing message when invalid.

def _clean_text(value, label, max_len):
    if value is None:
        return None
    if not isinstance(value, str):
        raise BadRequest(f"{label} must be text.")
    text = unicodedata.normalize("NFC", " ".join(value.split()))
    if not text:
        return None
    if len(text) > max_len:
        raise BadRequest(f"{label} must be at most {max_len} characters.")
    if any(unicodedata.category(ch).startswith("C") for ch in text):
        raise BadRequest(f"{label} contains characters that are not allowed.")
    return text


def validate_first_name(value):
    return _clean_text(value, "First name", 100)


def validate_last_name(value):
    return _clean_text(value, "Last name", 100)


SECTORS = ("academia", "industry", "other")


def validate_sector(value):
    if value is None or value == "":
        return None
    if not isinstance(value, str) or value.strip().lower() not in SECTORS:
        raise BadRequest("Sector must be one of: academia, industry, other.")
    return value.strip().lower()


ORCID_RE = re.compile(r"^(\d{4})-?(\d{4})-?(\d{4})-?(\d{3}[\dX])$", re.ASCII)  # ASCII: \d must not match other scripts' digits


def orcid_check_digit(base15):
    """ISO 7064 MOD 11-2 check digit used by ORCID."""
    total = 0
    for ch in base15:
        total = (total + int(ch)) * 2
    result = (12 - total % 11) % 11
    return "X" if result == 10 else str(result)


def normalize_orcid(value):
    """Return the canonical 0000-0000-0000-000X form, or raise BadRequest."""
    raw = value.strip()
    raw = re.sub(r"^(https?://)?(www\.)?orcid\.org/", "", raw, flags=re.IGNORECASE)
    match = ORCID_RE.match(raw.upper())
    if not match:
        raise BadRequest("ORCID iD must look like 0000-0002-1825-0097.")
    digits = "".join(match.groups())
    if orcid_check_digit(digits[:15]) != digits[15]:
        raise BadRequest("That ORCID iD has a typo: its last character doesn't match.")
    return "-".join(match.groups())


def validate_orcid(value):
    if value is None:
        return None
    if not isinstance(value, str):
        raise BadRequest("ORCID iD must be text.")
    if not value.strip():
        return None
    return normalize_orcid(value)


FIELDS = {
    "first_name": validate_first_name,
    "last_name": validate_last_name,
    "orcid": validate_orcid,
    "sector": validate_sector,
}

# Profile fields copied into Cognito so ID tokens carry them.
COGNITO_MIRROR = {"first_name": "given_name", "last_name": "family_name"}

# Fields the server sets; clients can read but never write them.
SERVER_FIELDS = ("user_id", "email", "email_verified", "orcid_verified", "created_at", "updated_at")


# ---------------------------------------------------------------- helpers

def response(status, body):
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json", "cache-control": "no-store"},
        "body": json.dumps(body),
    }


def now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def caller(event):
    claims = (((event.get("requestContext") or {}).get("authorizer") or {}).get("jwt") or {}).get("claims") or {}
    # Only access tokens from our own app client are accepted (the authorizer also checks this).
    if claims.get("token_use") != "access" or claims.get("client_id") != APP_CLIENT_ID or not claims.get("sub"):
        return None
    return {"sub": claims["sub"], "username": claims.get("username") or claims["sub"]}


def cognito_user(username):
    out = idp().admin_get_user(UserPoolId=USER_POOL_ID, Username=username)
    attrs = {a["Name"]: a["Value"] for a in out.get("UserAttributes", [])}
    return attrs


def public_profile(item, attrs):
    profile = {name: item.get(name) for name in FIELDS}
    profile.update({
        "email": attrs.get("email") or item.get("email"),
        "email_verified": attrs.get("email_verified") == "true",
        "orcid_verified": bool(item.get("orcid_verified", False)),
        "created_at": item.get("created_at"),
        "updated_at": item.get("updated_at"),
    })
    # Fall back to the names Cognito already holds before the first profile save.
    if profile["first_name"] is None:
        profile["first_name"] = attrs.get("given_name")
    if profile["last_name"] is None:
        profile["last_name"] = attrs.get("family_name")
    return profile


def parse_body(event):
    body = event.get("body") or ""
    if event.get("isBase64Encoded"):
        import base64
        body = base64.b64decode(body).decode("utf-8")
    if len(body.encode("utf-8")) > MAX_BODY_BYTES:
        raise BadRequest("Request is too large.")
    try:
        data = json.loads(body or "{}")
    except json.JSONDecodeError:
        raise BadRequest("Request body must be JSON.")
    if not isinstance(data, dict):
        raise BadRequest("Request body must be a JSON object.")
    unknown = sorted(set(data) - set(FIELDS))
    if unknown:
        raise BadRequest("Unknown field(s): " + ", ".join(unknown) + ".")
    return {name: FIELDS[name](value) for name, value in data.items()}


# ---------------------------------------------------------------- routes

def get_profile(who):
    item = table().get_item(Key={"user_id": who["sub"]}, ConsistentRead=True).get("Item")
    attrs = cognito_user(who["username"])
    return response(200, {"exists": item is not None, "profile": public_profile(item or {}, attrs)})


def put_profile(who, event):
    changes = parse_body(event)
    attrs = cognito_user(who["username"])
    current = table().get_item(Key={"user_id": who["sub"]}, ConsistentRead=True).get("Item") or {}

    stamp = now_iso()
    sets = {"email_verified": attrs.get("email_verified") == "true", "updated_at": stamp}
    if attrs.get("email"):
        sets["email"] = attrs["email"]
    removes = []
    for name, value in changes.items():
        if value is None:
            removes.append(name)
        else:
            sets[name] = value
    if "orcid" in changes and changes["orcid"] != current.get("orcid"):
        # A typed ORCID is never trusted; verification is a separate (future) ORCID sign-in step.
        sets["orcid_verified"] = False

    names = {}
    values = {":created": stamp}
    parts = ["#created_at = if_not_exists(#created_at, :created)"]
    names["#created_at"] = "created_at"
    for i, (name, value) in enumerate(sets.items()):
        names[f"#s{i}"] = name
        values[f":s{i}"] = value
        parts.append(f"#s{i} = :s{i}")
    expression = "SET " + ", ".join(parts)
    if removes:
        for i, name in enumerate(removes):
            names[f"#r{i}"] = name
        expression += " REMOVE " + ", ".join(f"#r{i}" for i in range(len(removes)))

    item = table().update_item(
        Key={"user_id": who["sub"]},
        UpdateExpression=expression,
        ExpressionAttributeNames=names,
        ExpressionAttributeValues=values,
        ReturnValues="ALL_NEW",
    )["Attributes"]

    to_set = [{"Name": COGNITO_MIRROR[n], "Value": v} for n, v in changes.items() if n in COGNITO_MIRROR and v is not None]
    to_clear = [COGNITO_MIRROR[n] for n, v in changes.items() if n in COGNITO_MIRROR and v is None and attrs.get(COGNITO_MIRROR[n])]
    if to_set:
        idp().admin_update_user_attributes(UserPoolId=USER_POOL_ID, Username=who["username"], UserAttributes=to_set)
    if to_clear:
        idp().admin_delete_user_attributes(UserPoolId=USER_POOL_ID, Username=who["username"], UserAttributeNames=to_clear)
    for entry in to_set:
        attrs[entry["Name"]] = entry["Value"]
    for name in to_clear:
        attrs.pop(name, None)

    return response(200, {"exists": True, "profile": public_profile(item, attrs)})


def lambda_handler(event, _context):
    route = event.get("routeKey", "")
    who = caller(event)
    if who is None:
        log.info(json.dumps({"route": route, "status": 401}))
        return response(401, {"error": "Sign in to use your profile."})
    try:
        if route == "GET /me/profile":
            result = get_profile(who)
        elif route == "PUT /me/profile":
            result = put_profile(who, event)
        else:
            result = response(404, {"error": "Not found."})
    except BadRequest as exc:
        result = response(400, {"error": str(exc)})
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        if code == "UserNotFoundException":
            result = response(401, {"error": "Your account was not found. Sign in again."})
        else:
            log.error(json.dumps({"route": route, "aws_error": code}))
            result = response(500, {"error": "The profile service had a problem. Try again later."})
    log.info(json.dumps({"route": route, "status": result["statusCode"]}))
    return result
