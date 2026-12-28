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

node_bin_dir="$HOME/.local/share/statement-desk/node-current/bin"
node_is_usable=false
if command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1; then
  node_major="$(node -p 'Number(process.versions.node.split(".")[0])')"
  if (( node_major >= 22 )); then
    node_is_usable=true
  fi
fi

if [[ "$node_is_usable" != true ]]; then
  case "$(uname -m)" in
    arm64) node_arch="arm64" ;;
    x86_64) node_arch="x64" ;;
    *)
      echo "Unsupported Mac architecture: $(uname -m)." >&2
      exit 1
      ;;
  esac

  echo "Installing the official Node.js 22 runtime for macOS ($node_arch)..."
  node_url="https://nodejs.org/dist/latest-v22.x"
  install_root="$HOME/.local/share/statement-desk"
  mkdir -p "$install_root"
  temp_dir="$(mktemp -d "$install_root/.node-install.XXXXXX")"
  trap 'rm -rf "$temp_dir"' EXIT
  curl --proto '=https' --tlsv1.2 -fsSL "$node_url/SHASUMS256.txt" -o "$temp_dir/SHASUMS256.txt"
  archive_name="$(awk -v arch="$node_arch" '$2 ~ ("-darwin-" arch "\\.tar\\.gz$") { print $2; exit }' "$temp_dir/SHASUMS256.txt")"
  if [[ -z "$archive_name" ]]; then
    echo "Could not find the official Node.js archive for macOS ($node_arch)." >&2
    exit 1
  fi
  expected_checksum="$(awk -v name="$archive_name" '$2 == name { print $1; exit }' "$temp_dir/SHASUMS256.txt")"
  if [[ -z "$expected_checksum" ]]; then
    echo "Could not find the official checksum for $archive_name." >&2
    exit 1
  fi
  runtime_version="${archive_name#node-}"
  runtime_version="${runtime_version%%-darwin-*}"
  runtime_dir="$install_root/node-$runtime_version"
  if [[ ! -x "$runtime_dir/bin/node" || ! -x "$runtime_dir/bin/npm" ]]; then
    curl --proto '=https' --tlsv1.2 -fsSL "$node_url/$archive_name" -o "$temp_dir/$archive_name"
    actual_checksum="$(shasum -a 256 "$temp_dir/$archive_name" | awk '{ print $1 }')"
    if [[ "$actual_checksum" != "$expected_checksum" ]]; then
      echo "Node.js download checksum did not match the official checksum." >&2
      exit 1
    fi
    mkdir "$temp_dir/runtime"
    tar -xzf "$temp_dir/$archive_name" --strip-components=1 -C "$temp_dir/runtime"
    if [[ ! -x "$temp_dir/runtime/bin/node" || ! -x "$temp_dir/runtime/bin/npm" ]]; then
      echo "The downloaded Node.js archive is missing node or npm." >&2
      exit 1
    fi
    mv "$temp_dir/runtime" "$runtime_dir"
  fi
  ln -sfn "$runtime_dir" "$install_root/node-current"
  export PATH="$node_bin_dir:$PATH"
  path_line='export PATH="$HOME/.local/share/statement-desk/node-current/bin:$PATH"'
  profile="$HOME/.zprofile"
  if ! grep -Fqx "$path_line" "$profile" 2>/dev/null; then
    printf '\n# Node.js added by Statement Desk setup\n%s\n' "$path_line" >> "$profile"
  fi
  rm -rf "$temp_dir"
  trap - EXIT
fi

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Node.js and npm are required but were not found." >&2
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
