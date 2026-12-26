#!/bin/bash
set -Eeuo pipefail

APP_DIR="$HOME/stock"
LOG_FILE="$HOME/statement-desk-setup.log"
ARCHIVE_URL="https://github.com/sajjadakhter/stock/archive/refs/heads/main.tar.gz"
CURRENT_STEP="Initialize installer"
ARCHIVE_FILE=""

if ! : > "$LOG_FILE"; then
  echo "Cannot write setup log to $LOG_FILE." >&2
  exit 1
fi
exec > >(tee -a "$LOG_FILE") 2>&1

platform_summary() {
  local version="unknown"
  if command -v sw_vers >/dev/null 2>&1 && ! version="$(sw_vers -productVersion 2>/dev/null)"; then
    version="unknown"
  fi
  printf "macOS %s (%s)" "$version" "$(uname -m)"
}

print_summary() {
  local result="$1"
  local exit_status="${2:-0}"
  local line_number="${3:-}"
  local node_version="not installed"
  local npm_version="not installed"
  if command -v node >/dev/null 2>&1 && ! node_version="$(node --version 2>/dev/null)"; then node_version="unavailable"; fi
  if command -v npm >/dev/null 2>&1 && ! npm_version="$(npm --version 2>/dev/null)"; then npm_version="unavailable"; fi

  printf '\n========== Statement Desk setup summary ==========\n'
  printf 'Result: %s\n' "$result"
  printf 'Step: %s\n' "$CURRENT_STEP"
  printf 'System: %s\n' "$(platform_summary)"
  printf 'Node.js: %s | npm: %s\n' "$node_version" "$npm_version"
  printf 'App folder: ~/stock\n'
  printf 'Setup log: ~/statement-desk-setup.log\n'
  if [[ "$result" == "FAILED" ]]; then
    printf 'Exit code: %s | installer line: %s\n' "$exit_status" "$line_number"
    printf 'If the error mentions Command Line Tools, finish the Apple installer and rerun the same command.\n'
    printf 'Recent output to include when asking for help:\n'
    tail -n 12 "$LOG_FILE" || true
  else
    printf 'Next: open a new Terminal window, then run: cd ~/stock && npm run dev\n'
  fi
  printf '==================================================\n'
}

handle_error() {
  local exit_status="$1"
  local line_number="$2"
  trap - ERR
  print_summary "FAILED" "$exit_status" "$line_number"
  exit "$exit_status"
}
trap 'handle_error "$?" "$LINENO"' ERR

abort_setup() {
  local message="$1"
  printf 'ERROR: %s\n' "$message" >&2
  print_summary "FAILED" 1 "preflight"
  exit 1
}

CURRENT_STEP="Check operating system"
if [[ "$(uname -s)" != "Darwin" ]]; then
  abort_setup "This installer supports macOS only."
fi

CURRENT_STEP="Check required macOS tools"
for tool in curl tar tee; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    abort_setup "Required command not found: $tool"
  fi
done

CURRENT_STEP="Check install folder"
if [[ -e "$APP_DIR" ]] && {
  [[ ! -f "$APP_DIR/package.json" ]] ||
  ! grep -Eq '"name"[[:space:]]*:[[:space:]]*"statement-desk"' "$APP_DIR/package.json";
}; then
  abort_setup "The folder ~/stock exists but does not look like Statement Desk. Move it or choose a different install folder."
fi

CURRENT_STEP="Download the latest public source archive"
ARCHIVE_FILE="$(mktemp "${TMPDIR:-/tmp}/statement-desk-source.XXXXXX")"
trap 'rm -f "$ARCHIVE_FILE"' EXIT
curl --proto '=https' --tlsv1.2 -fsSL "$ARCHIVE_URL" -o "$ARCHIVE_FILE"
tar -tzf "$ARCHIVE_FILE" >/dev/null

CURRENT_STEP="Extract app source into ~/stock"
mkdir -p "$APP_DIR"
tar -xzf "$ARCHIVE_FILE" --strip-components=1 -C "$APP_DIR"

CURRENT_STEP="Install app dependencies and check SQLite"
/bin/bash "$APP_DIR/setup-mac.sh"

CURRENT_STEP="Complete"
print_summary "SUCCESS"
