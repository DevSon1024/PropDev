import * as assert from 'assert';
import * as vscode from 'vscode';
import { TEST_COMMAND_ID } from '../src/commands/testCommand';

suite('File Properties Extension Test Suite', () => {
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
});
