import * as vscode from 'vscode';
import { ExtensionLogger } from '../utils/logger';

export const TEST_COMMAND_ID = 'fileProperties.test';

/**
 * Registers the Phase 1 test command to verify extension activation and command execution.
 */
export function registerTestCommand(logger: ExtensionLogger): vscode.Disposable {
  return vscode.commands.registerCommand(TEST_COMMAND_ID, () => {
    logger.info('Executed File Properties test command.');
    void vscode.window.showInformationMessage('File Properties extension is active.');
  });
}
