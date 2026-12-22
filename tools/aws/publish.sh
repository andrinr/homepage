#!/usr/bin/env bash
# Puts dist/ online: tools/aws/publish.sh
#
# Uploads it as a new deployment of the branch prod of the Amplify app andrinrehmann.ch and waits until it is live. Runs in
# GitHub Actions (.github/workflows/publish.yml), or by hand with AWS credentials after a build.
set -euo pipefail
export AWS_REGION=us-east-2 AWS_PAGER=
app=(--app-id d3fern626edxnq --branch-name prod)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

(cd "$(dirname "$0")/../../dist" && zip -qr -X "$work/site.zip" .)
aws amplify create-deployment "${app[@]}" --query '[jobId, zipUploadUrl]' --output text > "$work/deployment"
read -r job upload < "$work/deployment"
curl -fsS --upload-file "$work/site.zip" -H 'Content-Type: application/zip' "$upload"
aws amplify start-deployment "${app[@]}" --job-id "$job" > "$work/started"

for _ in $(seq 60); do
  status=$(aws amplify get-job "${app[@]}" --job-id "$job" --query job.summary.status --output text)
  case $status in
    SUCCEED) echo "Deployment $job is live"; exit 0 ;;
    FAILED | CANCELLED) echo "Deployment $job: $status" >&2; exit 1 ;;
  esac
  sleep 5
done
echo "Deployment $job is still $status after 5 minutes" >&2
exit 1
