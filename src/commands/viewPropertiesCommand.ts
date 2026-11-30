import * as vscode from 'vscode';
import { formatResourceKind, ResolvedResource } from '../models/resourceTypes';
import { PropertiesPanel } from '../providers/propertiesPanel';
import { resolveResource } from '../services/resourceResolver';
import { handleResourceError } from '../utils/errors';
import { ExtensionLogger } from '../utils/logger';

export const VIEW_PROPERTIES_COMMAND_ID = 'fileProperties.view';

/**
 * Registers the Explorer context menu "View Properties" command.
 */
export function registerViewPropertiesCommand(
  extensionUri: vscode.Uri,
  logger: ExtensionLogger
): vscode.Disposable {
  return vscode.commands.registerCommand(
    VIEW_PROPERTIES_COMMAND_ID,
    async (uri?: unknown): Promise<ResolvedResource | undefined> => {
      try {
        const resource = await resolveResource(uri);
        const typeLabel = formatResourceKind(resource.kind);

        logger.info(`Opening Properties panel for ${typeLabel}: ${resource.fsPath}`);
        await PropertiesPanel.createOrShow(extensionUri, resource.fsPath, logger);

        return resource;
      } catch (error: unknown) {
        const resourcePath = uri instanceof vscode.Uri ? uri.fsPath : undefined;
        handleResourceError(error, logger, resourcePath);
        return undefined;
      }
    }
  );
}
