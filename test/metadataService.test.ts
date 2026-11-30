import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { getResourceMetadata } from '../src/services/metadataService';
import { ResourceAccessError } from '../src/utils/errors';
import { formatBytes, formatPosixMode } from '../src/utils/formatters';
import { inferMimeTypeFromExtension } from '../src/utils/mimeTypes';

suite('Metadata Engine Test Suite', () => {
  let tempDir: string;

  suiteSetup(async () => {
    tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'file-properties-meta-'));
  });

  suiteTeardown(async () => {
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  });

  test('retrieves metadata for a small file with extension-inferred MIME type', async () => {
    const filePath = path.join(tempDir, 'config.json');
    const content = '{"ok":true}';
    await fs.promises.writeFile(filePath, content, 'utf8');

    const meta = await getResourceMetadata(filePath);
    assert.strictEqual(meta.kind, 'file');
    if (meta.kind !== 'file') {
      return;
    }

    assert.strictEqual(meta.name, 'config.json');
    assert.strictEqual(meta.baseName, 'config');
    assert.strictEqual(meta.extension, '.json');
    assert.strictEqual(meta.fullPath, path.resolve(filePath));
    assert.strictEqual(meta.parentDirectory, path.resolve(tempDir));
    assert.strictEqual(meta.sizeBytes, Buffer.byteLength(content, 'utf8'));
    assert.strictEqual(meta.formattedSize, '11 B');
    assert.strictEqual(meta.mime.mimeType, 'application/json');
    assert.strictEqual(meta.mime.source, 'extension-inferred');
    assert.strictEqual(meta.mime.isContentVerified, false);
    assert.strictEqual(meta.isHidden, false);
    assert.strictEqual(meta.isSymbolicLink, false);
    assert.ok(typeof meta.timestamps.mtimeMs === 'number' && meta.timestamps.mtimeMs > 0);
    assert.ok(typeof meta.timestamps.ctimeMs === 'number' && meta.timestamps.ctimeMs > 0);
    assert.strictEqual(meta.permissions.readable, true);

    if (process.platform === 'win32') {
      assert.strictEqual(meta.owner.supported, false);
      assert.strictEqual(meta.owner.reason, 'Not available on this platform');
      assert.strictEqual(meta.permissions.detailedSupported, false);
    } else {
      assert.strictEqual(meta.owner.supported, true);
      assert.strictEqual(typeof meta.owner.uid, 'number');
      assert.strictEqual(typeof meta.owner.gid, 'number');
      assert.strictEqual(meta.permissions.detailedSupported, true);
      assert.ok(meta.permissions.posixMode);
    }
  });

  test('retrieves metadata for an empty file (0 bytes)', async () => {
    const filePath = path.join(tempDir, 'empty.txt');
    await fs.promises.writeFile(filePath, '');

    const meta = await getResourceMetadata(filePath);
    assert.strictEqual(meta.kind, 'file');
    if (meta.kind !== 'file') {
      return;
    }
    assert.strictEqual(meta.sizeBytes, 0);
    assert.strictEqual(meta.formattedSize, '0 B');
    assert.strictEqual(meta.mime.mimeType, 'text/plain');
  });

  test('retrieves metadata for a large file (> 2 MB) without reading contents', async () => {
    const filePath = path.join(tempDir, 'large-file.bin');
    const size = 2 * 1024 * 1024 + 512 * 1024; // 2.5 MB
    const handle = await fs.promises.open(filePath, 'w');
    try {
      await handle.truncate(size);
    } finally {
      await handle.close();
    }

    const meta = await getResourceMetadata(filePath);
    assert.strictEqual(meta.kind, 'file');
    if (meta.kind !== 'file') {
      return;
    }
    assert.strictEqual(meta.sizeBytes, size);
    assert.strictEqual(meta.formattedSize, '2.50 MB');
    assert.strictEqual(meta.mime.mimeType, 'application/octet-stream');
  });

  test('handles files without extensions, hidden files, spaces, and Unicode filenames', async () => {
    const noExtPath = path.join(tempDir, 'Makefile');
    const hiddenPath = path.join(tempDir, '.hidden-rc');
    const spacesPath = path.join(tempDir, 'my sample document.pdf');
    const unicodePath = path.join(tempDir, 'résumé-日本語.css');

    await Promise.all([
      fs.promises.writeFile(noExtPath, 'all:', 'utf8'),
      fs.promises.writeFile(hiddenPath, 'secret=1', 'utf8'),
      fs.promises.writeFile(spacesPath, '%PDF-1.4', 'utf8'),
      fs.promises.writeFile(unicodePath, 'body{}', 'utf8'),
    ]);

    const noExtMeta = await getResourceMetadata(noExtPath);
    assert.strictEqual(noExtMeta.kind, 'file');
    assert.strictEqual(noExtMeta.extension, '');
    assert.strictEqual(noExtMeta.baseName, 'Makefile');
    if (noExtMeta.kind === 'file') {
      assert.strictEqual(noExtMeta.mime.mimeType, 'application/octet-stream');
    }

    const hiddenMeta = await getResourceMetadata(hiddenPath);
    assert.strictEqual(hiddenMeta.isHidden, true);

    const spacesMeta = await getResourceMetadata(spacesPath);
    assert.strictEqual(spacesMeta.name, 'my sample document.pdf');
    if (spacesMeta.kind === 'file') {
      assert.strictEqual(spacesMeta.mime.mimeType, 'application/pdf');
    }

    const unicodeMeta = await getResourceMetadata(unicodePath);
    assert.strictEqual(unicodeMeta.name, 'résumé-日本語.css');
    if (unicodeMeta.kind === 'file') {
      assert.strictEqual(unicodeMeta.mime.mimeType, 'text/css');
    }
  });

  test('retrieves directory metadata without reporting inode size as folder size', async () => {
    const dirPath = path.join(tempDir, 'sample-folder');
    await fs.promises.mkdir(dirPath);

    const meta = await getResourceMetadata(dirPath);
    assert.strictEqual(meta.kind, 'directory');
    if (meta.kind !== 'directory') {
      return;
    }
    assert.strictEqual(meta.name, 'sample-folder');
    assert.strictEqual(meta.extension, '');
    assert.strictEqual(meta.sizeBytes, undefined);
    assert.strictEqual(meta.formattedSize, undefined);
  });

  test('detects read-only files accurately', async () => {
    const readOnlyPath = path.join(tempDir, 'readonly.txt');
    await fs.promises.writeFile(readOnlyPath, 'locked', 'utf8');
    await fs.promises.chmod(readOnlyPath, 0o444);

    try {
      const meta = await getResourceMetadata(readOnlyPath);
      assert.strictEqual(meta.permissions.readable, true);
      assert.strictEqual(meta.permissions.writable, false);
      assert.strictEqual(meta.permissions.isReadOnly, true);
    } finally {
      await fs.promises.chmod(readOnlyPath, 0o666);
    }
  });

  test('reflects fresh metadata without stale caching', async () => {
    const filePath = path.join(tempDir, 'freshness.txt');
    await fs.promises.writeFile(filePath, 'one', 'utf8');

    const first = await getResourceMetadata(filePath);
    assert.strictEqual(first.kind, 'file');
    if (first.kind === 'file') {
      assert.strictEqual(first.sizeBytes, 3);
    }

    await fs.promises.writeFile(filePath, 'one-two-three', 'utf8');
    const second = await getResourceMetadata(filePath);
    assert.strictEqual(second.kind, 'file');
    if (second.kind === 'file') {
      assert.strictEqual(second.sizeBytes, 13);
    }
  });

  test('handles missing resources with structured ResourceAccessError', async () => {
    const missingPath = path.join(tempDir, 'does-not-exist.txt');

    await assert.rejects(
      () => getResourceMetadata(missingPath),
      (err: unknown) => err instanceof ResourceAccessError && err.code === 'NOT_FOUND'
    );
  });

  test('handles symbolic links (valid and broken) via lstat', async function () {
    const targetPath = path.join(tempDir, 'link-target.txt');
    const validLink = path.join(tempDir, 'valid-link.txt');
    const brokenLink = path.join(tempDir, 'broken-link.txt');
    await fs.promises.writeFile(targetPath, 'hello', 'utf8');

    try {
      await fs.promises.symlink(targetPath, validLink, 'file');
      await fs.promises.symlink(path.join(tempDir, 'nonexistent-target.txt'), brokenLink, 'file');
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

    const validMeta = await getResourceMetadata(validLink);
    assert.strictEqual(validMeta.kind, 'symlink');
    assert.strictEqual(validMeta.isSymbolicLink, true);
    assert.strictEqual(validMeta.symlinkTargetExists, true);

    const brokenMeta = await getResourceMetadata(brokenLink);
    assert.strictEqual(brokenMeta.kind, 'symlink');
    assert.strictEqual(brokenMeta.isSymbolicLink, true);
    assert.strictEqual(brokenMeta.symlinkTargetExists, false);
  });

  test('utility formatters and MIME inference work as expected', () => {
    assert.strictEqual(formatBytes(0), '0 B');
    assert.strictEqual(formatBytes(1024), '1.00 KB');
    assert.strictEqual(formatBytes(15 * 1024), '15.0 KB');
    assert.deepStrictEqual(formatPosixMode(0o100644), {
      octal: '0644',
      symbolic: 'rw-r--r--',
    });

    assert.strictEqual(inferMimeTypeFromExtension('.html').mimeType, 'text/html');
    assert.strictEqual(inferMimeTypeFromExtension('.js').mimeType, 'text/javascript');
    assert.strictEqual(inferMimeTypeFromExtension('.png').mimeType, 'image/png');
    assert.strictEqual(inferMimeTypeFromExtension('.unknownext').mimeType, 'application/octet-stream');
  });
});
