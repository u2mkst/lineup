#!/usr/bin/env bash
# Runs every browser scenario against a production build served locally (http://localhost:4173).
#
#   bash e2e/run-all.sh            # everything
#   bash e2e/run-all.sh 08 13      # only scenarios whose file name starts with these numbers
#
# Scenarios 01-14 talk to an in-memory fake Supabase (e2e/fake-supabase.mjs), so the app is built with fake
# VITE_SUPABASE_* values. Scenario 00 needs the plain build (no Supabase env) to test the local-only mode.
set -u
cd "$(dirname "$0")/.."
PORT=4173
OUT="${E2E_OUT:-e2e/out}"
mkdir -p "$OUT"
want=("$@")
pick() { [ ${#want[@]} -eq 0 ] && return 0; for w in "${want[@]}"; do [[ "$(basename "$1")" == "$w"* ]] && return 0; done; return 1; }

SERVER_PID=""
stop_server() {
  [ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null && wait "$SERVER_PID" 2>/dev/null
  SERVER_PID=""
  command -v fuser >/dev/null && fuser -k "$PORT/tcp" >/dev/null 2>&1   # leftover preview from an earlier run
  sleep 1
}
trap stop_server EXIT

serve() { # the built dist is current: (re)start vite preview
  stop_server
  ./node_modules/.bin/vite preview --port $PORT --strictPort >"$OUT/preview.log" 2>&1 &
  SERVER_PID=$!
  for _ in $(seq 1 30); do curl -sf "http://localhost:$PORT/" >/dev/null && return 0; sleep 0.5; done
  echo "preview server did not start (see $OUT/preview.log)"; exit 1
}

fails=0
run() {
  local f="$1" res
  res=$(node "$f" "$OUT" 2>&1)
  if echo "$res" | grep -qE "^FAIL|FAILED|TimeoutError|Error:"; then
    fails=$((fails + 1)); echo "✗ $(basename "$f")"; echo "$res" | grep -E "^FAIL|FAILED|TimeoutError|Error:" | head -5
  else
    echo "✓ $(basename "$f") ($(echo "$res" | grep -c '^PASS') checks)"
  fi
}

if pick 00; then
  npm run build >/dev/null 2>&1 || { echo "build failed"; exit 1; }
  serve
  run e2e/00-local-mode.mjs
fi

if [ ${#want[@]} -eq 0 ] || printf '%s\n' "${want[@]}" | grep -qvx '00'; then
  VITE_SUPABASE_URL=https://fake.supabase.test VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_fake npm run build >/dev/null 2>&1 || { echo "build failed"; exit 1; }
  serve
  for f in e2e/[0-9][0-9]-*.mjs; do
    [[ "$(basename "$f")" == 00-* ]] && continue
    pick "$f" && run "$f"
  done
fi

stop_server
[ $fails -eq 0 ] && echo "all scenarios passed" || { echo "$fails scenario(s) failed"; exit 1; }
