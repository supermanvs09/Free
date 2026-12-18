#!/usr/bin/env bash
# Check what a deployed backend is really running, from outside.
#
#   scripts/check_deploy.sh https://nhi.example.com            # through Cloudflare / the load balancer
#   scripts/check_deploy.sh http://10.0.0.5:8080               # one instance directly
#   TOKEN=<access token> scripts/check_deploy.sh https://...   # also reads the One-click switch
#
# The token is the console's access token (browser DevTools: any /api/v1 request,
# Headers, Authorization: Bearer ...). Without it the script still tells an old
# build from a new one: a missing route answers 404, a mounted one 401 (or 400
# PAYLOAD_ENCRYPTION_REQUIRED when payload encryption is on).
set -u
base="${1:?usage: scripts/check_deploy.sh <base url>}"
base="${base%/}"
auth=()
[ -n "${TOKEN:-}" ] && auth=(-H "Authorization: Bearer ${TOKEN}")

echo "== GET /api/v1/health"
health=$(curl -sS --max-time 15 "${base}/api/v1/health") || { echo "FAIL: backend not reachable at ${base}"; exit 1; }
echo "   ${health}"
case "$health" in
  *built_at*) echo "   built_at is when the running binary was built: an old date means the deploy did not replace it." ;;
  *) echo "   OLD BUILD: no built_at in /health, so the running binary predates this check (rebuild and redeploy)." ;;
esac

echo "== GET /api/v1/remediation/features"
hdrs=$(mktemp)
body=$(curl -sS --max-time 15 -D "$hdrs" "${auth[@]}" "${base}/api/v1/remediation/features")
code=$(awk 'toupper($1) ~ /^HTTP/ {c=$2} END {print c}' "$hdrs")
cache=$(awk -F': ' 'tolower($1)=="cf-cache-status" {gsub("\r","",$2); print $2}' "$hdrs")
rm -f "$hdrs"
echo "   HTTP ${code}${cache:+, cf-cache-status ${cache}}: ${body}"

status=0
if [ "${cache}" = "HIT" ]; then
  echo "FAIL: Cloudflare served a cached answer. Purge the cache (or bypass it for /api/*) and run again."
  status=1
fi
case "${code}" in
  404)
    echo "FAIL: the route is missing: the running backend is an OLD BUILD, not the code you deployed."
    echo "      Rebuild the image/binary from nhi-backend-31, replace EVERY instance, then run this again"
    echo "      against each instance directly (http://<instance>:<port>) to find any that is still old."
    status=1 ;;
  200)
    case "${body}" in
      *'"one_click":true'*) echo "OK: new build, One-click is ON." ;;
      *) echo "FAIL: new build, but One-click is OFF: REMEDIATION_ONE_CLICK_ENABLED=false is set for this process"
         echo "      (in its .env or in the container/task env). One-click is on by default: remove that line."
         status=1 ;;
    esac ;;
  400)
    case "${body}" in
      *PAYLOAD_ENCRYPTION_REQUIRED*)
        echo "OK: new build (the route exists). Payload encryption is on, so the switch cannot be read from here:"
        echo "    the backend's startup log has: remediation: One-click REMEDIATION_ONE_CLICK_ENABLED=true|false" ;;
      *) echo "FAIL: unexpected answer; see the body above."; status=1 ;;
    esac ;;
  401|403)
    echo "OK: new build (the route exists). Run with TOKEN=... to also read the One-click switch." ;;
  *)
    echo "FAIL: unexpected answer; see the body above."
    status=1 ;;
esac
exit "${status}"
