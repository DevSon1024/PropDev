import { FolderAnalysisResult } from './folderAnalysisTypes';
import { ResourceMetadata } from './metadataTypes';

/**
 * Whitelisted resource fields that can be copied via the extension host.
 */
export type CopyableField =
  | 'name'
  | 'directory'
  | 'fullPath'
  | 'extension'
  | 'exactSize';

const COPYABLE_FIELDS: ReadonlySet<string> = new Set<CopyableField>([
  'name',
  'directory',
  'fullPath',
  'extension',
  'exactSize',
]);

/**
 * Messages sent from the extension host to the Properties Webview.
 */
export type ExtensionToWebviewMessage =
  | {
      readonly type: 'loading';
      readonly path: string;
      readonly isRefresh: boolean;
    }
  | {
      readonly type: 'loaded';
      readonly metadata: ResourceMetadata;
    }
  | {
      readonly type: 'error';
      readonly message: string;
      readonly path?: string;
    }
  | {
      readonly type: 'copied';
      readonly field: CopyableField;
      readonly label: string;
    }
  | {
      readonly type: 'folderAnalysis';
      readonly analysis: FolderAnalysisResult;
    };

/**
 * Messages sent from the Properties Webview to the extension host.
 * Never accepts arbitrary filesystem paths from the Webview.
 */
export type WebviewToExtensionMessage =
  | { readonly type: 'ready' }
  | { readonly type: 'refresh' }
  | { readonly type: 'close' }
  | { readonly type: 'openDirectory' }
  | { readonly type: 'revealResource' }
  | { readonly type: 'cancelFolderAnalysis' }
  | { readonly type: 'copy'; readonly field: CopyableField };

/**
 * Runtime type guard for incoming Webview messages.
 */
export function isWebviewToExtensionMessage(value: unknown): value is WebviewToExtensionMessage {
  if (typeof value !== 'object' || value === null || !('type' in value)) {
    return false;
  }

  const candidate = value as { type?: unknown; field?: unknown };
  switch (candidate.type) {
    case 'ready':
    case 'refresh':
    case 'close':
    case 'openDirectory':
    case 'revealResource':
    case 'cancelFolderAnalysis':
      return true;
    case 'copy':
      return typeof candidate.field === 'string' && COPYABLE_FIELDS.has(candidate.field);
    default:
      return false;
  }
}
