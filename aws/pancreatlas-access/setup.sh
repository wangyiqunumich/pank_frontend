#!/usr/bin/env bash
# Deploys the PanKgraph -> Pancreatlas access log in us-east-1:
#   1. DynamoDB table pankgraph-pancreatlas-access (records kept indefinitely: no TTL,
#      deletion protection and point-in-time recovery on), with GSI by-day for reports.
#   2. Log group, security group (no inbound, outbound TCP 443 only), IAM role.
#   3. Lambda pankgraph-pancreatlas-access in the PanKgraph VPC private subnets
#      (the same convention as pankgraph-user-profile).
#   4. Routes POST and GET /me/pancreatlas/access on the PanKgraph user API, behind the
#      same Cognito JWT authorizer as /me/profile, and POST added to the API's CORS methods.
# Values come from config.env (git-ignored; see config.env.example). Re-run to deploy new code.
set -euo pipefail

export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1 AWS_PAGER=""
HERE="$(cd "$(dirname "$0")" && pwd)"
[ -f "$HERE/config.env" ] && . "$HERE/config.env"
: "${ACCOUNT:?Set ACCOUNT in config.env}" "${VPC_ID:?Set VPC_ID in config.env}" "${SUBNETS:?Set SUBNETS in config.env}"
CLIENT_ID=${CLIENT_ID:-7anmab22h1r3968o5tinp682kj}
PANCREATLAS_HOSTS=${PANCREATLAS_HOSTS:-pancreatlas.org,www.pancreatlas.org}
SWEEP_DAILY_THRESHOLD=${SWEEP_DAILY_THRESHOLD:-300}
API_NAME=${API_NAME:-pankgraph-user-profile-api}
TABLE=pankgraph-pancreatlas-access
ROLE=pankgraph-pancreatlas-access-role
FN=pankgraph-pancreatlas-access
SG_NAME=pankgraph-pancreatlas-access-sg
LOG_GROUP=/aws/lambda/$FN
TAGS_KV="Key=project,Value=pankgraph Key=component,Value=pancreatlas-access"

[ "$(aws sts get-caller-identity --query Account --output text)" = "$ACCOUNT" ] || { echo "Wrong AWS account"; exit 1; }

echo "== 1. DynamoDB table $TABLE"
if ! aws dynamodb describe-table --table-name "$TABLE" >/dev/null 2>&1; then
  aws dynamodb create-table --table-name "$TABLE" \
    --attribute-definitions AttributeName=user_id,AttributeType=S AttributeName=sk,AttributeType=S \
      AttributeName=count_day,AttributeType=S AttributeName=views,AttributeType=N \
    --key-schema AttributeName=user_id,KeyType=HASH AttributeName=sk,KeyType=RANGE \
    --global-secondary-indexes '[{"IndexName":"by-day","KeySchema":[{"AttributeName":"count_day","KeyType":"HASH"},{"AttributeName":"views","KeyType":"RANGE"}],"Projection":{"ProjectionType":"ALL"}}]' \
    --billing-mode PAY_PER_REQUEST --deletion-protection-enabled \
    --tags $TAGS_KV >/dev/null
  aws dynamodb wait table-exists --table-name "$TABLE"
fi
aws dynamodb update-continuous-backups --table-name "$TABLE" \
  --point-in-time-recovery-specification PointInTimeRecoveryEnabled=true >/dev/null
TABLE_ARN=$(aws dynamodb describe-table --table-name "$TABLE" --query Table.TableArn --output text)

