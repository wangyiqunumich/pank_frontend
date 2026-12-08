"""Unit tests for handler.py with in-memory fakes (no AWS calls).

Run: python3 -I -m unittest discover -s aws/user-profile -p 'test_*.py'
"""
import json
import os
import re
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import handler  # noqa: E402
from botocore.exceptions import ClientError  # noqa: E402


class FakeTable:
    """Implements just enough of UpdateExpression for the handler's SET/REMOVE form."""

    def __init__(self):
        self.items = {}

    def get_item(self, Key, ConsistentRead=False):
        item = self.items.get(Key["user_id"])
        return {"Item": dict(item)} if item else {}

    def update_item(self, Key, UpdateExpression, ExpressionAttributeNames, ExpressionAttributeValues, ReturnValues):
        item = self.items.setdefault(Key["user_id"], {"user_id": Key["user_id"]})
        set_part, _, remove_part = UpdateExpression.partition(" REMOVE ")
        for clause in re.split(r",\s*(?![^()]*\))", set_part[len("SET "):]):
            left, right = [s.strip() for s in clause.split("=", 1)]
            name = ExpressionAttributeNames[left]
            if right.startswith("if_not_exists"):
                value_key = right.split(",")[1].strip(" )")
                item.setdefault(name, ExpressionAttributeValues[value_key])
            else:
                item[name] = ExpressionAttributeValues[right]
        if remove_part:
            for ref in remove_part.split(", "):
                item.pop(ExpressionAttributeNames[ref.strip()], None)
        return {"Attributes": dict(item)}


class FakeIdp:
    def __init__(self):
        self.users = {"user-1": {"email": "a@example.org", "email_verified": "true"}}
        self.calls = []

    def admin_get_user(self, UserPoolId, Username):
        if Username not in self.users:
            raise ClientError({"Error": {"Code": "UserNotFoundException"}}, "AdminGetUser")
        return {"UserAttributes": [{"Name": k, "Value": v} for k, v in self.users[Username].items()]}

    def admin_update_user_attributes(self, UserPoolId, Username, UserAttributes):
        self.calls.append(("update", UserAttributes))
        for a in UserAttributes:
            self.users[Username][a["Name"]] = a["Value"]

    def admin_delete_user_attributes(self, UserPoolId, Username, UserAttributeNames):
        self.calls.append(("delete", UserAttributeNames))
        for n in UserAttributeNames:
            self.users[Username].pop(n, None)


def event(route, body=None, claims=None):
    claims = claims if claims is not None else {
        "sub": "sub-1", "username": "user-1", "token_use": "access", "client_id": handler.APP_CLIENT_ID,
    }
    return {
        "routeKey": route,
        "body": None if body is None else json.dumps(body),
        "requestContext": {"authorizer": {"jwt": {"claims": claims}}},
    }


