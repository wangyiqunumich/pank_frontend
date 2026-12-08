# PanKgraph → IIDP handshake (Consilience gateway)

Lets a signed-in PanKgraph user check the connection to IIDP. PanKgraph calls IIDP's tool `semantic_handshake_summary` through the Consilience gateway. For now IIDP returns test values, not real IIDP results.

## How a call works

1. The user's browser calls `GET /me/iidp/handshake` on the PanKgraph user API (the same API as `/me/profile`). The Cognito JWT authorizer lets only signed-in users through.
2. Lambda `pankgraph-iidp-handshake` asks AWS STS for a 5-minute token (IAM outbound identity federation, `GetWebIdentityToken`):
   - `aud`: `api://AzureADTokenExchange`
   - signing: RS256
   - `sub`: the Lambda role's ARN
3. The Lambda sends that token to IIDP's Entra ID tenant as a client assertion (client-credentials grant) and gets an access token for the gateway scope. PanKgraph stores no IIDP secret. The access token is kept in memory until 5 minutes before it expires.
4. The Lambda calls the gateway's MCP endpoint (`/mcp`, streamable HTTP): `initialize`, `notifications/initialized`, then `tools/call` with no arguments.

The Lambda runs in the PanKgraph VPC private subnets, so the gateway sees the two NAT gateway IPs that IIDP has allow-listed.

## What IIDP registers

A federated identity credential on their consumer app registration, with:

| Field | Value |
| --- | --- |
| Issuer | the account's outbound federation issuer (`aws iam get-outbound-web-identity-federation-info`) |
| Subject | `arn:aws:iam::<account>:role/pankgraph-iidp-handshake` |
| Audience | `api://AzureADTokenExchange` |

They also need the NAT gateway IPs on the gateway's allow-list.

## API

`GET /me/iidp/handshake` needs `Authorization: Bearer <access token>` from the PanKgraph app client.

- **200:** `{"ok": true, "tool", "server", "is_error", "text": [...], "structured"}`. `is_error` is true when the gateway answered but the tool reported an error.
- **502:** `{"ok": false, "step", "upstream_status", "error"}`. `step` is one of `aws_token`, `entra_token`, `mcp_initialize`, `mcp_initialized` or `mcp_tools_call`. Upstream error text is logged, not returned.
- **401:** no valid access token.
- **503:** the IIDP settings are missing.

The route is limited to 1 request/s (burst 2), because every call reaches IIDP's gateway.

## Operator checks (direct invoke, IAM only)

```bash
aws lambda invoke --function-name pankgraph-iidp-handshake --cli-binary-format raw-in-base64-out \
  --payload '{"diagnostics": true}' out.json
```

| Payload | Does |
| --- | --- |
| `{}` | Runs the handshake tool. |
| `{"list_tools": true}` | Lists the gateway's tools. |
| `{"diagnostics": true}` | Also reports the egress IP and the AWS token's `iss`, `sub` and `aud`. |
| `{"probe": true}` | Sends unauthenticated requests to the gateway only. 401 means reachable; a timeout or 403 points at the allow-list. |

Operator results include Entra's error code and trace ID, to send to IIDP. The gateway scales to zero, so the first call after a quiet period can take about 10 seconds.

## Deploy

```bash
cp config.env.example config.env   # account, VPC, subnets and the values from IIDP
./setup.sh                          # SKIP_API=1 ./setup.sh deploys the Lambda only
```

`setup.sh` does the following and can be re-run:
- creates the role and security group if they are missing (no inbound, outbound TCP 443 only)
- bundles boto3, because the runtime's copy may not have `GetWebIdentityToken`
- deploys the Lambda with the IIDP values as environment variables
- adds the route, its own rate limit and the invoke permission

## Test

```bash
python3 -m unittest discover -s aws/iidp-handshake -p 'test_*.py'   # needs boto3; network is faked
```

## Logs

`/aws/lambda/pankgraph-iidp-handshake`, kept for 90 days. Each call logs the route, the caller's Cognito `sub`, the status, the failed step and the time taken. Tokens are never logged or returned.

## Not done yet

- The tool takes no arguments, so the call does not identify the user to IIDP. Matching by verified ORCID iD comes later: see `../user-profile/README.md`.
