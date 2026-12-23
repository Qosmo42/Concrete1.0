#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export AWS_REGION="${AWS_REGION:-ap-south-1}" AWS_PAGER=""
export AWS_DEFAULT_REGION="$AWS_REGION"
aws sts get-caller-identity
npm ci
npx cdk deploy -a 'node infra/stack.cjs' Baithak --outputs-file cdk.out/outputs.json
get_output(){ node -e "console.log(require('./cdk.out/outputs.json').Baithak[process.argv[1]])" "$1"; }
app=$(get_output AppId)
API_URL="$(get_output ApiUrl)" npm run build
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
(cd dist && zip -q "$tmp/site.zip" index.html)
aws amplify create-deployment --app-id "$app" --branch-name main > "$tmp/job.json"
job=$(node -p "require('$tmp/job.json').jobId")
url=$(node -p "require('$tmp/job.json').zipUploadUrl")
curl --fail --silent --show-error -T "$tmp/site.zip" "$url"
aws amplify start-deployment --app-id "$app" --branch-name main --job-id "$job" >/dev/null
for i in {1..90}; do
  status=$(aws amplify get-job --app-id "$app" --branch-name main --job-id "$job" --query job.summary.status --output text)
  case "$status" in
    SUCCEED) curl -fsS "$(get_output Host)" >/dev/null; echo "Hosted at $(get_output Host). Create an event and set its passcode."; exit 0 ;;
    FAILED|CANCELLED) echo "Amplify deployment $status"; exit 1 ;;
  esac
  sleep 5
done
echo 'Check the deployment in Amplify.'; exit 1