class HandlerTests(unittest.TestCase):
    def setUp(self):
        handler._table = FakeTable()
        handler._idp = FakeIdp()

    def call(self, *args, **kwargs):
        out = handler.lambda_handler(event(*args, **kwargs), None)
        return out["statusCode"], json.loads(out["body"])

    def test_get_before_first_save(self):
        status, body = self.call("GET /me/profile")
        self.assertEqual(status, 200)
        self.assertFalse(body["exists"])
        self.assertEqual(body["profile"]["email"], "a@example.org")
        self.assertIsNone(body["profile"]["orcid"])

    def test_put_then_get(self):
        status, body = self.call("PUT /me/profile", {
            "first_name": "  Ada ", "last_name": "Lovelace", "orcid": "https://orcid.org/0000-0002-1825-0097", "sector": "Academia",
        })
        self.assertEqual(status, 200, body)
        p = body["profile"]
        self.assertEqual((p["first_name"], p["last_name"], p["orcid"], p["sector"]), ("Ada", "Lovelace", "0000-0002-1825-0097", "academia"))
        self.assertFalse(p["orcid_verified"])
        self.assertTrue(p["email_verified"])
        self.assertEqual(handler._idp.users["user-1"]["given_name"], "Ada")
        status, body = self.call("GET /me/profile")
        self.assertTrue(body["exists"])
        self.assertEqual(body["profile"]["created_at"], p["created_at"])

    def test_partial_update_and_clear(self):
        self.call("PUT /me/profile", {"first_name": "Ada", "orcid": "0000-0002-1825-0097", "sector": "industry"})
        status, body = self.call("PUT /me/profile", {"orcid": "", "first_name": None})
        self.assertEqual(status, 200)
        self.assertIsNone(body["profile"]["orcid"])
        self.assertIsNone(body["profile"]["first_name"])
        self.assertEqual(body["profile"]["sector"], "industry")
        self.assertNotIn("given_name", handler._idp.users["user-1"])

    def test_orcid_checksum_and_x(self):
        self.assertEqual(handler.normalize_orcid("0000-0002-1694-233X"), "0000-0002-1694-233X")
        self.assertEqual(handler.normalize_orcid("000000021694233x"), "0000-0002-1694-233X")
        status, body = self.call("PUT /me/profile", {"orcid": "0000-0002-1825-0098"})
        self.assertEqual(status, 400)
        self.assertIn("typo", body["error"])
        status, _ = self.call("PUT /me/profile", {"orcid": "1234"})
        self.assertEqual(status, 400)
        arabic_indic = "".join(chr(0x0660 + int(c)) if c.isdigit() else c for c in "0000-0002-1825-0097")
        status, _ = self.call("PUT /me/profile", {"orcid": arabic_indic})
        self.assertEqual(status, 400)

    def test_rejects_unknown_and_server_fields(self):
        for bad in ({"orcid_verified": True}, {"email": "x@y.z"}, {"user_id": "other"}, {"role": "admin"}):
            status, _ = self.call("PUT /me/profile", bad)
            self.assertEqual(status, 400, bad)

    def test_rejects_bad_values(self):
        for bad in ({"sector": "government"}, {"first_name": "x" * 101}, {"last_name": 5}, {"first_name": "a\u0000b"}):
            status, _ = self.call("PUT /me/profile", bad)
            self.assertEqual(status, 400, bad)

    def test_rejects_non_object_body(self):
        out = handler.lambda_handler({**event("PUT /me/profile"), "body": "[1,2]"}, None)
        self.assertEqual(out["statusCode"], 400)
        out = handler.lambda_handler({**event("PUT /me/profile"), "body": "not json"}, None)
        self.assertEqual(out["statusCode"], 400)

    def test_rejects_id_tokens_and_other_clients(self):
        for claims in ({}, {"sub": "s", "token_use": "id", "client_id": handler.APP_CLIENT_ID},
                       {"sub": "s", "token_use": "access", "client_id": "other-client"}):
            out = handler.lambda_handler(event("GET /me/profile", claims=claims), None)
            self.assertEqual(out["statusCode"], 401, claims)

    def test_changed_orcid_resets_verification(self):
        self.call("PUT /me/profile", {"orcid": "0000-0002-1825-0097"})
        handler._table.items["sub-1"]["orcid_verified"] = True  # as if verified later
        _, body = self.call("PUT /me/profile", {"sector": "other"})
        self.assertTrue(body["profile"]["orcid_verified"])
        _, body = self.call("PUT /me/profile", {"orcid": "0000-0002-1694-233X"})
        self.assertFalse(body["profile"]["orcid_verified"])

    def test_deleted_cognito_user(self):
        out = handler.lambda_handler(event("GET /me/profile", claims={
            "sub": "s", "username": "gone", "token_use": "access", "client_id": handler.APP_CLIENT_ID}), None)
        self.assertEqual(out["statusCode"], 401)

    def test_unknown_route(self):
        status, _ = self.call("DELETE /me/profile")
        self.assertEqual(status, 404)


if __name__ == "__main__":
    unittest.main()
