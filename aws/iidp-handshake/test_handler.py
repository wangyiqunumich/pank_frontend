"""Unit tests for the IIDP handshake Lambda. Network and STS are replaced by fakes."""
import json
import os
import sys
import unittest
import urllib.parse
from email.message import Message
from unittest import mock

os.environ.update({
    "IIDP_TENANT_ID": "tenant-1",
    "IIDP_CLIENT_ID": "client-1",
    "IIDP_SCOPE": "api://gateway/.default",
    "IIDP_GATEWAY_URL": "https://gateway.test/mcp",
    "APP_CLIENT_ID": "app-1",
})
sys.path.insert(0, os.path.dirname(__file__))
import handler  # noqa: E402

CLAIMS = {"token_use": "access", "client_id": "app-1", "sub": "user-sub"}


def api_event(claims=CLAIMS, route="GET /me/iidp/handshake"):
    return {"routeKey": route, "requestContext": {"authorizer": {"jwt": {"claims": claims}}}}


def make_headers(**values):
    msg = Message()
    for key, value in values.items():
        msg[key.replace("_", "-")] = value
    return msg


class FakeNet:
    """Records requests; answers Entra and the MCP gateway like the real services."""

    def __init__(self, entra_status=200, init_statuses=(200,), tool_result=None, sse=True):
        self.calls = []
        self.entra_status = entra_status
        self.init_statuses = list(init_statuses)
        self.tool_result = tool_result or {"content": [{"type": "text", "text": "fixture summary"}], "isError": False}
        self.sse = sse
        self.tokens_issued = 0

    def __call__(self, method, url, step, body=None, headers=None, timeout=None, reply_id=None):
        self.calls.append({"method": method, "url": url, "step": step, "body": body, "headers": dict(headers or {})})
        if "login.microsoftonline.com" in url:
            if self.entra_status != 200:
                return self.entra_status, make_headers(), json.dumps({
                    "error": "invalid_client", "error_codes": [70025],
                    "error_description": "AADSTS70025: no federated identity credentials.\r\nTrace ID: x"}).encode()
            self.tokens_issued += 1
            return 200, make_headers(), json.dumps({"access_token": f"entra-{self.tokens_issued}", "expires_in": 3600}).encode()
        if method == "DELETE":
            return 200, make_headers(), b""
        payload = json.loads(body)
        if payload["method"] == "initialize":
            status = self.init_statuses.pop(0) if self.init_statuses else 200
            if status != 200:
                return status, make_headers(WWW_Authenticate="Bearer"), b""
            reply = {"jsonrpc": "2.0", "id": payload["id"], "result": {"protocolVersion": "2025-06-18", "serverInfo": {"name": "consilience"}}}
            return 200, make_headers(Content_Type="text/event-stream", Mcp_Session_Id="sess-1"), f"event: message\ndata: {json.dumps(reply)}\n\n".encode()
        if payload["method"] == "notifications/initialized":
            return 202, make_headers(), b""
        reply = {"jsonrpc": "2.0", "id": payload["id"], "result": self.tool_result}
        if self.sse:
            return 200, make_headers(Content_Type="text/event-stream"), (
                ": ping\n\n" + f"data: {json.dumps(reply)}\n\n").encode()
        return 200, make_headers(Content_Type="application/json"), json.dumps(reply).encode()


