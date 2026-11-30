import { ResourceMetadata } from './metadataTypes';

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
    };

/**
 * Messages sent from the Properties Webview to the extension host.
 */
export type WebviewToExtensionMessage =
  | { readonly type: 'ready' }
  | { readonly type: 'refresh' }
  | { readonly type: 'close' };

/**
 * Runtime type guard for incoming Webview messages.
 */
export function isWebviewToExtensionMessage(value: unknown): value is WebviewToExtensionMessage {
  if (typeof value !== 'object' || value === null || !('type' in value)) {
    return false;
  }
  const type = (value as { type?: unknown }).type;
  return type === 'ready' || type === 'refresh' || type === 'close';
}
