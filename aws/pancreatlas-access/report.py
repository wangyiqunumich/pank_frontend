#!/usr/bin/env python3
"""Review the Pancreatlas access log (PanKgraph admins; uses your own AWS credentials).

  python report.py day [YYYY-MM-DD] [--threshold 300] [--top 20]
      Accounts with the most Pancreatlas views that UTC day (default today), heaviest first.
      Accounts above the threshold are marked FLAGGED.

  python report.py user <email or Cognito sub> [--since YYYY-MM-DD] [--limit 100]
      That account's records, newest first, with IP address and browser.

Needs boto3 and read access to pankgraph-pancreatlas-access and pankgraph-users.
"""
import argparse
import sys
from datetime import datetime, timezone

import boto3
from boto3.dynamodb.conditions import Attr, Key

REGION = "us-east-1"
ACCESS_TABLE = "pankgraph-pancreatlas-access"
USERS_TABLE = "pankgraph-users"


def tables():
    db = boto3.resource("dynamodb", region_name=REGION)
    return db.Table(ACCESS_TABLE), db.Table(USERS_TABLE)


def email_of(users, user_id, cache={}):
    if user_id not in cache:
        item = users.get_item(Key={"user_id": user_id}).get("Item") or {}
        cache[user_id] = item.get("email") or "(no profile saved)"
    return cache[user_id]


def resolve_user(users, who):
    if "@" not in who:
        return who
    wanted = who.strip().lower()
    kwargs = {"FilterExpression": Attr("email").exists(), "ProjectionExpression": "user_id, email"}
    while True:
        page = users.scan(**kwargs)
        for item in page.get("Items", []):
            if item["email"].lower() == wanted:
                return item["user_id"]
        if "LastEvaluatedKey" not in page:
            sys.exit(f"No PanKgraph profile has the email {who}. Pass the Cognito sub instead.")
        kwargs["ExclusiveStartKey"] = page["LastEvaluatedKey"]


def report_day(args):
    access, users = tables()
    day = args.day or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    rows = access.query(IndexName="by-day", KeyConditionExpression=Key("count_day").eq(day),
                        ScanIndexForward=False, Limit=args.top).get("Items", [])
    print(f"Pancreatlas views on {day} (UTC), threshold {args.threshold}/day")
    if not rows:
        print("  none")
    for row in rows:
        views = int(row["views"])
        mark = "FLAGGED" if views > args.threshold else ""
        print(f"  {views:>6}  {mark:<7}  {email_of(users, row['user_id']):<40}  {row['user_id']}  "
              f"{row.get('first_at', '')[11:19]}-{row.get('last_at', '')[11:19]}")


def report_user(args):
    access, users = tables()
    user_id = resolve_user(users, args.who)
    lower = f"access#{args.since}" if args.since else "access#"
    condition = Key("user_id").eq(user_id) & (Key("sk").between(lower, "access#~") if args.since
                                               else Key("sk").begins_with("access#"))
    rows = access.query(KeyConditionExpression=condition, ScanIndexForward=False, Limit=args.limit).get("Items", [])
    print(f"{email_of(users, user_id)}  {user_id}: {len(rows)} record(s), newest first")
    for row in rows:
        flag = " FLAGGED" if row.get("flagged") else ""
        labels = ", ".join(row.get("label_groups") or [])
        print(f"  {row['logged_at']}{flag}  {row['url']}")
        print(f"      labels: {labels or '-'}  from: {row.get('source_path', '-')}  "
              f"ip: {row.get('ip', '-')}  browser: {row.get('user_agent', '-')}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    day = sub.add_parser("day", help="heaviest accounts for one UTC day")
    day.add_argument("day", nargs="?", help="YYYY-MM-DD (default: today, UTC)")
    day.add_argument("--threshold", type=int, default=300)
    day.add_argument("--top", type=int, default=20)
    day.set_defaults(run=report_day)
    user = sub.add_parser("user", help="one account's records")
    user.add_argument("who", help="email or Cognito sub")
    user.add_argument("--since", help="YYYY-MM-DD")
    user.add_argument("--limit", type=int, default=100)
    user.set_defaults(run=report_user)
    args = parser.parse_args()
    args.run(args)


if __name__ == "__main__":
    main()
