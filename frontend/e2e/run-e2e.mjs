import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const backendDir = path.resolve(frontendDir, '..', 'backend');
const pythonExe = path.join(backendDir, '.venv', 'Scripts', 'python.exe');
const viteBin = path.join(frontendDir, 'node_modules', 'vite', 'bin', 'vite.js');
const pwCli = path.join(frontendDir, 'node_modules', '@playwright', 'test', 'cli.js');

const bePort = '18129';
const fePort = '15229';

const be = spawn(
  pythonExe,
  ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', bePort],
  { cwd: backendDir, stdio: 'inherit' },
);

const fe = spawn(
  process.execPath,
  [viteBin, '--port', fePort, '--host', '127.0.0.1'],
  {
    cwd: frontendDir,
    env: { ...process.env, VITE_API_URL: `http://127.0.0.1:${bePort}` },
    stdio: 'inherit',
  },
);

const killTree = (proc) => {
  if (!proc?.pid) return;
  try {
    spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
  } catch {}
};

const cleanup = () => {
  killTree(be);
  killTree(fe);
};

async function waitForUrl(url, timeoutMs = 240_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

try {
  console.log('Waiting for backend & frontend preview servers...');
  await waitForUrl(`http://127.0.0.1:${bePort}/api/health`);
  await waitForUrl(`http://127.0.0.1:${fePort}`);
  console.log('Both servers ready. Running Playwright Chrome E2E...');

  const exitCode = await new Promise((resolve) => {
    const pw = spawn(
      process.execPath,
      [pwCli, 'test', '--reporter=list'],
      {
        cwd: frontendDir,
        env: {
          ...process.env,
          PLAYWRIGHT_EXTERNAL_SERVERS: '1',
          E2E_BASE_URL: `http://127.0.0.1:${fePort}`,
        },
        stdio: 'inherit',
      },
    );
    pw.on('exit', (code) => resolve(code ?? 1));
  });

  cleanup();
  await new Promise((r) => setTimeout(r, 500));
  process.exit(exitCode);
} catch (err) {
  console.error(err);
  cleanup();
  await new Promise((r) => setTimeout(r, 500));
  process.exit(1);
}
