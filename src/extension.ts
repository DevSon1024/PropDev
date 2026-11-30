import * as vscode from 'vscode';
import { registerTestCommand } from './commands/testCommand';
import { registerViewPropertiesCommand } from './commands/viewPropertiesCommand';
import { ExtensionLogger } from './utils/logger';

let extensionLogger: ExtensionLogger | undefined;

/**
 * Activates the PropDev extension.
 */
export function activate(context: vscode.ExtensionContext): void {
  const logger = new ExtensionLogger('PropDev');
  extensionLogger = logger;
  context.subscriptions.push(logger);

  const testCommandDisposable = registerTestCommand(logger);
  const viewPropertiesDisposable = registerViewPropertiesCommand(context.extensionUri, logger);
  context.subscriptions.push(testCommandDisposable, viewPropertiesDisposable);

  logger.info('PropDev extension activated.');
}

/**
 * Deactivates the PropDev extension.
 */
export function deactivate(): void {
  extensionLogger?.info('PropDev extension deactivated.');
  extensionLogger = undefined;
}
