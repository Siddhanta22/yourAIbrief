#!/usr/bin/env bash
# Creates (or replaces) the QStash schedule that calls /api/cron/send every hour.
#
# Needs, in the environment:
#   QSTASH_TOKEN   from the Upstash console, QStash tab
#   CRON_SECRET    the same value as CRON_SECRET in Vercel's production env
#   APP_URL        optional, defaults to https://your-a-ibrief.vercel.app
#   QSTASH_URL     optional, the console shows it (it differs by region); defaults to US east
#
# Usage: QSTASH_TOKEN=... CRON_SECRET=... ./scripts/setup-qstash-schedule.sh
set -euo pipefail

: "${QSTASH_TOKEN:?Set QSTASH_TOKEN (Upstash console, QStash tab)}"
: "${CRON_SECRET:?Set CRON_SECRET to the value in Vercel production env}"
APP_URL="${APP_URL:-https://your-a-ibrief.vercel.app}"
QSTASH_URL="${QSTASH_URL:-https://qstash-us-east-1.upstash.io}"
DESTINATION="${APP_URL%/}/api/cron/send"
SCHEDULE_ID="hourly-newsletter-send"

# QStash calls the destination at minute 0 of every hour (UTC) and passes our
# secret as the Authorization header, which /api/cron/send already accepts.
# Retries are safe: the route claims each user's send before delivering.
response=$(curl -sS -w '\n%{http_code}' -X POST "${QSTASH_URL%/}/v2/schedules/${DESTINATION}" \
  -H "Authorization: Bearer ${QSTASH_TOKEN}" \
  -H "Upstash-Schedule-Id: ${SCHEDULE_ID}" \
  -H "Upstash-Cron: 0 * * * *" \
  -H "Upstash-Method: GET" \
  -H "Upstash-Retries: 2" \
  -H "Upstash-Timeout: 60s" \
  -H "Upstash-Forward-Authorization: Bearer ${CRON_SECRET}")

status=$(tail -n1 <<<"$response")
body=$(sed '$d' <<<"$response")
if [[ "$status" != 2* ]]; then
  echo "QStash refused the schedule (HTTP $status): $body" >&2
  exit 1
fi

echo "Schedule ${SCHEDULE_ID} created: GET ${DESTINATION} every hour."
echo "Check runs in the Upstash console under QStash > Logs."
