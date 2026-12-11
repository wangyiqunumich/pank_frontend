"""PanKgraph -> Consilience gateway (IIDP) handshake.

One call does three steps, all from inside the PanKgraph VPC, so the gateway sees the
allow-listed NAT IPs:
  1. AWS STS GetWebIdentityToken (IAM outbound identity federation): a 5-minute RS256 JWT
     whose `sub` is this function's role ARN and whose `aud` is api://AzureADTokenExchange.
  2. Entra ID client-credentials grant for IIDP's consumer app, with that JWT as the
     client assertion (a federated credential, so PanKgraph holds no IIDP secret). The
     access token is cached in memory until 5 minutes before it expires.
  3. MCP over streamable HTTP to the gateway: initialize, then tools/call.

Callers
  * GET /me/iidp/handshake on the PanKgraph user API, behind the Cognito JWT authorizer,
    so only signed-in PanKgraph users can trigger a gateway call.
  * Direct invoke by operators (IAM only):
      {}                      run the handshake tool
      {"list_tools": true}    list the gateway's tools instead
      {"diagnostics": true}   also report the egress IP and the AWS token's claims
      {"probe": true}         unauthenticated reachability check of the gateway only

Tokens are never logged or returned. Logs hold the route, the caller's Cognito `sub`,
the step that failed (if any) and upstream status codes.
"""
import base64
import json
import logging
import os
import time
import urllib.error
import urllib.parse
import urllib.request

import boto3

log = logging.getLogger()
log.setLevel(logging.INFO)

REGION = os.environ.get("AWS_REGION", "us-east-1")
TENANT_ID = os.environ.get("IIDP_TENANT_ID", "")
CLIENT_ID = os.environ.get("IIDP_CLIENT_ID", "")
SCOPE = os.environ.get("IIDP_SCOPE", "")
GATEWAY_URL = os.environ.get("IIDP_GATEWAY_URL", "")
TOOL = os.environ.get("IIDP_TOOL", "semantic_handshake_summary")
AUDIENCE = os.environ.get("IIDP_TOKEN_AUDIENCE", "api://AzureADTokenExchange")
APP_CLIENT_ID = os.environ.get("APP_CLIENT_ID", "7anmab22h1r3968o5tinp682kj")
ROUTE = "GET /me/iidp/handshake"
HTTP_TIMEOUT = 6          # seconds per request
INIT_TIMEOUT = 15         # the gateway scales to zero; its first reply can take ~10 s
MCP_PROTOCOL = "2025-06-18"
MAX_TEXT = 20_000

USER_MESSAGES = {
    "aws_token": "PanKgraph could not create its sign-in token for IIDP.",
    "entra_token": "IIDP's sign-in service did not accept PanKgraph.",
    "mcp_initialize": "The IIDP gateway did not accept the connection.",
    "mcp_initialized": "The IIDP gateway did not accept the connection.",
    "mcp_tools_call": "The IIDP gateway could not run the handshake.",
    "mcp_tools_list": "The IIDP gateway could not list its tools.",
}

_sts = None
_token_cache = {"value": None, "expires_at": 0.0}


def sts():
    global _sts
    if _sts is None:
        # GetWebIdentityToken is not served by the STS global endpoint.
        _sts = boto3.client("sts", region_name=REGION, endpoint_url=f"https://sts.{REGION}.amazonaws.com")
    return _sts


class StepError(Exception):
    """A step of the handshake failed. `detail` is for logs and operators, not end users."""

    def __init__(self, step, status=None, detail=None):
        super().__init__(step)
        self.step = step
        self.status = status
        self.detail = detail or {}


def missing_config():
    names = {"IIDP_TENANT_ID": TENANT_ID, "IIDP_CLIENT_ID": CLIENT_ID, "IIDP_SCOPE": SCOPE, "IIDP_GATEWAY_URL": GATEWAY_URL}
    return [name for name, value in names.items() if not value]


# ------------------------------------------------------------------ HTTP helpers

