# Workbench IDE

Workbench is a browser IDE with a web preview, a Python interpreter, and an AI assistant that can edit project files and run commands.

## Windows desktop app

From this folder, run `npm ci` and `npm run desktop` to build and open Workbench in Electron. The source launch reads this folder's `.env.local`.

Run `npm run desktop:package` to build an unsigned Windows installer in `release/`. The installed app bundles its Node.js runtime. After its first launch, configure AI or GitHub in `%APPDATA%\Workbench IDE\.env.local` and restart Workbench. Desktop accounts and projects use the desktop app's data folder. The Docker requirement for Bash commands also applies to the desktop app.

Installed copies check GitHub Releases at startup and every 30 minutes. The top bar's Refresh / update control checks immediately; when a download is ready, click Restart to update. The same desktop data folder is retained. To publish an update, raise the version in `package.json` and the lockfile, then push a matching `v<version>` tag. The Windows release workflow uploads the installer and its update metadata. The first copy with this control must be installed once.

## Run locally

1. Install Node.js 24 or newer and run `npm ci`.
2. Copy `.env.local.example` to `.env.local`. Configure Gemini or set `AI_PROVIDER=groq` and add your Groq key.
3. Run `npm run dev -- --hostname 127.0.0.1` and open `http://127.0.0.1:3000`.

Bash commands use Docker Desktop on Windows and macOS, or a running Docker engine on Linux. Workbench downloads the terminal image on its first run. Commands run in an offline container with a snapshot of your project.

Use **Account** to create a separate workspace. Account files and edit history are stored on the server in `.workbench/`. Guest files and history stay in the browser. Use **Edit history** to review changes, export a report, or restore a deleted file.
