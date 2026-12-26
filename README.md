# Statement Desk

## Set up on a new Mac

Open Terminal and run this single command:

```bash
if [ ! -d "$HOME/stock/.git" ]; then git clone https://github.com/sajjadakhter/stock.git "$HOME/stock"; fi && cd "$HOME/stock" && ./setup-mac.sh
```

If the Mac asks to install Apple's Command Line Tools, finish that installer and run the same command again. The setup script installs Homebrew if needed, installs Node.js if it is missing or older than 22, installs the locked npm dependencies, and checks that SQLite loads. If the GitHub repository is private, give the client collaborator access first.

An internet connection is required for first-time setup. When sharing a copy, omit `node_modules/`, `.next/`, `data/`, and `statements/`; each user's database and uploaded financial statements should remain local.

After setup, open a new Terminal window so the Homebrew PATH is loaded, then start the app from the project folder:

```sh
npm run dev
```

Open the local URL printed by Next.js, usually <http://localhost:3000>. Keep the Terminal window open while using the app; press `Control+C` there to stop it.

Each copy stores its own database in `data/` and uploaded statements in `statements/`. Those folders are intentionally git-ignored. Do not include them when sharing the app source unless you intend to share that user's financial data.
