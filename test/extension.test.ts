import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { TEST_COMMAND_ID } from '../src/commands/testCommand';
import { VIEW_PROPERTIES_COMMAND_ID } from '../src/commands/viewPropertiesCommand';
import { ResolvedResource } from '../src/models/resourceTypes';
import { resolveResource } from '../src/services/resourceResolver';
import { ResourceAccessError } from '../src/utils/errors';

suite('File Properties Extension Test Suite', () => {
  let tempDir: string;

  suiteSetup(async () => {
    tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'file-properties-test-'));
  });

  suiteTeardown(async () => {
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  });

  test('Extension should be present and activate', async () => {
    const extension = vscode.extensions.getExtension('devson1024.file-properties');
    assert.ok(extension, 'Extension devson1024.file-properties should be registered');

    await extension.activate();
    assert.strictEqual(extension.isActive, true, 'Extension should be active');
  });

  test('Test command should be registered and executable', async () => {
    const commands = await vscode.commands.getCommands(true);
    assert.ok(
      commands.includes(TEST_COMMAND_ID),
      `Command ${TEST_COMMAND_ID} should be registered`
    );

    await assert.doesNotReject(async () => {
      await vscode.commands.executeCommand(TEST_COMMAND_ID);
    });
  });

  test('View Properties command should be registered', async () => {
    const commands = await vscode.commands.getCommands(true);
    assert.ok(
      commands.includes(VIEW_PROPERTIES_COMMAND_ID),
      `Command ${VIEW_PROPERTIES_COMMAND_ID} should be registered`
    );
  });

  test('View Properties handles an unopened regular file', async () => {
    const filePath = path.join(tempDir, 'unopened-sample.txt');
    await fs.promises.writeFile(filePath, 'hello world', 'utf8');

    const targetUri = vscode.Uri.file(filePath);
    const result = await vscode.commands.executeCommand<ResolvedResource | undefined>(
      VIEW_PROPERTIES_COMMAND_ID,
      targetUri
    );

    assert.ok(result, 'Command should return resolved resource for regular file');
    assert.strictEqual(result.name, 'unopened-sample.txt');
    assert.strictEqual(result.kind, 'file');
    assert.strictEqual(result.fsPath, targetUri.fsPath);
  });

  test('View Properties handles a populated directory and an empty directory', async () => {
    const emptyDir = path.join(tempDir, 'empty-dir');
    const populatedDir = path.join(tempDir, 'populated-dir');
    await fs.promises.mkdir(emptyDir);
    await fs.promises.mkdir(populatedDir);
    await fs.promises.writeFile(path.join(populatedDir, 'child.txt'), 'data', 'utf8');

    const emptyResult = await vscode.commands.executeCommand<ResolvedResource | undefined>(
      VIEW_PROPERTIES_COMMAND_ID,
      vscode.Uri.file(emptyDir)
    );
    assert.ok(emptyResult, 'Command should return resolved resource for empty directory');
    assert.strictEqual(emptyResult.name, 'empty-dir');
    assert.strictEqual(emptyResult.kind, 'directory');

    const populatedResult = await vscode.commands.executeCommand<ResolvedResource | undefined>(
      VIEW_PROPERTIES_COMMAND_ID,
      vscode.Uri.file(populatedDir)
    );
    assert.ok(populatedResult, 'Command should return resolved resource for populated directory');
    assert.strictEqual(populatedResult.name, 'populated-dir');
    assert.strictEqual(populatedResult.kind, 'directory');
  });

  test('View Properties handles missing or deleted resource safely', async () => {
    const missingPath = path.join(tempDir, 'deleted-file.txt');
    await fs.promises.writeFile(missingPath, 'temp', 'utf8');
    await fs.promises.unlink(missingPath);

    await assert.rejects(
      () => resolveResource(vscode.Uri.file(missingPath)),
      (err: unknown) => err instanceof ResourceAccessError && err.code === 'NOT_FOUND'
    );

    const commandResult = await vscode.commands.executeCommand<ResolvedResource | undefined>(
      VIEW_PROPERTIES_COMMAND_ID,
      vscode.Uri.file(missingPath)
    );
    assert.strictEqual(commandResult, undefined);
  });

  test('View Properties rejects unsupported URI schemes and invalid URIs safely', async () => {
    const virtualUri = vscode.Uri.parse('untitled:Untitled-1');

    await assert.rejects(
      () => resolveResource(virtualUri),
      (err: unknown) => err instanceof ResourceAccessError && err.code === 'UNSUPPORTED_RESOURCE'
    );

    await assert.rejects(
      () => resolveResource(undefined),
      (err: unknown) => err instanceof ResourceAccessError && err.code === 'INVALID_URI'
    );

    const virtualResult = await vscode.commands.executeCommand<ResolvedResource | undefined>(
      VIEW_PROPERTIES_COMMAND_ID,
      virtualUri
    );
    assert.strictEqual(virtualResult, undefined);

    const undefinedResult = await vscode.commands.executeCommand<ResolvedResource | undefined>(
      VIEW_PROPERTIES_COMMAND_ID,
      undefined
    );
    assert.strictEqual(undefinedResult, undefined);
  });

  test('resolveResource detects symbolic links via lstat without following them', async function () {
    const targetPath = path.join(tempDir, 'symlink-target.txt');
    const linkPath = path.join(tempDir, 'symlink-item.txt');
    await fs.promises.writeFile(targetPath, 'target', 'utf8');

    try {
      await fs.promises.symlink(targetPath, linkPath, 'file');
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

    const resolved = await resolveResource(vscode.Uri.file(linkPath));
    assert.strictEqual(resolved.kind, 'symlink');
    assert.strictEqual(resolved.name, 'symlink-item.txt');
  });
});