def read_body(resp, reply_id=None):
    """Reads a response body. For an event stream with a reply_id, stops as soon as the
    event carrying that JSON-RPC id has arrived: a streamable-HTTP server may keep the
    stream open after replying, so waiting for the end would only hit the timeout."""
    if reply_id is None or "text/event-stream" not in (resp.headers.get("Content-Type") or ""):
        return resp.read()
    seen, data = [], []
    for raw_line in iter(resp.readline, b""):
        seen.append(raw_line)
        line = raw_line.decode("utf-8", "replace").rstrip("\r\n")
        if line.startswith("data:"):
            data.append(line[5:].lstrip())
        elif not line and data:
            try:
                message = json.loads("\n".join(data))
            except ValueError:
                message = None
            data = []
            if isinstance(message, dict) and message.get("id") == reply_id:
                break
    return b"".join(seen)


def http(method, url, step, body=None, headers=None, timeout=HTTP_TIMEOUT, reply_id=None):
    request = urllib.request.Request(url, data=body, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as resp:
            return resp.status, resp.headers, read_body(resp, reply_id)
    except urllib.error.HTTPError as exc:
        return exc.code, exc.headers, exc.read()
    except (urllib.error.URLError, OSError) as exc:
        raise StepError(step, None, {"network_error": str(getattr(exc, "reason", exc))[:200]}) from None


def parse_json(raw):
    try:
        value = json.loads(raw or b"{}")
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


def upstream_detail(headers, raw):
    detail = {}
    challenge = headers.get("WWW-Authenticate") if headers else None
    if challenge:
        detail["www_authenticate"] = challenge[:300]
    if raw:
        detail["body"] = raw[:300].decode("utf-8", "replace")
    return detail


def jwt_claims(token):
    payload = token.split(".")[1]
    payload += "=" * (-len(payload) % 4)
    return json.loads(base64.urlsafe_b64decode(payload))


# ------------------------------------------------------------------ step 1 + 2: tokens

def mint_assertion():
    try:
        return sts().get_web_identity_token(
            Audience=[AUDIENCE], SigningAlgorithm="RS256", DurationSeconds=300,
        )["WebIdentityToken"]
    except Exception as exc:  # botocore errors; keep only the code
        code = getattr(exc, "response", {}).get("Error", {}).get("Code") or type(exc).__name__
        raise StepError("aws_token", None, {"error": code}) from None


def entra_token():
    """Returns (access_token, from_cache)."""
    now = time.time()
    if _token_cache["value"] and _token_cache["expires_at"] - 300 > now:
        return _token_cache["value"], True
    form = urllib.parse.urlencode({
        "grant_type": "client_credentials",
        "client_id": CLIENT_ID,
        "scope": SCOPE,
        "client_assertion_type": "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
        "client_assertion": mint_assertion(),
    }).encode()
    status, _headers, raw = http(
        "POST", f"https://login.microsoftonline.com/{TENANT_ID}/oauth2/v2.0/token", "entra_token",
        form, {"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"},
    )
    data = parse_json(raw)
    if status != 200 or not data.get("access_token"):
        description = (data.get("error_description") or "").splitlines()
        raise StepError("entra_token", status, {
            "error": data.get("error"),
            "error_codes": data.get("error_codes"),
            "description": description[0][:300] if description else None,
        })
    _token_cache.update(value=data["access_token"], expires_at=now + int(data.get("expires_in") or 0))
    return data["access_token"], False


# ------------------------------------------------------------------ step 3: MCP

def mcp_messages(content_type, raw):
    text = (raw or b"").decode("utf-8", "replace")
    if "text/event-stream" in (content_type or ""):
        messages = []
        for block in text.replace("\r\n", "\n").split("\n\n"):
            data = "\n".join(line[5:].lstrip() for line in block.split("\n") if line.startswith("data:"))
            if data:
                try:
                    messages.append(json.loads(data))
                except ValueError:
                    pass
        return messages
    if not text.strip():
        return []
    parsed = json.loads(text)
    return parsed if isinstance(parsed, list) else [parsed]


def rpc(url, headers, payload, step, timeout=HTTP_TIMEOUT):
    status, resp_headers, raw = http("POST", url, step, json.dumps(payload).encode(), headers, timeout,
                                     reply_id=payload.get("id"))
    if "id" not in payload:  # a notification: no result expected
        if status not in (200, 202, 204):
            raise StepError(step, status, upstream_detail(resp_headers, raw))
        return resp_headers, None
    if status != 200:
        raise StepError(step, status, upstream_detail(resp_headers, raw))
    try:
        messages = mcp_messages(resp_headers.get("Content-Type"), raw)
    except ValueError:
        raise StepError(step, status, {"error": "response is not JSON"}) from None
    for message in messages:
        if isinstance(message, dict) and message.get("id") == payload["id"]:
            if "error" in message:
                error = message["error"] or {}
                raise StepError(step, status, {"rpc_error": {"code": error.get("code"), "message": str(error.get("message"))[:300]}})
            return resp_headers, message.get("result") or {}
    raise StepError(step, status, {"error": "no reply to the request"})


def call_gateway(access_token, method, params, gateway_url):
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    resp_headers, init = rpc(gateway_url, headers, {
        "jsonrpc": "2.0", "id": 1, "method": "initialize",
        "params": {"protocolVersion": MCP_PROTOCOL, "capabilities": {}, "clientInfo": {"name": "pankgraph", "version": "1.0"}},
    }, "mcp_initialize", INIT_TIMEOUT)
    session = resp_headers.get("Mcp-Session-Id")
    if session:
        headers["Mcp-Session-Id"] = session
    headers["MCP-Protocol-Version"] = init.get("protocolVersion") or MCP_PROTOCOL
    rpc(gateway_url, headers, {"jsonrpc": "2.0", "method": "notifications/initialized"}, "mcp_initialized")
    _h, result = rpc(gateway_url, headers, {"jsonrpc": "2.0", "id": 2, "method": method, "params": params},
                     "mcp_" + method.replace("/", "_"))
    if session:
        try:
            http("DELETE", gateway_url, "mcp_close", headers=headers)
        except StepError:
            pass
    return {"server": init.get("serverInfo"), "protocol": headers["MCP-Protocol-Version"]}, result


def run(list_tools=False, gateway_url=None):
    method, params = ("tools/list", {}) if list_tools else ("tools/call", {"name": TOOL, "arguments": {}})
    url = gateway_url or GATEWAY_URL
    token, cached = entra_token()
    try:
        return call_gateway(token, method, params, url)
    except StepError as exc:
        if not (cached and exc.step == "mcp_initialize" and exc.status == 401):
            raise
        _token_cache.update(value=None, expires_at=0.0)   # cached token was refused: get a fresh one once
        token, _ = entra_token()
        return call_gateway(token, method, params, url)


def tool_output(result):
    texts, used = [], 0
    for item in result.get("content") or []:
        if isinstance(item, dict) and item.get("type") == "text":
            text = str(item.get("text", ""))[: max(0, MAX_TEXT - used)]
            used += len(text)
            texts.append(text)
    return {
        "is_error": bool(result.get("isError")),
        "text": texts,
        "structured": result.get("structuredContent"),
    }


# ------------------------------------------------------------------ entry points

def response(status, body):
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json", "cache-control": "no-store"},
        "body": json.dumps(body),
    }


