#!/usr/bin/env bash
# Creates the PanKgraph user profile backend in us-east-1:
#   DynamoDB table pankgraph-users, IAM role, security group, Lambda pankgraph-user-profile,
#   and an HTTP API whose routes accept only access tokens from Cognito pool us-east-1_yUEKWJIVn.
# Networking follows the PanKgraph Lambda convention (same as pankgraph-iidp-handshake):
#   the PanKgraph VPC's two private subnets (1a + 1b), egress through the shared NAT gateways,
#   own SG with no inbound and outbound TCP 443 only, x86_64 architecture.
# Account-specific values come from config.env (git-ignored; see config.env.example).
# Each step skips work that already exists, so the script can be re-run to deploy new code.
# Nothing pre-existing is modified.
set -euo pipefail

export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1 AWS_PAGER=""
HERE="$(cd "$(dirname "$0")" && pwd)"
[ -f "$HERE/config.env" ] && . "$HERE/config.env"
: "${ACCOUNT:?Set ACCOUNT in config.env}" "${VPC_ID:?Set VPC_ID in config.env}" "${SUBNETS:?Set SUBNETS in config.env}"
POOL_ID=${POOL_ID:-us-east-1_yUEKWJIVn}
CLIENT_ID=${CLIENT_ID:-7anmab22h1r3968o5tinp682kj}
TABLE=pankgraph-users
ROLE=pankgraph-user-profile-role
FN=pankgraph-user-profile
API_NAME=pankgraph-user-profile-api
LOG_GROUP=/aws/lambda/$FN
SG_NAME=pankgraph-user-profile-sg
ORIGINS='["http://localhost:3000","https://dev.pankgraph.org","https://pankgraph.org"]'
TAGS_KV="Key=project,Value=pankgraph Key=component,Value=user-profile"

[ "$(aws sts get-caller-identity --query Account --output text)" = "$ACCOUNT" ] || { echo "Wrong AWS account"; exit 1; }

echo "== 1. DynamoDB table $TABLE"
if ! aws dynamodb describe-table --table-name "$TABLE" >/dev/null 2>&1; then
  aws dynamodb create-table --table-name "$TABLE" \
    --attribute-definitions AttributeName=user_id,AttributeType=S \
    --key-schema AttributeName=user_id,KeyType=HASH \
    --billing-mode PAY_PER_REQUEST --deletion-protection-enabled \
    --tags $TAGS_KV >/dev/null
  aws dynamodb wait table-exists --table-name "$TABLE"
fi
aws dynamodb update-continuous-backups --table-name "$TABLE" \
  --point-in-time-recovery-specification PointInTimeRecoveryEnabled=true >/dev/null
TABLE_ARN=$(aws dynamodb describe-table --table-name "$TABLE" --query Table.TableArn --output text)

echo "== 2. Log group $LOG_GROUP (90-day retention)"
aws logs create-log-group --log-group-name "$LOG_GROUP" 2>/dev/null || true
aws logs put-retention-policy --log-group-name "$LOG_GROUP" --retention-in-days 90

echo "== 3a. Security group $SG_NAME (no inbound, outbound TCP 443 only)"
SG_ID=$(aws ec2 describe-security-groups --filters Name=vpc-id,Values=$VPC_ID Name=group-name,Values=$SG_NAME --query 'SecurityGroups[0].GroupId' --output text)
if [ "$SG_ID" = "None" ] || [ -z "$SG_ID" ]; then
  SG_ID=$(aws ec2 create-security-group --group-name "$SG_NAME" --vpc-id "$VPC_ID" \
    --description "pankgraph-user-profile Lambda: no inbound, HTTPS out only" \
    --tag-specifications "ResourceType=security-group,Tags=[{Key=Name,Value=$SG_NAME},{Key=project,Value=pankgraph},{Key=component,Value=user-profile}]" \
    --query GroupId --output text)
  aws ec2 revoke-security-group-egress --group-id "$SG_ID" --ip-permissions 'IpProtocol=-1,IpRanges=[{CidrIp=0.0.0.0/0}]' >/dev/null
  aws ec2 authorize-security-group-egress --group-id "$SG_ID" \
    --ip-permissions 'IpProtocol=tcp,FromPort=443,ToPort=443,IpRanges=[{CidrIp=0.0.0.0/0,Description=AWS APIs via NAT}]' >/dev/null
