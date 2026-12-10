# PanKgraph user profile API

Stores the optional profile of a signed-in PanKgraph user: first and last name, ORCID iD and sector. Sign-in is optional in PanKgraph. The profile exists so PanKgraph can match a user to IIDP data access by ORCID.

## Where data lives

| Data | Store |
| --- | --- |
| Email, password, email verification | Cognito user pool `pankgraph-user-login` (`us-east-1_yUEKWJIVn`). Passwords never reach this API. |
| First and last name | DynamoDB, and copied to Cognito `given_name` / `family_name` so tokens carry them |
| ORCID iD, `orcid_verified`, sector, timestamps | DynamoDB table `pankgraph-users`, one item per user, key `user_id` = Cognito `sub` |

The table is pay-per-request, with deletion protection and point-in-time recovery, and is encrypted at rest.

## API

Base URL: `https://87eoyspf5h.execute-api.us-east-1.amazonaws.com`. The frontend can override it with `REACT_APP_PROFILE_API_URL`.

Every request needs `Authorization: Bearer <access token>` from the PanKgraph app client. The JWT authorizer rejects anything else with 401, and the Lambda also rejects ID tokens.

- `GET /me/profile` returns `{"exists": bool, "profile": {...}}`. Before the first save, `exists` is `false` and the names come from Cognito.
- `PUT /me/profile` takes any of `first_name`, `last_name`, `orcid`, `sector`. Use `null` or `""` to clear a field. Unknown fields and server fields (`email`, `orcid_verified`, `user_id`, …) are rejected with 400.

Validation:
- Names are at most 100 characters, with no control characters.
- Sector is `academia`, `industry` or `other`.
- ORCID accepts `0000-0002-1825-0097`, the same without dashes, or an `orcid.org/…` URL. The format and check digit are verified. It is stored as `orcid_verified: false`, and changing it resets that flag. Confirming it through ORCID sign-in is a later step.

CORS allows `http://localhost:3000`, `https://dev.pankgraph.org` and `https://pankgraph.org`.

The same API also serves `GET /me/iidp/handshake` (see `../iidp-handshake/README.md`) and `POST`/`GET /me/pancreatlas/access` (see `../pancreatlas-access/README.md`), each from its own Lambda.

## AWS resources (us-east-1)

| Resource | Name |
| --- | --- |
| DynamoDB table | `pankgraph-users` |
| Lambda (python3.12, x86_64) | `pankgraph-user-profile` |
| IAM role | `pankgraph-user-profile-role`: Get/UpdateItem on the table; AdminGet/Update/DeleteUserAttributes on the pool; own logs; VPC access |
| Security group | `pankgraph-user-profile-sg`: no inbound, outbound TCP 443 only |
| HTTP API | `pankgraph-user-profile-api`: JWT authorizer, `$default` stage, throttled to 10 req/s (burst 20) |
| Log group | `/aws/lambda/pankgraph-user-profile`, 90-day retention. Logs record only the route and status, never profile data or tokens. |

The Lambda follows the PanKgraph convention: it runs in the PanKgraph VPC's two private subnets and reaches DynamoDB and Cognito through the shared NAT gateways.

## Deploy

```bash
cp config.env.example config.env   # fill in the account, VPC and subnets
./setup.sh                          # creates what is missing, then deploys handler.py
```

`setup.sh` can be re-run: run it again to deploy a changed `handler.py`. It writes the resource IDs to `outputs.json`, which is git-ignored.

## Test

```bash
python3 -m unittest discover -s aws/user-profile -p 'test_*.py'   # needs boto3; uses in-memory fakes
```

## Adding a profile column

Add a validator to `FIELDS` in `handler.py`. DynamoDB needs no schema change. Then add the field to `src/account/ProfilePage.js`.

## Known limits

- A sign-in lasts 7 days: the app client's refresh token is valid for 7 days from sign-in, and the app keeps the tokens in `localStorage`, so the user stays signed in across tabs and browser restarts. `SessionRenewal` (in `src/account/`) uses the refresh token to get a new 60-minute access token. After 7 days the user signs in again. The 7 days are counted from sign-in; using the site doesn't extend them.
- Signing out deletes the tokens from the browser but doesn't revoke the refresh token at Cognito. A copied refresh token keeps working until its 7 days run out.
- An access token stays valid until it expires (60 minutes), even after the user signs out. The JWT authorizer checks the signature and expiry, not revocation.
- `orcid_verified` is never set to `true` yet. Don't use the ORCID for IIDP access until the ORCID sign-in step exists.
