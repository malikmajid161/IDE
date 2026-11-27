# Workbench IDE

Workbench is a browser IDE with a web preview, a Python interpreter, and an AI assistant that can edit project files and run commands.

## Run locally

1. Install Node.js 24 or newer and run `npm ci`.
2. Copy `.env.local.example` to `.env.local`. Configure Gemini or set `AI_PROVIDER=groq` and add your Groq key.
3. Run `npm run dev -- --hostname 127.0.0.1` and open `http://127.0.0.1:3000`.

Bash commands use Docker Desktop on Windows and macOS, or a running Docker engine on Linux. Workbench downloads the terminal image on its first run. Commands run in an offline container with a snapshot of your project.

Use **Account** to create a separate workspace. Account files and edit history are stored on the server in `.workbench/`. Guest files and history stay in the browser. Use **Edit history** to review changes, export a report, or restore a deleted file.
