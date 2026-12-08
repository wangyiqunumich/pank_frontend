#!/usr/bin/env bash
# Deploys the PanKgraph -> Consilience gateway (IIDP) handshake in us-east-1:
#   1. IAM role pankgraph-iidp-handshake (its ARN is the `sub` IIDP registered) and a
#      security group with no inbound and outbound TCP 443 only, if missing.
#   2. Lambda pankgraph-iidp-handshake in the PanKgraph VPC private subnets, so calls leave
#      through the NAT IPs on IIDP's allow-list. boto3 is bundled because the runtime's copy
#      may lack sts:GetWebIdentityToken.
#   3. Unless SKIP_API=1: route GET /me/iidp/handshake on the PanKgraph user API, behind the
#      same Cognito JWT authorizer as /me/profile.
# Values come from config.env (git-ignored; see config.env.example). Re-run to deploy new code.
set -euo pipefail

export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1 AWS_PAGER=""
HERE="$(cd "$(dirname "$0")" && pwd)"
[ -f "$HERE/config.env" ] && . "$HERE/config.env"
: "${ACCOUNT:?Set ACCOUNT in config.env}" "${VPC_ID:?Set VPC_ID in config.env}" "${SUBNETS:?Set SUBNETS in config.env}"
: "${IIDP_TENANT_ID:?}" "${IIDP_CLIENT_ID:?}" "${IIDP_SCOPE:?}" "${IIDP_GATEWAY_URL:?}"
IIDP_TOOL=${IIDP_TOOL:-semantic_handshake_summary}
APP_CLIENT_ID=${APP_CLIENT_ID:-7anmab22h1r3968o5tinp682kj}
API_NAME=${API_NAME:-pankgraph-user-profile-api}
ROLE=pankgraph-iidp-handshake
FN=pankgraph-iidp-handshake
SG_NAME=pankgraph-iidp-handshake-sg
LOG_GROUP=/aws/lambda/$FN
ROUTE="GET /me/iidp/handshake"

[ "$(aws sts get-caller-identity --query Account --output text)" = "$ACCOUNT" ] || { echo "Wrong AWS account"; exit 1; }

echo "== 1. Role, security group, log group"
if ! aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  sed "s|__ACCOUNT__|$ACCOUNT|" "$HERE/trust.template.json" > "$HERE/build-trust.json"
  aws iam create-role --role-name "$ROLE" --assume-role-policy-document "file://$HERE/build-trust.json" \
    --description "PanKgraph IIDP handshake Lambda; its ARN is the federated credential subject" \
    --tags Key=project,Value=pankgraph Key=component,Value=iidp-handshake >/dev/null
  aws iam put-role-policy --role-name "$ROLE" --policy-name mint-iidp-handshake-token \
    --policy-document "file://$HERE/token-policy.json"
  aws iam attach-role-policy --role-name "$ROLE" \
    --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaVPCAccessExecutionRole
fi
ROLE_ARN=$(aws iam get-role --role-name "$ROLE" --query Role.Arn --output text)
SG_ID=$(aws ec2 describe-security-groups --filters Name=vpc-id,Values=$VPC_ID Name=group-name,Values=$SG_NAME --query 'SecurityGroups[0].GroupId' --output text)
if [ "$SG_ID" = "None" ] || [ -z "$SG_ID" ]; then
  SG_ID=$(aws ec2 create-security-group --group-name "$SG_NAME" --vpc-id "$VPC_ID" \
    --description "pankgraph-iidp-handshake Lambda: no inbound, HTTPS out only" --query GroupId --output text)
  aws ec2 revoke-security-group-egress --group-id "$SG_ID" --ip-permissions 'IpProtocol=-1,IpRanges=[{CidrIp=0.0.0.0/0}]' >/dev/null
  aws ec2 authorize-security-group-egress --group-id "$SG_ID" \
    --ip-permissions 'IpProtocol=tcp,FromPort=443,ToPort=443,IpRanges=[{CidrIp=0.0.0.0/0}]' >/dev/null
fi
aws logs create-log-group --log-group-name "$LOG_GROUP" 2>/dev/null || true
aws logs put-retention-policy --log-group-name "$LOG_GROUP" --retention-in-days 90

echo "== 2. Lambda $FN"
rm -rf "$HERE/build" "$HERE/function.zip"
python3 -m pip install --quiet --target "$HERE/build" boto3
cp "$HERE/handler.py" "$HERE/build/"
(cd "$HERE/build" && zip -qr ../function.zip . -x '*.pyc' '*/__pycache__/*')
cat > "$HERE/build-env.json" <<JSON
{"Variables": {"IIDP_TENANT_ID": "$IIDP_TENANT_ID", "IIDP_CLIENT_ID": "$IIDP_CLIENT_ID", "IIDP_SCOPE": "$IIDP_SCOPE",
  "IIDP_GATEWAY_URL": "$IIDP_GATEWAY_URL", "IIDP_TOOL": "$IIDP_TOOL", "APP_CLIENT_ID": "$APP_CLIENT_ID"}}
