# Statement Desk

## Set up on a new Mac

Open Terminal and run this single command (no Git required):

```bash
set -o pipefail && mkdir -p "$HOME/stock" && curl -fsSL https://github.com/sajjadakhter/stock/archive/refs/heads/main.tar.gz | tar -xz --strip-components=1 -C "$HOME/stock" && cd "$HOME/stock" && ./setup-mac.sh
```

This archive-download command requires the GitHub repository to be public. If the Mac asks to install Apple's Command Line Tools, finish that installer and run the same command again. The setup script installs Homebrew if needed, installs Node.js if it is missing or older than 22, installs the locked npm dependencies, and checks that SQLite loads. For a private repository, the client must first sign in to GitHub and download the source ZIP in a browser, or use an authenticated Git setup.

An internet connection is required for first-time setup. When sharing a copy, omit `node_modules/`, `.next/`, `data/`, and `statements/`; each user's database and uploaded financial statements should remain local.

After setup, open a new Terminal window so the Homebrew PATH is loaded, then start the app from the project folder:

```sh
npm run dev
```

Open the local URL printed by Next.js, usually <http://localhost:3000>. Keep the Terminal window open while using the app; press `Control+C` there to stop it.

## Updating later

Stop the app with `Control+C`, then rerun the same archive-download command above. It downloads the latest `main` source and reinstalls the locked dependencies. The archive does not contain `data/` or `statements/`, so each user's local database and uploaded statements are preserved. This refreshes files in place; it does not create a Git remote or support local source edits.

Each copy stores its own database in `data/` and uploaded statements in `statements/`. Those folders are intentionally git-ignored. Do not include them when sharing the app source unless you intend to share that user's financial data.