fi

echo "== 3. IAM role $ROLE"
sed -e "s|__ACCOUNT__|$ACCOUNT|" "$HERE/trust.template.json" > "$HERE/build-trust.json"
if ! aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  aws iam create-role --role-name "$ROLE" \
    --description "PanKgraph user profile Lambda: own table row + names in pool $POOL_ID" \
    --assume-role-policy-document "file://$HERE/build-trust.json" \
    --tags Key=project,Value=pankgraph Key=component,Value=user-profile >/dev/null
fi
sed -e "s|__TABLE_ARN__|$TABLE_ARN|" \
    -e "s|__POOL_ARN__|arn:aws:cognito-idp:us-east-1:$ACCOUNT:userpool/$POOL_ID|" \
    -e "s|__LOG_ARN__|arn:aws:logs:us-east-1:$ACCOUNT:log-group:$LOG_GROUP:*|" \
    "$HERE/policy.template.json" > "$HERE/build-policy.json"
aws iam put-role-policy --role-name "$ROLE" --policy-name user-profile-access \
  --policy-document "file://$HERE/build-policy.json"
aws iam attach-role-policy --role-name "$ROLE" \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaVPCAccessExecutionRole
ROLE_ARN=$(aws iam get-role --role-name "$ROLE" --query Role.Arn --output text)

echo "== 4. Lambda $FN"
(cd "$HERE" && rm -f function.zip && zip -q function.zip handler.py)
ENV="Variables={USERS_TABLE=$TABLE,USER_POOL_ID=$POOL_ID,APP_CLIENT_ID=$CLIENT_ID}"
VPC_CFG="SubnetIds=$SUBNETS,SecurityGroupIds=$SG_ID"
if ! aws lambda get-function --function-name "$FN" >/dev/null 2>&1; then
  for i in 1 2 3 4 5 6; do   # a new role takes a few seconds to become assumable
    if aws lambda create-function --function-name "$FN" --runtime python3.12 --architectures x86_64 \
      --handler handler.lambda_handler --role "$ROLE_ARN" --zip-file "fileb://$HERE/function.zip" \
      --memory-size 256 --timeout 10 --environment "$ENV" --vpc-config "$VPC_CFG" \
      --description "PanKgraph user profile API (GET/PUT /me/profile)" \
      --tags project=pankgraph,component=user-profile >/dev/null 2>"$HERE/.create-err"; then break; fi
    grep -qE "cannot be assumed|CreateNetworkInterface" "$HERE/.create-err" || { cat "$HERE/.create-err"; exit 1; }
    sleep 10
  done
  rm -f "$HERE/.create-err"
else
  aws lambda update-function-code --function-name "$FN" --zip-file "fileb://$HERE/function.zip" >/dev/null
  aws lambda wait function-updated-v2 --function-name "$FN"
  aws lambda update-function-configuration --function-name "$FN" --environment "$ENV" --vpc-config "$VPC_CFG" >/dev/null
fi
aws lambda wait function-active-v2 --function-name "$FN"
FN_ARN=$(aws lambda get-function --function-name "$FN" --query Configuration.FunctionArn --output text)

echo "== 5. HTTP API $API_NAME"
API_ID=$(aws apigatewayv2 get-apis --query "Items[?Name=='$API_NAME'].ApiId | [0]" --output text)
if [ "$API_ID" = "None" ] || [ -z "$API_ID" ]; then
  API_ID=$(aws apigatewayv2 create-api --name "$API_NAME" --protocol-type HTTP \
    --description "PanKgraph user profile API; Cognito $POOL_ID access tokens only" \
    --cors-configuration "{\"AllowOrigins\":$ORIGINS,\"AllowMethods\":[\"GET\",\"PUT\",\"POST\",\"OPTIONS\"],\"AllowHeaders\":[\"authorization\",\"content-type\"],\"MaxAge\":600}" \
    --tags project=pankgraph,component=user-profile --query ApiId --output text)
