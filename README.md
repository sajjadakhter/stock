# Statement Desk

## Set up on a new Mac

Open Terminal and run this single command (no Git required):

```bash
curl -fsSL https://raw.githubusercontent.com/sajjadakhter/stock/main/install-mac.sh -o /tmp/statement-desk-install.sh && /bin/bash /tmp/statement-desk-install.sh
```

The repository must be public. This downloads only the bootstrap script; it downloads the source archive and runs the setup script itself. It installs Node.js in your home folder, so Homebrew is not required and both Intel and Apple Silicon Macs are supported. It logs output to `~/statement-desk-setup.log` and prints a copyable summary on success or failure. If the Mac asks to install Apple's Command Line Tools, finish that installer and run the same command again.

An internet connection is required for first-time setup. When sharing a copy, omit `node_modules/`, `.next/`, `data/`, and `statements/`; each user's database and uploaded financial statements should remain local.

After setup, open a new Terminal window so the Node.js PATH is loaded, then start the app from the project folder:

```sh
npm run dev
```

Open the local URL printed by Next.js, usually <http://localhost:3000>. Keep the Terminal window open while using the app; press `Control+C` there to stop it.

## Updating later

Stop the app with `Control+C`, then rerun the same command above. It downloads the latest bootstrap script and `main` source, then reinstalls the locked dependencies. The archive does not contain `data/` or `statements/`, so each user's local database and uploaded statements are preserved. This refreshes files in place; it does not create a Git remote or support local source edits.

Each copy stores its own database in `data/` and uploaded statements in `statements/`. Those folders are intentionally git-ignored. Do not include them when sharing the app source unless you intend to share that user's financial data.