echo "== 2. Log group, security group, role"
aws logs create-log-group --log-group-name "$LOG_GROUP" 2>/dev/null || true
aws logs put-retention-policy --log-group-name "$LOG_GROUP" --retention-in-days 90
SG_ID=$(aws ec2 describe-security-groups --filters Name=vpc-id,Values=$VPC_ID Name=group-name,Values=$SG_NAME --query 'SecurityGroups[0].GroupId' --output text)
if [ "$SG_ID" = "None" ] || [ -z "$SG_ID" ]; then
  SG_ID=$(aws ec2 create-security-group --group-name "$SG_NAME" --vpc-id "$VPC_ID" \
    --description "pankgraph-pancreatlas-access Lambda: no inbound, HTTPS out only" \
    --tag-specifications "ResourceType=security-group,Tags=[{Key=Name,Value=$SG_NAME},{Key=project,Value=pankgraph},{Key=component,Value=pancreatlas-access}]" \
    --query GroupId --output text)
  aws ec2 revoke-security-group-egress --group-id "$SG_ID" --ip-permissions 'IpProtocol=-1,IpRanges=[{CidrIp=0.0.0.0/0}]' >/dev/null
  aws ec2 authorize-security-group-egress --group-id "$SG_ID" \
    --ip-permissions 'IpProtocol=tcp,FromPort=443,ToPort=443,IpRanges=[{CidrIp=0.0.0.0/0,Description=AWS APIs via NAT}]' >/dev/null
fi
sed -e "s|__ACCOUNT__|$ACCOUNT|" "$HERE/trust.template.json" > "$HERE/build-trust.json"
if ! aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  aws iam create-role --role-name "$ROLE" \
    --description "PanKgraph Pancreatlas access log Lambda: write records, read the caller's own history" \
    --assume-role-policy-document "file://$HERE/build-trust.json" \
    --tags Key=project,Value=pankgraph Key=component,Value=pancreatlas-access >/dev/null
fi
sed -e "s|__TABLE_ARN__|$TABLE_ARN|" \
    -e "s|__LOG_ARN__|arn:aws:logs:us-east-1:$ACCOUNT:log-group:$LOG_GROUP:*|" \
    "$HERE/policy.template.json" > "$HERE/build-policy.json"
aws iam put-role-policy --role-name "$ROLE" --policy-name pancreatlas-access-log \
  --policy-document "file://$HERE/build-policy.json"
aws iam attach-role-policy --role-name "$ROLE" \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaVPCAccessExecutionRole
ROLE_ARN=$(aws iam get-role --role-name "$ROLE" --query Role.Arn --output text)

echo "== 3. Lambda $FN"
(cd "$HERE" && rm -f function.zip && zip -q function.zip handler.py)
cat > "$HERE/build-env.json" <<JSON
{"Variables": {"ACCESS_TABLE": "$TABLE", "APP_CLIENT_ID": "$CLIENT_ID",
  "PANCREATLAS_HOSTS": "$PANCREATLAS_HOSTS", "SWEEP_DAILY_THRESHOLD": "$SWEEP_DAILY_THRESHOLD"}}
JSON
VPC_CFG="SubnetIds=$SUBNETS,SecurityGroupIds=$SG_ID"
DESC="PanKgraph Pancreatlas access log (POST/GET /me/pancreatlas/access)"
if ! aws lambda get-function --function-name "$FN" >/dev/null 2>&1; then
  for i in 1 2 3 4 5 6; do   # a new role takes a few seconds to become assumable
    if aws lambda create-function --function-name "$FN" --runtime python3.12 --architectures x86_64 \
      --handler handler.lambda_handler --role "$ROLE_ARN" --zip-file "fileb://$HERE/function.zip" \
      --memory-size 256 --timeout 10 --environment "file://$HERE/build-env.json" --vpc-config "$VPC_CFG" \
      --description "$DESC" --tags project=pankgraph,component=pancreatlas-access >/dev/null 2>"$HERE/.create-err"; then break; fi
    grep -qE "cannot be assumed|CreateNetworkInterface" "$HERE/.create-err" || { cat "$HERE/.create-err"; exit 1; }
    sleep 10
  done
  rm -f "$HERE/.create-err"