fi
AUTH_ID=$(aws apigatewayv2 get-authorizers --api-id "$API_ID" --query "Items[?Name=='cognito-pankgraph-user-login'].AuthorizerId | [0]" --output text)
if [ "$AUTH_ID" = "None" ] || [ -z "$AUTH_ID" ]; then
  AUTH_ID=$(aws apigatewayv2 create-authorizer --api-id "$API_ID" --name cognito-pankgraph-user-login \
    --authorizer-type JWT --identity-source '$request.header.Authorization' \
    --jwt-configuration "Audience=$CLIENT_ID,Issuer=https://cognito-idp.us-east-1.amazonaws.com/$POOL_ID" \
    --query AuthorizerId --output text)
fi
INT_ID=$(aws apigatewayv2 get-integrations --api-id "$API_ID" --query "Items[?IntegrationUri=='$FN_ARN'].IntegrationId | [0]" --output text)
if [ "$INT_ID" = "None" ] || [ -z "$INT_ID" ]; then
  INT_ID=$(aws apigatewayv2 create-integration --api-id "$API_ID" --integration-type AWS_PROXY \
    --integration-uri "$FN_ARN" --payload-format-version 2.0 --timeout-in-millis 10000 \
    --query IntegrationId --output text)
fi
for ROUTE in "GET /me/profile" "PUT /me/profile"; do
  EXISTING=$(aws apigatewayv2 get-routes --api-id "$API_ID" --query "Items[?RouteKey=='$ROUTE'].RouteId | [0]" --output text)
  if [ "$EXISTING" = "None" ] || [ -z "$EXISTING" ]; then
    aws apigatewayv2 create-route --api-id "$API_ID" --route-key "$ROUTE" \
      --authorization-type JWT --authorizer-id "$AUTH_ID" --target "integrations/$INT_ID" >/dev/null
  fi
done
if ! aws apigatewayv2 get-stage --api-id "$API_ID" --stage-name '$default' >/dev/null 2>&1; then
  aws apigatewayv2 create-stage --api-id "$API_ID" --stage-name '$default' --auto-deploy \
    --default-route-settings ThrottlingBurstLimit=20,ThrottlingRateLimit=10 >/dev/null
fi
if ! aws lambda add-permission --function-name "$FN" --statement-id apigw-invoke-profile \
  --action lambda:InvokeFunction --principal apigateway.amazonaws.com \
  --source-arn "arn:aws:execute-api:us-east-1:$ACCOUNT:$API_ID/*/*/me/profile" >/dev/null 2>"$HERE/.perm-err"; then
  grep -q ResourceConflictException "$HERE/.perm-err" || { cat "$HERE/.perm-err"; exit 1; }
fi
rm -f "$HERE/.perm-err"

ENDPOINT=$(aws apigatewayv2 get-api --api-id "$API_ID" --query ApiEndpoint --output text)
cat > "$HERE/outputs.json" <<JSON
{
  "table": "$TABLE",
  "table_arn": "$TABLE_ARN",
  "role_arn": "$ROLE_ARN",
  "security_group": "$SG_ID",
  "subnets": "$SUBNETS",
  "function_arn": "$FN_ARN",
  "api_id": "$API_ID",
  "authorizer_id": "$AUTH_ID",
  "endpoint": "$ENDPOINT",
  "profile_url": "$ENDPOINT/me/profile"
}
JSON
rm -f "$HERE/build-policy.json" "$HERE/build-trust.json" "$HERE/function.zip"
echo "Done. Profile API: $ENDPOINT/me/profile"