def caller(event):
    claims = (((event.get("requestContext") or {}).get("authorizer") or {}).get("jwt") or {}).get("claims") or {}
    if claims.get("token_use") != "access" or claims.get("client_id") != APP_CLIENT_ID or not claims.get("sub"):
        return None
    return claims["sub"]


def api(event):
    route = event.get("routeKey", "")
    sub = caller(event)
    started = time.time()
    if sub is None:
        result, step = response(401, {"error": "Sign in to connect to IIDP."}), None
    elif route != ROUTE:
        result, step = response(404, {"error": "Not found."}), None
    elif missing_config():
        result, step = response(503, {"error": "The IIDP connection is not set up yet."}), "config"
    else:
        step = None
        try:
            server, out = run()
            result = response(200, {"ok": True, "tool": TOOL, "server": server.get("server"), **tool_output(out)})
        except StepError as exc:
            step = exc.step
            log.warning(json.dumps({"route": route, "sub": sub, "step": exc.step, "upstream_status": exc.status, "detail": exc.detail}))
            result = response(502, {
                "ok": False, "step": exc.step, "upstream_status": exc.status,
                "error": USER_MESSAGES.get(exc.step, "The IIDP connection failed."),
            })
    log.info(json.dumps({"route": route, "sub": sub, "status": result["statusCode"], "step": step,
                         "elapsed_ms": int((time.time() - started) * 1000)}))
    return result


