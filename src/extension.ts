import * as vscode from 'vscode';
import { registerTestCommand } from './commands/testCommand';
import { registerViewPropertiesCommand } from './commands/viewPropertiesCommand';
import { ExtensionLogger } from './utils/logger';

let extensionLogger: ExtensionLogger | undefined;

/**
 * Activates the File Properties extension.
 */
export function activate(context: vscode.ExtensionContext): void {
  const logger = new ExtensionLogger('File Properties');
  extensionLogger = logger;
  context.subscriptions.push(logger);

  const testCommandDisposable = registerTestCommand(logger);
  const viewPropertiesDisposable = registerViewPropertiesCommand(context.extensionUri, logger);
  context.subscriptions.push(testCommandDisposable, viewPropertiesDisposable);

  logger.info('File Properties extension activated.');
}

/**
 * Deactivates the File Properties extension.
 */
export function deactivate(): void {
  extensionLogger?.info('File Properties extension deactivated.');
  extensionLogger = undefined;
}