JSON
VPC_CFG="SubnetIds=$SUBNETS,SecurityGroupIds=$SG_ID"
DESC="PanKgraph to Consilience gateway (IIDP) handshake: AWS token -> Entra -> MCP"
if ! aws lambda get-function --function-name "$FN" >/dev/null 2>&1; then
  for i in 1 2 3 4 5 6; do   # a new role takes a few seconds to become assumable
    if aws lambda create-function --function-name "$FN" --runtime python3.12 --architectures x86_64 \
      --handler handler.lambda_handler --role "$ROLE_ARN" --zip-file "fileb://$HERE/function.zip" \
      --memory-size 256 --timeout 30 --environment "file://$HERE/build-env.json" --vpc-config "$VPC_CFG" \
      --description "$DESC" --tags project=pankgraph,component=iidp-handshake >/dev/null 2>"$HERE/.create-err"; then break; fi
    grep -qE "cannot be assumed|CreateNetworkInterface" "$HERE/.create-err" || { cat "$HERE/.create-err"; exit 1; }
    sleep 10
  done
  rm -f "$HERE/.create-err"
else
  aws lambda update-function-code --function-name "$FN" --zip-file "fileb://$HERE/function.zip" >/dev/null
  aws lambda wait function-updated-v2 --function-name "$FN"
  aws lambda update-function-configuration --function-name "$FN" --handler handler.lambda_handler \
    --timeout 30 --environment "file://$HERE/build-env.json" --vpc-config "$VPC_CFG" --description "$DESC" >/dev/null
fi
aws lambda wait function-updated-v2 --function-name "$FN"
FN_ARN=$(aws lambda get-function --function-name "$FN" --query Configuration.FunctionArn --output text)
rm -rf "$HERE/build" "$HERE/function.zip" "$HERE/build-env.json" "$HERE/build-trust.json"

if [ "${SKIP_API:-0}" = "1" ]; then echo "Done (Lambda only)."; exit 0; fi

echo "== 3. Route $ROUTE on $API_NAME"
API_ID=$(aws apigatewayv2 get-apis --query "Items[?Name=='$API_NAME'].ApiId | [0]" --output text)
[ "$API_ID" != "None" ] && [ -n "$API_ID" ] || { echo "API $API_NAME not found; run ../user-profile/setup.sh first"; exit 1; }
AUTH_ID=$(aws apigatewayv2 get-authorizers --api-id "$API_ID" --query "Items[?Name=='cognito-pankgraph-user-login'].AuthorizerId | [0]" --output text)
[ "$AUTH_ID" != "None" ] && [ -n "$AUTH_ID" ] || { echo "Cognito authorizer not found on $API_NAME"; exit 1; }
INT_ID=$(aws apigatewayv2 get-integrations --api-id "$API_ID" --query "Items[?IntegrationUri=='$FN_ARN'].IntegrationId | [0]" --output text)
if [ "$INT_ID" = "None" ] || [ -z "$INT_ID" ]; then
  INT_ID=$(aws apigatewayv2 create-integration --api-id "$API_ID" --integration-type AWS_PROXY \
    --integration-uri "$FN_ARN" --payload-format-version 2.0 --timeout-in-millis 29000 \
    --query IntegrationId --output text)
fi
EXISTING=$(aws apigatewayv2 get-routes --api-id "$API_ID" --query "Items[?RouteKey=='$ROUTE'].RouteId | [0]" --output text)
if [ "$EXISTING" = "None" ] || [ -z "$EXISTING" ]; then
  aws apigatewayv2 create-route --api-id "$API_ID" --route-key "$ROUTE" \
    --authorization-type JWT --authorizer-id "$AUTH_ID" --target "integrations/$INT_ID" >/dev/null
fi
if ! aws lambda add-permission --function-name "$FN" --statement-id apigw-invoke-iidp-handshake \
  --action lambda:InvokeFunction --principal apigateway.amazonaws.com \
  --source-arn "arn:aws:execute-api:us-east-1:$ACCOUNT:$API_ID/*/GET/me/iidp/handshake" >/dev/null 2>"$HERE/.perm-err"; then
  grep -q ResourceConflictException "$HERE/.perm-err" || { cat "$HERE/.perm-err"; exit 1; }
fi
rm -f "$HERE/.perm-err"
# Every call reaches IIDP's gateway, so this route gets a lower limit than the stage default.
aws apigatewayv2 update-stage --api-id "$API_ID" --stage-name '$default' \
  --route-settings "{\"$ROUTE\":{\"ThrottlingBurstLimit\":2,\"ThrottlingRateLimit\":1}}" >/dev/null
ENDPOINT=$(aws apigatewayv2 get-api --api-id "$API_ID" --query ApiEndpoint --output text)
echo "Done. $ROUTE -> $ENDPOINT/me/iidp/handshake"