def egress_ip():
    try:
        with urllib.request.urlopen("https://checkip.amazonaws.com", timeout=5) as resp:
            return resp.read().decode().strip()
    except OSError as exc:
        return f"unknown ({exc})"


def probe():
    """Unauthenticated requests that show whether the gateway is reachable from here and
    where its MCP endpoint is, without any token: 401 = reachable, 403 = likely the IP
    allow-list, 404 = wrong path."""
    parts = urllib.parse.urlsplit(GATEWAY_URL)
    base = f"{parts.scheme}://{parts.netloc}"
    init = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
        "protocolVersion": MCP_PROTOCOL, "capabilities": {}, "clientInfo": {"name": "pankgraph", "version": "1.0"}}}).encode()
    checks = [
        ("POST", GATEWAY_URL, init),
        ("GET", f"{base}/.well-known/oauth-protected-resource{parts.path}", None),
        ("GET", f"{base}/.well-known/oauth-protected-resource", None),
    ]
    out = []
    for method, url, body in checks:
        headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"} if body else {}
        try:
            status, resp_headers, raw = http(method, url, "probe", body, headers, timeout=20)
            out.append({"request": f"{method} {urllib.parse.urlsplit(url).path}", "status": status, **upstream_detail(resp_headers, raw)})
        except StepError as exc:
            out.append({"request": f"{method} {urllib.parse.urlsplit(url).path}", "status": None, **exc.detail})
    return out


def operator(event):
    missing = missing_config()
    if missing:
        return {"ok": False, "error": "missing configuration", "missing": missing}
    if event.get("probe"):
        return {"egress_ip": egress_ip(), "probe": probe()}
    gateway_url = event.get("gateway_url")
    if gateway_url and urllib.parse.urlsplit(gateway_url).netloc != urllib.parse.urlsplit(GATEWAY_URL).netloc:
        return {"ok": False, "error": "gateway_url must be on the configured gateway host"}
    out = {}
    if event.get("diagnostics"):
        out["egress_ip"] = egress_ip()
        try:
            claims = jwt_claims(mint_assertion())
            out["aws_token"] = {k: claims.get(k) for k in ("iss", "sub", "aud", "exp", "iat")}
        except StepError as exc:
            out["aws_token"] = {"error": exc.detail}
    started = time.time()
    try:
        server, result = run(list_tools=bool(event.get("list_tools")), gateway_url=gateway_url)
        out.update(ok=True, **server)
        if event.get("list_tools"):
            out["tools"] = [{"name": t.get("name"), "description": t.get("description"), "input_schema": t.get("inputSchema")}
                            for t in result.get("tools") or []]
        else:
            out.update(tool=TOOL, **tool_output(result))
    except StepError as exc:
        out.update(ok=False, step=exc.step, upstream_status=exc.status, detail=exc.detail)
    out["elapsed_ms"] = int((time.time() - started) * 1000)
    log.info(json.dumps({"route": "direct-invoke", "ok": out["ok"], "step": out.get("step"), "upstream_status": out.get("upstream_status")}))
    return out


def lambda_handler(event, _context):
    event = event or {}
    if "requestContext" in event:
        return api(event)
    return operator(event)
