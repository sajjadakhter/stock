#!/bin/bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "This setup script is for macOS only." >&2
  exit 1
fi

if ! xcode-select -p >/dev/null 2>&1; then
  echo "Installing Apple's Command Line Tools is required. Complete the macOS installer, then run this script again."
  if ! xcode-select --install; then
    echo "Could not start the Command Line Tools installer. Install it from Apple's Developer website, then retry." >&2
  fi
  exit 1
fi

brew_path=""
if command -v brew >/dev/null 2>&1; then
  brew_path="$(command -v brew)"
elif [[ -x /opt/homebrew/bin/brew ]]; then
  brew_path="/opt/homebrew/bin/brew"
elif [[ -x /usr/local/bin/brew ]]; then
  brew_path="/usr/local/bin/brew"
else
  echo "Installing Homebrew..."
  install_script="$(mktemp "${TMPDIR:-/tmp}/statement-desk-homebrew.XXXXXX")"
  trap 'rm -f "$install_script"' EXIT
  curl --proto '=https' --tlsv1.2 -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh -o "$install_script"
  /bin/bash "$install_script"
  rm -f "$install_script"
  trap - EXIT

  if command -v brew >/dev/null 2>&1; then
    brew_path="$(command -v brew)"
  elif [[ -x /opt/homebrew/bin/brew ]]; then
    brew_path="/opt/homebrew/bin/brew"
  elif [[ -x /usr/local/bin/brew ]]; then
    brew_path="/usr/local/bin/brew"
  else
    echo "Homebrew installation finished, but its executable was not found. Restart Terminal and run this script again." >&2
    exit 1
  fi
fi

brew_prefix="$("$brew_path" --prefix)"
path_line="export PATH=\"$brew_prefix/bin:$brew_prefix/sbin:\$PATH\""
profile="$HOME/.zprofile"
if ! grep -Fqx "$path_line" "$profile" 2>/dev/null; then
  printf '\n# Homebrew tools added by Statement Desk setup\n%s\n' "$path_line" >> "$profile"
fi
export PATH="$brew_prefix/bin:$brew_prefix/sbin:$PATH"

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  "$brew_path" install node
else
  node_major="$(node -p 'Number(process.versions.node.split(".")[0])')"
  if (( node_major < 22 )); then
    echo "Node.js 22 or newer is required; installing the current Homebrew Node.js."
    "$brew_path" install node
  fi
fi

export PATH="$brew_prefix/bin:$brew_prefix/sbin:$PATH"
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Node.js and npm were not found after Homebrew installation." >&2
  exit 1
fi

node_major="$(node -p 'Number(process.versions.node.split(".")[0])')"
if (( node_major < 22 )); then
  echo "Node.js 22 or newer is required; found $(node --version)." >&2
  exit 1
fi

if [[ ! -f "$PROJECT_ROOT/package-lock.json" ]]; then
  echo "package-lock.json is missing; run this script from a complete copy of the app." >&2
  exit 1
fi

echo "Installing app dependencies..."
cd "$PROJECT_ROOT"
npm ci

echo "Checking the native SQLite dependency..."
node --input-type=module -e 'import Database from "better-sqlite3"; const database = new Database(":memory:"); database.close();'

mkdir -p "$PROJECT_ROOT/data" "$PROJECT_ROOT/statements"

echo
echo "Setup complete."
echo "Start the app from this folder with: npm run dev"
echo "Open the local URL printed by Next.js (usually http://localhost:3000)."
echo "This copy starts with an empty local database; no statements or database files were imported."
