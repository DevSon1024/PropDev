import * as cp from 'child_process';
import * as path from 'path';
import { downloadAndUnzipVSCode } from '@vscode/test-electron';

async function main(): Promise<void> {
  const projectRoot = path.resolve(__dirname, '../..');
  const extensionDevelopmentPath = projectRoot;
  const extensionTestsPath = path.resolve(__dirname, './suite/index.js');
  const userDataDir = path.resolve(projectRoot, '.vscode-test/user-data');
  const extensionsDir = path.resolve(projectRoot, '.vscode-test/extensions');

  const vscodeExecutablePath = await downloadAndUnzipVSCode();

  const args = [
    '--no-sandbox',
    '--disable-gpu-sandbox',
    '--disable-updates',
    '--skip-welcome',
    '--skip-release-notes',
    '--disable-workspace-trust',
    `--user-data-dir=${userDataDir}`,
    `--extensions-dir=${extensionsDir}`,
    `--extensionDevelopmentPath=${extensionDevelopmentPath}`,
    `--extensionTestsPath=${extensionTestsPath}`,
  ];

  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;

  const exitCode = await new Promise<number>((resolve, reject) => {
    // Spawn directly with shell: false so workspace paths containing spaces are not split on Windows.
    const child = cp.spawn(vscodeExecutablePath, args, {
      stdio: 'inherit',
      shell: false,
      env,
    });

    child.on('error', reject);
    child.on('close', (code) => {
      resolve(code ?? 1);
    });
  });

  if (exitCode !== 0) {
    process.exit(exitCode);
  }
}

void main().catch((error: unknown) => {
  console.error('Failed to run extension tests:', error);
  process.exit(1);
});
