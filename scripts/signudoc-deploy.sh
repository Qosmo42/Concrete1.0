#!/usr/bin/env bash
# SignuDoc: deploys the three Edge Functions and (optionally) sets the email secrets.
# Run:  bash scripts/signudoc-deploy.sh [project-ref]      Needs Node.js (npx). No Docker.
# Nothing secret is stored in this script; the SMTP password is typed hidden.
set -euo pipefail
cd "$(dirname "$0")/.."
REF="${1:-aedzbijwbwklbbuwpzni}"
[ -f supabase/functions/signudoc-admin/index.ts ] || { echo "Run this from the CRM project."; exit 1; }
command -v npx >/dev/null || { echo "Node.js is required: https://nodejs.org"; exit 1; }
sb() { npx --yes supabase@latest "$@"; }

echo; echo "[1/3] Signing in to Supabase (browser opens)..."
[ -n "${SUPABASE_ACCESS_TOKEN:-}" ] || sb login

echo; echo "[2/3] Deploying SignuDoc functions to project $REF ..."
for fn in signudoc-admin signudoc-sign signudoc-verify; do echo "  -> $fn"; sb functions deploy "$fn" --project-ref "$REF" --use-api; done

echo; echo "[3/3] Email secrets"
read -r -p "Set / update the SMTP secrets now? (Y/n) " ans
if [[ ! "$ans" =~ ^[nN] ]]; then
  read -r -p "SMTP host [mail.waruwenjo.com]: " H; H="${H:-mail.waruwenjo.com}"
  read -r -p "SMTP port [465]: " P; P="${P:-465}"
  read -r -p "SMTP user [contact@waruwenjo.com]: " U; U="${U:-contact@waruwenjo.com}"
  read -r -p "Site URL [https://admin.waruwenjo.com]: " S; S="${S:-https://admin.waruwenjo.com}"
  read -r -s -p "SMTP password (hidden): " W; echo
  [ -n "$W" ] || { echo "The SMTP password cannot be empty."; exit 1; }
  TMP="$(mktemp)"; trap 'rm -f "$TMP"' EXIT
  q() { printf '"%s"' "$(printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g')"; }
  { echo "SMTP_HOST=$(q "$H")"; echo "SMTP_PORT=$(q "$P")"; echo "SMTP_USER=$(q "$U")"; echo "SMTP_PASS=$(q "$W")"; echo "SIGNUDOC_SITE_URL=$(q "$S")"; } > "$TMP"
  sb secrets set --env-file "$TMP" --project-ref "$REF"
fi
echo; echo "Done. In the CRM open SignuDoc and press 'Check again'."
