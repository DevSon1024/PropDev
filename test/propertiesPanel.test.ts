import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { isWebviewToExtensionMessage } from '../src/models/webviewMessages';
import { buildPropertiesHtml, escapeHtml } from '../src/providers/propertiesHtml';
import { PropertiesPanel } from '../src/providers/propertiesPanel';
import { getResourceMetadata } from '../src/services/metadataService';
import { ExtensionLogger } from '../src/utils/logger';

suite('Properties Webview Panel Test Suite', () => {
  let tempDir: string;
  let extensionUri: vscode.Uri;
  let logger: ExtensionLogger;

  suiteSetup(async () => {
    tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'file-properties-ui-'));
    const ext = vscode.extensions.getExtension('devson1024.file-properties');
    assert.ok(ext, 'Extension should be present');
    await ext.activate();
    extensionUri = ext.extensionUri;
    logger = new ExtensionLogger('File Properties Test');
  });

  suiteTeardown(async () => {
    logger.dispose();
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  });

  test('escapeHtml neutralizes HTML injection characters', () => {
    assert.strictEqual(
      escapeHtml('<script>alert("xss" & \'1\')</script>'),
      '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;1&#39;)&lt;/script&gt;'
    );
  });

  test('isWebviewToExtensionMessage validates all Phase 5 actions and rejects unsafe payloads', () => {
    assert.strictEqual(isWebviewToExtensionMessage({ type: 'ready' }), true);
    assert.strictEqual(isWebviewToExtensionMessage({ type: 'refresh' }), true);
    assert.strictEqual(isWebviewToExtensionMessage({ type: 'close' }), true);
    assert.strictEqual(isWebviewToExtensionMessage({ type: 'openDirectory' }), true);
    assert.strictEqual(isWebviewToExtensionMessage({ type: 'revealResource' }), true);
    assert.strictEqual(isWebviewToExtensionMessage({ type: 'cancelFolderAnalysis' }), true);
    assert.strictEqual(isWebviewToExtensionMessage({ type: 'copy', field: 'name' }), true);
    assert.strictEqual(isWebviewToExtensionMessage({ type: 'copy', field: 'directory' }), true);
    assert.strictEqual(isWebviewToExtensionMessage({ type: 'copy', field: 'fullPath' }), true);
    assert.strictEqual(isWebviewToExtensionMessage({ type: 'copy', field: 'extension' }), true);
    assert.strictEqual(isWebviewToExtensionMessage({ type: 'copy', field: 'exactSize' }), true);

    assert.strictEqual(isWebviewToExtensionMessage(null), false);
    assert.strictEqual(isWebviewToExtensionMessage({ type: 'exec' }), false);
    assert.strictEqual(isWebviewToExtensionMessage({ type: 'copy', field: 'unknown' }), false);
    assert.strictEqual(isWebviewToExtensionMessage({ type: 'copy' }), false);
    assert.strictEqual(isWebviewToExtensionMessage('refresh'), false);
  });

  test('opens Webview panel and loads matching metadata for required file and folder types', async () => {
    const emptyDir = path.join(tempDir, 'empty-folder');
    const populatedDir = path.join(tempDir, 'populated-folder');
    await fs.promises.mkdir(emptyDir);
    await fs.promises.mkdir(populatedDir);
    await fs.promises.writeFile(path.join(populatedDir, 'inside.txt'), 'inside', 'utf8');

    const fixtures: Array<{ path: string; expectedMime?: string }> = [
      { path: path.join(tempDir, 'index.html'), expectedMime: 'text/html' },
      { path: path.join(tempDir, 'app.js'), expectedMime: 'text/javascript' },
      { path: path.join(tempDir, 'icon.png'), expectedMime: 'image/png' },
      { path: path.join(tempDir, 'doc.pdf'), expectedMime: 'application/pdf' },
      { path: path.join(tempDir, 'LICENSE'), expectedMime: 'application/octet-stream' },
    ];

    for (const fixture of fixtures) {
      await fs.promises.writeFile(fixture.path, 'sample', 'utf8');
    }

    const targets = [...fixtures.map((f) => f.path), emptyDir, populatedDir];

    for (const targetPath of targets) {
      const expected = await getResourceMetadata(targetPath);
      const panelInstance = await PropertiesPanel.createOrShow(extensionUri, targetPath, logger);

      try {
        const webviewPanel = panelInstance.getWebviewPanel();
        assert.strictEqual(webviewPanel.viewType, PropertiesPanel.viewType);

        const html = buildPropertiesHtml(webviewPanel.webview, extensionUri, 'Test <Title>');
        assert.ok(html.includes("default-src 'none'"));
        assert.ok(html.includes('Test &lt;Title&gt;'));

        const actual = panelInstance.getLastMetadata();
        assert.ok(actual, `Panel should load metadata for ${targetPath}`);
        assert.strictEqual(actual.name, expected.name);
        assert.strictEqual(actual.kind, expected.kind);
        assert.strictEqual(actual.fullPath, expected.fullPath);

        const fixture = fixtures.find((f) => f.path === targetPath);
        if (fixture && actual.kind === 'file') {
          assert.strictEqual(actual.mime.mimeType, fixture.expectedMime);
        }
      } finally {
        panelInstance.dispose();
      }
    }
  });

  test('copies actual metadata fields to clipboard and ignores untrusted messages', async () => {
    const filePath = path.join(tempDir, 'copy-target.ts');
    await fs.promises.writeFile(filePath, 'export const x = 1;', 'utf8');

    const panelInstance = await PropertiesPanel.createOrShow(extensionUri, filePath, logger);
    try {
      await panelInstance.handleWebviewMessage({ type: 'copy', field: 'name' });
      assert.strictEqual(await vscode.env.clipboard.readText(), 'copy-target.ts');

      await panelInstance.handleWebviewMessage({ type: 'copy', field: 'extension' });
      assert.strictEqual(await vscode.env.clipboard.readText(), '.ts');

      await panelInstance.handleWebviewMessage({ type: 'copy', field: 'directory' });
      assert.strictEqual(await vscode.env.clipboard.readText(), path.resolve(tempDir));

      await panelInstance.handleWebviewMessage({ type: 'copy', field: 'fullPath' });
      assert.strictEqual(await vscode.env.clipboard.readText(), path.resolve(filePath));

      await panelInstance.handleWebviewMessage({ type: 'copy', field: 'exactSize' });
      assert.strictEqual(await vscode.env.clipboard.readText(), '19');

      // Invalid/untrusted messages must be ignored without throwing or altering clipboard
      await panelInstance.handleWebviewMessage({ type: 'exec', command: 'whoami' });
      assert.strictEqual(await vscode.env.clipboard.readText(), '19');
    } finally {
      panelInstance.dispose();
    }
  });

  test('refreshes metadata on file update, handles rename/delete, and reopens for another resource', async () => {
    const firstPath = path.join(tempDir, 'refresh-first.txt');
    const renamedPath = path.join(tempDir, 'refresh-renamed.txt');
    const secondPath = path.join(tempDir, 'second-resource.txt');

    await fs.promises.writeFile(firstPath, 'abc', 'utf8');
    await fs.promises.writeFile(secondPath, 'second', 'utf8');

    const panelInstance = await PropertiesPanel.createOrShow(extensionUri, firstPath, logger);
    try {
      const initial = panelInstance.getLastMetadata();
      assert.ok(initial && initial.kind === 'file');
      assert.strictEqual(initial.sizeBytes, 3);

      await fs.promises.writeFile(firstPath, 'abcdefg', 'utf8');
      await panelInstance.handleWebviewMessage({ type: 'refresh' });

      const updated = panelInstance.getLastMetadata();
      assert.ok(updated && updated.kind === 'file');
      assert.strictEqual(updated.sizeBytes, 7);

      // Rename the resource so the original path no longer exists
      await fs.promises.rename(firstPath, renamedPath);
      await assert.doesNotReject(async () => {
        await panelInstance.handleWebviewMessage({ type: 'refresh' });
      });

      // Open properties for another resource
      const secondPanel = await PropertiesPanel.createOrShow(extensionUri, secondPath, logger);
      try {
        const secondMeta = secondPanel.getLastMetadata();
        assert.ok(secondMeta);
        assert.strictEqual(secondMeta.name, 'second-resource.txt');
      } finally {
        secondPanel.dispose();
      }
    } finally {
      panelInstance.dispose();
    }
  });

  test('runs folder analysis asynchronously when opening a directory panel', async () => {
    const folderPath = path.join(tempDir, 'panel-folder-analysis');
    await fs.promises.mkdir(folderPath);
    await fs.promises.writeFile(path.join(folderPath, 'one.txt'), '1234', 'utf8');
    await fs.promises.writeFile(path.join(folderPath, 'two.txt'), '56789', 'utf8');

    const panelInstance = await PropertiesPanel.createOrShow(extensionUri, folderPath, logger);
    try {
      await panelInstance.waitForFolderAnalysis();
      const analysis = panelInstance.getLastFolderAnalysis();
      assert.ok(analysis, 'Folder analysis should complete for directory panel');
      assert.strictEqual(analysis.status, 'completed');
      assert.strictEqual(analysis.fileCount, 2);
      assert.strictEqual(analysis.totalSizeBytes, 9);
    } finally {
      panelInstance.dispose();
    }
  });
});