class HandshakeTest(unittest.TestCase):
    def setUp(self):
        handler._token_cache.update(value=None, expires_at=0.0)
        self.sts = mock.Mock()
        self.sts.get_web_identity_token.return_value = {"WebIdentityToken": "aws.jwt.sig"}
        patcher = mock.patch.object(handler, "sts", return_value=self.sts)
        patcher.start()
        self.addCleanup(patcher.stop)

    def run_api(self, net, event=None):
        with mock.patch.object(handler, "http", net):
            result = handler.lambda_handler(event or api_event(), None)
        return result["statusCode"], json.loads(result["body"])

    def test_rejects_callers_without_an_access_token_from_our_app(self):
        net = FakeNet()
        for claims in ({}, {**CLAIMS, "token_use": "id"}, {**CLAIMS, "client_id": "other"}):
            status, _ = self.run_api(net, api_event(claims))
            self.assertEqual(status, 401)
        self.assertEqual(net.calls, [])
        self.sts.get_web_identity_token.assert_not_called()

    def test_unknown_route_is_404(self):
        status, _ = self.run_api(FakeNet(), api_event(route="GET /me/other"))
        self.assertEqual(status, 404)

    def test_missing_configuration_is_503(self):
        with mock.patch.object(handler, "GATEWAY_URL", ""):
            status, body = self.run_api(FakeNet())
        self.assertEqual(status, 503)
        self.assertIn("not set up", body["error"])

    def test_full_handshake(self):
        net = FakeNet(tool_result={"content": [{"type": "text", "text": "{\"donors\": 3}"}], "structuredContent": {"donors": 3}})
        status, body = self.run_api(net)
        self.assertEqual(status, 200)
        self.assertEqual(body["structured"], {"donors": 3})
        self.assertEqual(body["text"], ["{\"donors\": 3}"])
        self.assertFalse(body["is_error"])
        self.assertEqual(body["server"], {"name": "consilience"})

        self.sts.get_web_identity_token.assert_called_once_with(
            Audience=["api://AzureADTokenExchange"], SigningAlgorithm="RS256", DurationSeconds=300)
        entra = net.calls[0]
        self.assertEqual(entra["url"], "https://login.microsoftonline.com/tenant-1/oauth2/v2.0/token")
        form = urllib.parse.parse_qs(entra["body"].decode())
        self.assertEqual(form["grant_type"], ["client_credentials"])
        self.assertEqual(form["client_id"], ["client-1"])
        self.assertEqual(form["scope"], ["api://gateway/.default"])
        self.assertEqual(form["client_assertion"], ["aws.jwt.sig"])
        self.assertEqual(form["client_assertion_type"], ["urn:ietf:params:oauth:client-assertion-type:jwt-bearer"])

        mcp = [c for c in net.calls[1:] if c["method"] == "POST"]
        self.assertEqual([json.loads(c["body"])["method"] for c in mcp], ["initialize", "notifications/initialized", "tools/call"])
        self.assertTrue(all(c["headers"]["Authorization"] == "Bearer entra-1" for c in mcp))
        self.assertNotIn("Mcp-Session-Id", mcp[0]["headers"])
        self.assertEqual(mcp[2]["headers"]["Mcp-Session-Id"], "sess-1")
        self.assertEqual(json.loads(mcp[2]["body"])["params"], {"name": "semantic_handshake_summary", "arguments": {}})
        self.assertNotIn("entra-1", json.dumps(body))
        self.assertNotIn("aws.jwt.sig", json.dumps(body))

    def test_plain_json_replies_also_work(self):
        status, body = self.run_api(FakeNet(sse=False))
        self.assertEqual(status, 200)
        self.assertEqual(body["text"], ["fixture summary"])

    def test_entra_refusal_names_the_step_but_hides_the_detail(self):
        with self.assertLogs(level="WARNING") as logs:
            status, body = self.run_api(FakeNet(entra_status=401))
        self.assertEqual(status, 502)
        self.assertEqual(body["step"], "entra_token")
        self.assertEqual(body["upstream_status"], 401)
        self.assertNotIn("AADSTS", json.dumps(body))
        self.assertIn("70025", "\n".join(logs.output))

    def test_token_is_cached_and_refreshed_once_when_refused(self):
        net = FakeNet()
        self.run_api(net)
        self.run_api(net)
        self.assertEqual(net.tokens_issued, 1)
        net.init_statuses = [401, 200]   # the gateway refuses the cached token once
        status, _ = self.run_api(net)
        self.assertEqual(status, 200)
        self.assertEqual(net.tokens_issued, 2)

    def test_tool_errors_are_reported_not_hidden(self):
        status, body = self.run_api(FakeNet(tool_result={"content": [{"type": "text", "text": "denied"}], "isError": True}))
        self.assertEqual(status, 200)
        self.assertTrue(body["is_error"])

    def test_operator_gateway_override_must_stay_on_the_gateway_host(self):
        with mock.patch.object(handler, "http", FakeNet()):
            out = handler.lambda_handler({"gateway_url": "https://evil.test/mcp"}, None)
        self.assertFalse(out["ok"])

    def test_operator_can_list_tools(self):
        net = FakeNet(tool_result={"tools": [{"name": "semantic_handshake_summary", "inputSchema": {"type": "object"}}]})
        with mock.patch.object(handler, "http", net):
            out = handler.lambda_handler({"list_tools": True}, None)
        self.assertTrue(out["ok"])
        self.assertEqual(out["tools"][0]["name"], "semantic_handshake_summary")


class OpenStream:
    """An event-stream response that stays open after the reply, like a real gateway."""

    def __init__(self, text):
        self.headers = make_headers(Content_Type="text/event-stream")
        self.lines = [line.encode() for line in text.splitlines(keepends=True)]

    def readline(self):
        if not self.lines:
            raise TimeoutError("The read operation timed out")
        return self.lines.pop(0)

    def read(self):
        raise TimeoutError("The read operation timed out")


class ReadBodyTest(unittest.TestCase):
    def test_stops_at_the_reply_without_waiting_for_the_stream_to_close(self):
        other = {"jsonrpc": "2.0", "method": "notifications/message", "params": {}}
        reply = {"jsonrpc": "2.0", "id": 1, "result": {"serverInfo": {"name": "consilience"}}}
        resp = OpenStream(f": ping\n\ndata: {json.dumps(other)}\n\nevent: message\ndata: {json.dumps(reply)}\n\n")
        raw = handler.read_body(resp, reply_id=1)
        self.assertEqual(handler.mcp_messages("text/event-stream", raw)[-1], reply)

    def test_reads_the_whole_body_when_no_reply_is_expected(self):
        resp = mock.Mock(headers=make_headers(Content_Type="application/json"))
        resp.read.return_value = b"{}"
        self.assertEqual(handler.read_body(resp, reply_id=None), b"{}")


if __name__ == "__main__":
    unittest.main()
