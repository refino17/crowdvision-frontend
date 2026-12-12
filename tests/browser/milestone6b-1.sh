#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export CV_CHROME_PORT=${CV_CHROME_PORT:-9352}
export CV_PREVIEW_PORT=${CV_PREVIEW_PORT:-4412}
export CV_M6B1_STAGE=${1:-after}
export CV_M6B1_CAPTURE=${CV_M6B1_CAPTURE:-/tmp/cv-6b1-evidence}
build_dir=${CV_M6B1_BUILD:-/tmp/cv-6b1-build}

check_memory() {
  awk '/MemAvailable:/ {if ($2 < 1600*1024) bad=1} END {exit bad}' /proc/meminfo &&
    awk '/^full/ {split($2,a,"="); if (a[2]>=5) exit 1}' /proc/pressure/memory
}
chrome_running() {
  ps -C chrome -o stat= | awk '$1 !~ /^Z/ {found=1} END {exit !found}'
}
# Chrome subprocesses may outlive the preceding session leader briefly.
for ((attempt=0; attempt<20; attempt++)); do
  if ! chrome_running; then break; fi
  sleep 0.25
done
if chrome_running; then
  echo 'An existing Chrome session is running'
  exit 1
fi
check_memory

mkdir -p "$CV_M6B1_CAPTURE"
profile=$(mktemp -d /tmp/cv-6b1-chrome.XXXXXX)
cleanup() {
  for pid in "${watch_pid:-}" "${driver_pid:-}" "${chrome_pid:-}" "${preview_pid:-}"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; fi
  done
  wait 2>/dev/null || true
}
trap cleanup EXIT
trap 'echo "Browser session stopped (status 125)"; exit 125' TERM
node node_modules/vite/bin/vite.js preview --outDir "$build_dir" --host 127.0.0.1 --port "$CV_PREVIEW_PORT" --strictPort &
preview_pid=$!
google-chrome --enable-gpu --ozone-platform=x11 --window-size=1366,800 --no-first-run \
  --disable-background-networking --remote-debugging-port="$CV_CHROME_PORT" --user-data-dir="$profile" \
  about:blank >"$CV_M6B1_CAPTURE/chrome-$CV_M6B1_STAGE.log" 2>&1 &
chrome_pid=$!
(
  failures=0
  while sleep 2; do
    awk '/MemAvailable:/ {print $2/1024 " MiB"}' /proc/meminfo
    awk '/^SwapTotal:/ {total=$2} /^SwapFree:/ {free=$2} END {print "swap_used_mib=" (total-free)/1024}' /proc/meminfo
    awk '/^(some|full) /' /proc/pressure/memory
    if check_memory; then failures=0; else failures=$((failures+1)); fi
    if (( failures >= 3 )); then echo 'Memory guard stopped session'; kill -TERM "$$"; break; fi
  done
) >"$CV_M6B1_CAPTURE/guard-$CV_M6B1_STAGE.log" &
watch_pid=$!
ready=0
for ((attempt=0; attempt<40; attempt++)); do
  if curl -fsS "http://127.0.0.1:$CV_CHROME_PORT/json/list" >/dev/null 2>&1 &&
     curl -fsS "http://127.0.0.1:$CV_PREVIEW_PORT/digital-twin" >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 0.5
done
if (( ! ready )); then echo 'Chrome or preview failed to start'; exit 1; fi
case "$CV_M6B1_STAGE" in
  smoke)
    export CV_M5C_MODE=diagnostic CV_TWIN_QUERY='&environment=1'
    export CV_TWIN_SNAPSHOT="$CV_M6B1_CAPTURE/recycling.json"
    browser_test=milestone5c ;;
  crossing)
    export PHASE5B_SCENARIO='&environment=1'
    export PHASE5B_CAPTURE="$CV_M6B1_CAPTURE/crossing"
    browser_test=milestone5b-smoke ;;
  *) browser_test=${CV_BROWSER_DRIVER:-milestone6b-1} ;;
esac
timeout "${CV_BROWSER_TIMEOUT:-430}" node "tests/browser/$browser_test.mjs" &
driver_pid=$!
status=0
wait "$driver_pid" || status=$?
echo "Browser regression exit status $status"
exit "$status"
