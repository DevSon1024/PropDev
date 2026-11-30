import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { analyzeFolder } from '../src/services/folderAnalysisService';

/**
 * Independent reference filesystem walk for verifying folderAnalysisService accuracy.
 */
async function independentWalk(dirPath: string): Promise<{ size: number; files: number; folders: number }> {
  let size = 0;
  let files = 0;
  let folders = 0;

  const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isSymbolicLink()) {
      continue;
    }
    if (entry.isDirectory()) {
      folders += 1;
      const sub = await independentWalk(full);
      size += sub.size;
      files += sub.files;
      folders += sub.folders;
    } else if (entry.isFile()) {
      const st = await fs.promises.lstat(full);
      files += 1;
      size += st.size;
    }
  }
  return { size, files, folders };
}

suite('Folder Analysis Service Test Suite', () => {
  let tempDir: string;

  suiteSetup(async () => {
    tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'file-properties-folder-'));
  });

  suiteTeardown(async () => {
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  });

  test('analyzes an empty folder accurately', async () => {
    const emptyDir = path.join(tempDir, 'empty');
    await fs.promises.mkdir(emptyDir);

    const result = await analyzeFolder(emptyDir);
    assert.strictEqual(result.status, 'completed');
    assert.strictEqual(result.totalSizeBytes, 0);
    assert.strictEqual(result.formattedTotalSize, '0 B');
    assert.strictEqual(result.fileCount, 0);
    assert.strictEqual(result.folderCount, 0);
    assert.strictEqual(result.skippedCount, 0);
  });

  test('analyzes nested folders and matches independent calculation', async () => {
    const projectDir = path.join(tempDir, 'Project');
    const assetsDir = path.join(projectDir, 'assets');
    const componentsDir = path.join(projectDir, 'components');
    await fs.promises.mkdir(assetsDir, { recursive: true });
    await fs.promises.mkdir(componentsDir, { recursive: true });

    await Promise.all([
      fs.promises.writeFile(path.join(projectDir, 'index.html'), '<html></html>', 'utf8'),
      fs.promises.writeFile(path.join(projectDir, 'app.js'), 'console.log(1);', 'utf8'),
      fs.promises.writeFile(path.join(projectDir, '.hidden-env'), 'KEY=VAL', 'utf8'),
      fs.promises.writeFile(path.join(assetsDir, 'logo.png'), Buffer.alloc(128, 1)),
      fs.promises.writeFile(path.join(assetsDir, 'banner.jpg'), Buffer.alloc(256, 2)),
      fs.promises.writeFile(path.join(componentsDir, 'Header.tsx'), 'export const H = 1;', 'utf8'),
      fs.promises.writeFile(path.join(componentsDir, 'Footer.tsx'), 'export const F = 2;', 'utf8'),
    ]);

    const expected = await independentWalk(projectDir);
    const actual = await analyzeFolder(projectDir);

    assert.strictEqual(actual.status, 'completed');
    assert.strictEqual(actual.fileCount, 7);
    assert.strictEqual(actual.folderCount, 2);
    assert.strictEqual(actual.fileCount, expected.files);
    assert.strictEqual(actual.folderCount, expected.folders);
    assert.strictEqual(actual.totalSizeBytes, expected.size);
    assert.strictEqual(actual.skippedCount, 0);
  });

  test('handles many small files, large files, and deep directory structures', async () => {
    const stressDir = path.join(tempDir, 'stress');
    await fs.promises.mkdir(stressDir);

    // 150 small files
    await Promise.all(
      Array.from({ length: 150 }, (_, i) =>
        fs.promises.writeFile(path.join(stressDir, `small-${i}.txt`), `item-${i}`, 'utf8')
      )
    );

    // 1 large 2 MB file
    const largePath = path.join(stressDir, 'large.bin');
    const handle = await fs.promises.open(largePath, 'w');
    try {
      await handle.truncate(2 * 1024 * 1024);
    } finally {
      await handle.close();
    }

    // Deep nested chain (25 levels)
    let current = stressDir;
    for (let depth = 0; depth < 25; depth += 1) {
      current = path.join(current, `level-${depth}`);
      await fs.promises.mkdir(current);
    }
    await fs.promises.writeFile(path.join(current, 'deep-leaf.txt'), 'leaf', 'utf8');

    const expected = await independentWalk(stressDir);
    const actual = await analyzeFolder(stressDir);

    assert.strictEqual(actual.status, 'completed');
    assert.strictEqual(actual.fileCount, expected.files);
    assert.strictEqual(actual.folderCount, expected.folders);
    assert.strictEqual(actual.totalSizeBytes, expected.size);
  });

  test('does not follow symbolic links or enter circular symlink loops', async function () {
    const symDir = path.join(tempDir, 'symlinks');
    const outsideDir = path.join(tempDir, 'outside-target');
    await fs.promises.mkdir(symDir);
    await fs.promises.mkdir(outsideDir);
    await fs.promises.writeFile(path.join(symDir, 'real.txt'), '12345', 'utf8');
    await fs.promises.writeFile(path.join(outsideDir, 'external.txt'), 'external-data-12345', 'utf8');

    try {
      await fs.promises.symlink(outsideDir, path.join(symDir, 'link-to-outside'), 'dir');
      await fs.promises.symlink(symDir, path.join(symDir, 'circular-self'), 'dir');
    } catch (error: unknown) {
      const code = typeof error === 'object' && error !== null && 'code' in error
        ? (error as { code?: string }).code
        : undefined;
      if (code === 'EPERM' || code === 'EACCES') {
        this.skip();
        return;
      }
      throw error;
    }

    const result = await analyzeFolder(symDir);
    assert.strictEqual(result.status, 'completed');
    assert.strictEqual(result.fileCount, 1);
    assert.strictEqual(result.folderCount, 0);
    assert.strictEqual(result.symlinkCount, 2);
    assert.strictEqual(result.totalSizeBytes, 5);
  });

  test('supports cancellation via AbortController', async () => {
    const cancelDir = path.join(tempDir, 'cancel-dir');
    await fs.promises.mkdir(cancelDir);
    await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        fs.promises.writeFile(path.join(cancelDir, `f-${i}.txt`), 'data', 'utf8')
      )
    );

    const controller = new AbortController();
    controller.abort();

    const result = await analyzeFolder(cancelDir, { signal: controller.signal });
    assert.strictEqual(result.status, 'cancelled');
  });

  test('reports error status when root directory does not exist', async () => {
    const missingDir = path.join(tempDir, 'nonexistent-folder');
    const result = await analyzeFolder(missingDir);
    assert.strictEqual(result.status, 'error');
    assert.ok(result.errorMessage && result.errorMessage.length > 0);
  });
});