else
  aws lambda update-function-code --function-name "$FN" --zip-file "fileb://$HERE/function.zip" >/dev/null
  aws lambda wait function-updated-v2 --function-name "$FN"
  aws lambda update-function-configuration --function-name "$FN" --environment "file://$HERE/build-env.json" \
    --vpc-config "$VPC_CFG" --description "$DESC" >/dev/null
fi
aws lambda wait function-active-v2 --function-name "$FN"
aws lambda wait function-updated-v2 --function-name "$FN"
FN_ARN=$(aws lambda get-function --function-name "$FN" --query Configuration.FunctionArn --output text)
rm -f "$HERE/function.zip" "$HERE/build-env.json" "$HERE/build-trust.json" "$HERE/build-policy.json"

echo "== 4. Routes on $API_NAME"
API_ID=$(aws apigatewayv2 get-apis --query "Items[?Name=='$API_NAME'].ApiId | [0]" --output text)
[ "$API_ID" != "None" ] && [ -n "$API_ID" ] || { echo "API $API_NAME not found; run ../user-profile/setup.sh first"; exit 1; }
AUTH_ID=$(aws apigatewayv2 get-authorizers --api-id "$API_ID" --query "Items[?Name=='cognito-pankgraph-user-login'].AuthorizerId | [0]" --output text)
[ "$AUTH_ID" != "None" ] && [ -n "$AUTH_ID" ] || { echo "Cognito authorizer not found on $API_NAME"; exit 1; }
INT_ID=$(aws apigatewayv2 get-integrations --api-id "$API_ID" --query "Items[?IntegrationUri=='$FN_ARN'].IntegrationId | [0]" --output text)
if [ "$INT_ID" = "None" ] || [ -z "$INT_ID" ]; then
  INT_ID=$(aws apigatewayv2 create-integration --api-id "$API_ID" --integration-type AWS_PROXY \
    --integration-uri "$FN_ARN" --payload-format-version 2.0 --timeout-in-millis 10000 \
    --query IntegrationId --output text)
fi
for ROUTE in "POST /me/pancreatlas/access" "GET /me/pancreatlas/access"; do
  EXISTING=$(aws apigatewayv2 get-routes --api-id "$API_ID" --query "Items[?RouteKey=='$ROUTE'].RouteId | [0]" --output text)
  if [ "$EXISTING" = "None" ] || [ -z "$EXISTING" ]; then
    aws apigatewayv2 create-route --api-id "$API_ID" --route-key "$ROUTE" \
      --authorization-type JWT --authorizer-id "$AUTH_ID" --target "integrations/$INT_ID" >/dev/null
  fi
done
if ! aws lambda add-permission --function-name "$FN" --statement-id apigw-invoke-pancreatlas-access \
  --action lambda:InvokeFunction --principal apigateway.amazonaws.com \
  --source-arn "arn:aws:execute-api:us-east-1:$ACCOUNT:$API_ID/*/*/me/pancreatlas/access" >/dev/null 2>"$HERE/.perm-err"; then
  grep -q ResourceConflictException "$HERE/.perm-err" || { cat "$HERE/.perm-err"; exit 1; }
fi
rm -f "$HERE/.perm-err"
# Browsers need POST in the API's CORS methods; keep every other CORS setting as it is.
CORS=$(aws apigatewayv2 get-api --api-id "$API_ID" --query CorsConfiguration --output json | python3 -c '
import json, sys
cors = json.load(sys.stdin) or {}
methods = cors.get("AllowMethods") or []
if "POST" not in methods:
    cors["AllowMethods"] = methods + ["POST"]
    print(json.dumps(cors))')
if [ -n "$CORS" ]; then
  aws apigatewayv2 update-api --api-id "$API_ID" --cors-configuration "$CORS" >/dev/null
fi
ENDPOINT=$(aws apigatewayv2 get-api --api-id "$API_ID" --query ApiEndpoint --output text)
echo "Done. POST/GET $ENDPOINT/me/pancreatlas/access"
