const { existsSync } = require('node:fs');
const { createServer } = require('node:http');
const next = require('next');

const host = '127.0.0.1';
const port = Number(process.env.WORKBENCH_PORT);
const token = process.env.WORKBENCH_TOKEN;

async function start() {
  if (existsSync(process.env.WORKBENCH_SETTINGS)) process.loadEnvFile(process.env.WORKBENCH_SETTINGS);
  const backend = next({
    dev: false,
    dir: process.env.WORKBENCH_APP_PATH,
    hostname: host,
    port,
  });
  await backend.prepare();
  const handle = backend.getRequestHandler();
  const server = createServer(async (request, response) => {
    if (request.headers.host !== `${host}:${port}` || request.headers['x-workbench-desktop'] !== token) {
      response.writeHead(403).end('Open Workbench in the desktop app.');
      return;
    }
    delete request.headers['x-workbench-desktop'];
    try {
      await handle(request, response);
    } catch (error) {
      console.error(error);
      if (!response.headersSent) response.writeHead(500);
      response.end();
    }
  });
  server.once('error', (error) => {
    process.parentPort.postMessage({
      error: error.code === 'EADDRINUSE' ? `Port ${port} is already in use. Close the application using it and reopen Workbench.` : error.message,
    });
  });
  server.listen(port, host, () => process.parentPort.postMessage({ ready: true }));
}

start().catch((error) => process.parentPort.postMessage({ error: error.message }));
