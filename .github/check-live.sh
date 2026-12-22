#!/usr/bin/env bash
# Checks that a site serves the build in dist/ and can read its database.
set -euo pipefail

site=$1

for _ in {1..10}; do
  page=$(curl -sS --max-time 10 "$site/" || true)
  # Only the database can say this, so it proves the API reaches it.
  event=$(curl -sS --max-time 10 "$site/api/events/deploy-check" || true)
  if [[ $page == "$(<dist/client/index.html)" && $event == *"There is no event at this link."* ]]; then
    echo "$site serves this build and reads its database."
    exit 0
  fi
  sleep 3
done

echo "::error::$site is not serving this build, or cannot read its database. To go back: npx wrangler rollback"
echo "Last answer from the API: $event"
exit 1
