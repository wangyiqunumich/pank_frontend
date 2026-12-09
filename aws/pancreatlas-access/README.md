# PanKgraph → Pancreatlas access log

Pancreatlas has no login of its own. To deter bulk downloading ("data sweeping"), PanKgraph requires sign-in to open a Pancreatlas link and records each one. Users see their own history on the **Pancreatlas access history** page (`/account/pancreatlas-history`); the Profile page shows only their counts and a link to it. PanKgraph admins review heavy use with `report.py`.

## What happens when a user opens a Pancreatlas link

1. The user clicks a `PancreatlasLink` on a PanKgraph page (`src/pancreatlas/PancreatlasLink.js`).
   - Signed out: the link says "Sign in to open in Pancreatlas" and starts sign-in.
   - Signed in: the browser opens a blank tab right away, so pop-up blockers allow it.
2. The page sends `POST /me/pancreatlas/access` with `{url, label_groups, source_path}`.
3. Lambda `pankgraph-pancreatlas-access` checks the URL is https on `pancreatlas.org` or `www.pancreatlas.org`. It then stores the record and returns the URL to open.
4. The blank tab goes to Pancreatlas. If the record could not be saved, the tab closes and Pancreatlas is not opened.

Pancreatlas is public, so this records only views that start from PanKgraph. It cannot see someone who goes to pancreatlas.org directly, or what they do after the first page. If Pancreatlas later checks a signed token in the link, step 3 is where PanKgraph would add it.

## What is stored

Table `pankgraph-pancreatlas-access` (on-demand, deletion protection and point-in-time recovery on). Records are kept indefinitely: there is no TTL.

| Item | Key | Fields |
| --- | --- | --- |
| One opened link | `user_id` = Cognito `sub`, `sk` = `access#<time>#<id>` | `url`, `label_groups` (only when sent), `source_path` (the PanKgraph page), `ip`, `user_agent`, `logged_at`, `day`, `resource_type`, `dataset_id`, `image_id`, `omics_id`, `day_views`, `flagged` |
| That user's count for a UTC day | `user_id`, `sk` = `day#YYYY-MM-DD` | `views`, `count_day`, `first_at`, `last_at` |

- `resource_type`, `dataset_id`, `image_id` and `omics_id` are read from the URL, using Pancreatlas's public routes:
  - `/datasets/<dataset>/explore/<image>` and `/explore-all-images/<image>` are images
  - `/datasets/<dataset>/explore/omics/<id>` is omics
  - other `/datasets/<dataset>/…` pages are datasets
  - anything else is a page
- The images themselves are never stored, only the link.
- `label_groups` is optional: the Pancreatlas cell types shown, for example `beta cells`. It is stored only when the link sends some, and is not shown on the Profile page. How Pancreatlas puts them into a URL is not known yet, so the page sends them as a separate list.
- GSI `by-day` (`count_day`, `views`) holds only the day counts. It lists the heaviest users for any day.

## Heavy use

When a user opens more than `SWEEP_DAILY_THRESHOLD` links (300 by default) in a UTC day:
- the records after that are marked `flagged: true`
- the Lambda logs one warning, `{"event": "pancreatlas_heavy_use", ...}`

Nothing is blocked, and the user is not told. "Normal research use" isn't defined yet. Set the threshold in `config.env` and re-run `setup.sh`.

## API

Both routes are on the PanKgraph user API (the same one as `/me/profile`) and need `Authorization: Bearer <access token>` from the PanKgraph app client.

- `POST /me/pancreatlas/access` `{url, label_groups?, source_path?}`
  - **201** `{access_id, logged_at, url, today_views}`
  - **400** for a non-Pancreatlas URL or a bad field
- `GET /me/pancreatlas/access?limit=20&before=YYYY-MM-DD&cursor=…`
  - `before` (optional) starts the list at the end of that UTC day; the history page's "Go to date" uses it
  - **200** `{items, next_cursor, summary}`: the caller's own records, newest first
  - `summary` is `{today, last_30_days}` and comes on the first page only
  - Records leave out `ip`, `user_agent` and `flagged`; those are for admins
  - The cursor can only page through the caller's own records

## Admin report

```bash
python report.py day                      # today's heaviest accounts, FLAGGED above the threshold
python report.py day 2026-12-09 --top 50
python report.py user someone@example.org --since 2026-12-01   # records with IP and browser
```

The script uses your own AWS credentials, and needs read access to this table and to `pankgraph-users` for emails.

## Deploy

```bash
cp config.env.example config.env   # account, VPC, subnets
./setup.sh
```

`setup.sh` can be re-run. It:
- creates the table, log group (90 days), security group (no inbound, outbound 443 only) and role
- deploys the Lambda into the PanKgraph private subnets
- adds the two routes behind the Cognito authorizer
- adds `POST` to the API's CORS methods

## Test

```bash
python3 -m unittest discover -s aws/pancreatlas-access -p 'test_*.py'   # needs boto3; DynamoDB is faked
CI=true npx react-scripts test --watchAll=false src/pancreatlas
```

## Not done yet

- No PanKgraph page links to Pancreatlas yet. Use `<PancreatlasLink href={pancreatlasImageUrl({datasetId, imageId})} labelGroups={['beta cells']} />` once the links are known. `labelGroups` (Pancreatlas cell types) is optional.
- There are no alarms on the heavy-use warning. A CloudWatch metric filter on `pancreatlas_heavy_use` could feed one.
