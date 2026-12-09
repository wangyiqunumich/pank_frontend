"""Unit tests for the Pancreatlas access log Lambda. DynamoDB is replaced by an in-memory fake."""
import json
import os
import sys
import unittest
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from unittest import mock

os.environ.update({"APP_CLIENT_ID": "app-1", "SWEEP_DAILY_THRESHOLD": "3"})
sys.path.insert(0, os.path.dirname(__file__))
import handler  # noqa: E402

CLAIMS = {"token_use": "access", "client_id": "app-1", "sub": "user-a"}
IMAGE = "https://www.pancreatlas.org/datasets/1138/explore/24015"


class FakeTable:
    """Supports exactly the calls the handler makes."""

    def __init__(self):
        self.items = {}

    def update_item(self, Key, ExpressionAttributeValues, **_):
        item = self.items.setdefault((Key["user_id"], Key["sk"]), dict(Key))
        item["views"] = item.get("views", Decimal(0)) + ExpressionAttributeValues[":one"]
        item["count_day"] = ExpressionAttributeValues[":day"]
        item.setdefault("first_at", ExpressionAttributeValues[":at"])
        item["last_at"] = ExpressionAttributeValues[":at"]
        return {"Attributes": {"views": item["views"]}}

    def put_item(self, Item):
        self.items[(Item["user_id"], Item["sk"])] = dict(Item)

    def query(self, KeyConditionExpression, ExpressionAttributeValues, ScanIndexForward=True, Limit=None,
              ExclusiveStartKey=None):
        values = ExpressionAttributeValues
        rows = sorted((item for (user, _), item in self.items.items() if user == values[":u"]),
                      key=lambda item: item["sk"], reverse=not ScanIndexForward)
        if "begins_with" in KeyConditionExpression:
            rows = [r for r in rows if r["sk"].startswith(values[":p"])]
        else:
            rows = [r for r in rows if values[":a"] <= r["sk"] <= values[":b"]]
        if ExclusiveStartKey:
            assert ExclusiveStartKey["user_id"] == values[":u"]
            start = ExclusiveStartKey["sk"]
            rows = [r for r in rows if (r["sk"] < start if not ScanIndexForward else r["sk"] > start)]
        out = {"Items": rows[:Limit] if Limit else rows}
        if Limit and len(rows) > Limit:
            out["LastEvaluatedKey"] = {"user_id": values[":u"], "sk": rows[Limit - 1]["sk"]}
        return out


def event(route, claims=CLAIMS, body=None, params=None):
    return {
        "routeKey": route,
        "body": None if body is None else json.dumps(body),
        "queryStringParameters": params,
        "requestContext": {
            "authorizer": {"jwt": {"claims": claims}},
            "http": {"sourceIp": "198.51.100.7", "userAgent": "Mozilla/5.0 Test"},
        },
    }


class AccessLogTest(unittest.TestCase):
    def setUp(self):
        self.table = FakeTable()
        patcher = mock.patch.object(handler, "table", return_value=self.table)
        patcher.start()
        self.addCleanup(patcher.stop)
        # Each write gets its own millisecond, as real clicks do.
        start = datetime.now(timezone.utc).replace(hour=12, minute=0, second=0, microsecond=0)
        ticks = (start + timedelta(milliseconds=i) for i in range(10_000))
        clock = mock.patch.object(handler, "now", side_effect=lambda: next(ticks))
        clock.start()
        self.addCleanup(clock.stop)

    def call(self, *args, **kwargs):
        result = handler.lambda_handler(event(*args, **kwargs), None)
        return result["statusCode"], json.loads(result["body"])

    def post(self, body, claims=CLAIMS):
        return self.call("POST /me/pancreatlas/access", claims=claims, body=body)

    def accesses(self, user="user-a"):
        return [item for (u, sk), item in self.items_sorted() if u == user and sk.startswith("access#")]

    def items_sorted(self):
        return sorted(self.table.items.items())

    def test_only_access_tokens_from_our_app(self):
        for claims in ({}, {**CLAIMS, "token_use": "id"}, {**CLAIMS, "client_id": "other"}):
            status, _ = self.post({"url": IMAGE}, claims=claims)
            self.assertEqual(status, 401)
        self.assertEqual(self.table.items, {})

    def test_records_the_link_page_source_ip_and_browser(self):
        status, body = self.post({"url": IMAGE, "label_groups": [" beta  cells", "alpha cells", "alpha cells"],
                                  "source_path": "/result?q=INS"})
        self.assertEqual(status, 201)
        self.assertEqual(body["url"], IMAGE)
        self.assertEqual(body["today_views"], 1)
        [item] = self.accesses()
        self.assertEqual(item["url"], IMAGE)
        self.assertEqual(item["resource_type"], "image")
        self.assertEqual((item["dataset_id"], item["image_id"]), ("1138", "24015"))
        self.assertEqual(item["label_groups"], ["beta cells", "alpha cells"])
        self.assertEqual(item["source_path"], "/result?q=INS")
        self.assertEqual(item["ip"], "198.51.100.7")
        self.assertEqual(item["user_agent"], "Mozilla/5.0 Test")
        self.assertFalse(item["flagged"])
        self.assertTrue(item["sk"].startswith("access#" + item["logged_at"]))

    def test_label_groups_are_optional_and_not_stored_when_absent(self):
        self.assertEqual(self.post({"url": IMAGE})[0], 201)
        self.assertEqual(self.post({"url": IMAGE, "label_groups": []})[0], 201)
        for item in self.accesses():
            self.assertNotIn("label_groups", item)

    def test_reads_pancreatlas_page_types(self):
        cases = {
            "https://pancreatlas.org/explore-all-images/77": {"resource_type": "image", "image_id": "77"},
            "https://www.pancreatlas.org/datasets/1138/explore/omics/13": {"resource_type": "omics", "dataset_id": "1138", "omics_id": "13"},
            "https://www.pancreatlas.org/datasets/1138/explore": {"resource_type": "dataset", "dataset_id": "1138"},
            "https://www.pancreatlas.org/about": {"resource_type": "page"},
        }
        for url, expected in cases.items():
            self.assertEqual(handler.describe(handler.clean_url(url)[1]), expected, url)

    def test_rejects_links_that_are_not_pancreatlas(self):
        bad = [None, "", "http://www.pancreatlas.org/x", "https://evil.test/x", "https://pancreatlas.org.evil.test/",
               "https://user:pw@www.pancreatlas.org/", "https://www.pancreatlas.org:8443/", "javascript:alert(1)",
               "https://www.pancreatlas.org/a b", "https://www.pancreatlas.org/" + "x" * 2100]
        for url in bad:
            status, body = self.post({"url": url})
            self.assertEqual(status, 400, url)
        status, body = self.post({"url": IMAGE, "image": "raw"})
        self.assertEqual((status, body["error"]), (400, "Unknown field(s): image."))
        for source in ("//evil.test", "https://pankgraph.org/x", "/a b"):
            self.assertEqual(self.post({"url": IMAGE, "source_path": source})[0], 400, source)
        self.assertEqual(self.post({"url": IMAGE, "label_groups": "beta"})[0], 400)
        self.assertEqual(handler.clean_source_path("/result?q=" + "x" * 600), "/result?q=" + "x" * 502)
        self.assertEqual(self.post({"url": IMAGE, "label_groups": ["x"] * 21})[0], 400)
        self.assertEqual(self.accesses(), [])

    def test_heavy_use_is_flagged_once_and_never_blocked(self):
        with self.assertLogs(level="WARNING") as logs:
            results = [self.post({"url": IMAGE}) for _ in range(5)]
        self.assertTrue(all(status == 201 for status, _ in results))
        self.assertEqual([body["today_views"] for _, body in results], [1, 2, 3, 4, 5])
        self.assertEqual([item["flagged"] for item in self.accesses()], [False, False, False, True, True])
        warnings = [line for line in logs.output if "pancreatlas_heavy_use" in line]
        self.assertEqual(len(warnings), 1)
        self.assertNotIn("198.51.100.7", warnings[0])
        day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        counter = self.table.items[("user-a", f"day#{day}")]
        self.assertEqual((counter["views"], counter["count_day"]), (5, day))

    def test_history_is_newest_first_paged_and_hides_ip_and_browser(self):
        for i in range(3):
            self.post({"url": f"https://www.pancreatlas.org/explore-all-images/{i}", "source_path": f"/p{i}"})
        self.post({"url": IMAGE}, claims={**CLAIMS, "sub": "user-b"})

        status, page1 = self.call("GET /me/pancreatlas/access", params={"limit": "2"})
        self.assertEqual(status, 200)
        self.assertEqual([i["image_id"] for i in page1["items"]], ["2", "1"])
        self.assertEqual(page1["summary"], {"today": 3, "last_30_days": 3})
        for item in page1["items"]:
            self.assertNotIn("ip", item)
            self.assertNotIn("user_agent", item)
            self.assertNotIn("flagged", item)
        self.assertTrue(page1["next_cursor"])

        status, page2 = self.call("GET /me/pancreatlas/access", params={"limit": "2", "cursor": page1["next_cursor"]})
        self.assertEqual([i["image_id"] for i in page2["items"]], ["0"])
        self.assertIsNone(page2["next_cursor"])
        self.assertNotIn("summary", page2)

    def test_history_can_start_from_a_date(self):
        for day in ("2026-01-05", "2026-01-06", "2026-01-07"):
            for n in (1, 2):
                sk = f"access#{day}T0{n}:00:00.000Z#{day}{n}"
                self.table.items[("user-a", sk)] = {"user_id": "user-a", "sk": sk, "access_id": f"{day}-{n}",
                                                    "logged_at": sk[7:31], "url": IMAGE, "ip": "198.51.100.7"}
        status, page1 = self.call("GET /me/pancreatlas/access", params={"before": "2026-01-06", "limit": "3"})
        self.assertEqual(status, 200)
        self.assertEqual([i["access_id"] for i in page1["items"]], ["2026-01-06-2", "2026-01-06-1", "2026-01-05-2"])
        status, page2 = self.call("GET /me/pancreatlas/access",
                                  params={"before": "2026-01-06", "limit": "3", "cursor": page1["next_cursor"]})
        self.assertEqual([i["access_id"] for i in page2["items"]], ["2026-01-05-1"])
        self.assertIsNone(page2["next_cursor"])
        for bad in ("2026-13-01", "yesterday", "2026-1-6", "2026-01-06T00:00"):
            self.assertEqual(self.call("GET /me/pancreatlas/access", params={"before": bad})[0], 400, bad)

    def test_cursor_cannot_reach_another_user(self):
        self.post({"url": IMAGE}, claims={**CLAIMS, "sub": "user-b"})
        import base64
        forged = base64.urlsafe_b64encode(b"access#9999").decode().rstrip("=")
        status, body = self.call("GET /me/pancreatlas/access", params={"cursor": forged})
        self.assertEqual(status, 200)
        self.assertEqual(body["items"], [])
        bad = base64.urlsafe_b64encode(b"day#2026-12-09").decode()
        self.assertEqual(self.call("GET /me/pancreatlas/access", params={"cursor": bad})[0], 400)
        self.assertEqual(self.call("GET /me/pancreatlas/access", params={"cursor": "%%%"})[0], 400)

    def test_unknown_route_is_404(self):
        self.assertEqual(self.call("DELETE /me/pancreatlas/access")[0], 404)


if __name__ == "__main__":
    unittest.main()
