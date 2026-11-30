import * as path from 'path';
import * as vscode from 'vscode';
import { ResourceMetadata } from '../models/metadataTypes';
import {
  ExtensionToWebviewMessage,
  isWebviewToExtensionMessage,
} from '../models/webviewMessages';
import { getResourceMetadata } from '../services/metadataService';
import { toResourceAccessError } from '../utils/errors';
import { ExtensionLogger } from '../utils/logger';
import { buildPropertiesHtml } from './propertiesHtml';

/**
 * Controls a Properties WebviewPanel for a single filesystem resource.
 */
export class PropertiesPanel implements vscode.Disposable {
  public static readonly viewType = 'fileProperties.panel';
  private static readonly panels = new Map<string, PropertiesPanel>();

  private readonly panel: vscode.WebviewPanel;
  private readonly extensionUri: vscode.Uri;
  private readonly targetPath: string;
  private readonly logger: ExtensionLogger;
  private readonly disposables: vscode.Disposable[] = [];

  private isDisposed = false;
  private webviewReady = false;
  private lastMetadata: ResourceMetadata | undefined;
  private pendingMessage: ExtensionToWebviewMessage | undefined;

  private constructor(
    panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    targetPath: string,
    logger: ExtensionLogger
  ) {
    this.panel = panel;
    this.extensionUri = extensionUri;
    this.targetPath = targetPath;
    this.logger = logger;

    const name = path.basename(targetPath) || targetPath;
    this.panel.title = `Properties: ${name}`;
    this.panel.webview.html = buildPropertiesHtml(
      this.panel.webview,
      this.extensionUri,
      this.panel.title
    );

    this.disposables.push(
      this.panel.onDidDispose(() => {
        this.dispose();
      }),
      this.panel.webview.onDidReceiveMessage((message: unknown) => {
        void this.handleWebviewMessage(message);
      })
    );
  }

  /**
   * Opens a new Properties panel for the given path, or reveals and refreshes an existing one.
   */
  public static async createOrShow(
    extensionUri: vscode.Uri,
    targetPath: string,
    logger: ExtensionLogger
  ): Promise<PropertiesPanel> {
    const normalizedKey = process.platform === 'win32'
      ? path.resolve(targetPath).toLowerCase()
      : path.resolve(targetPath);

    const existing = PropertiesPanel.panels.get(normalizedKey);
    if (existing && !existing.isDisposed) {
      existing.panel.reveal(vscode.ViewColumn.Active);
      await existing.loadMetadata(true);
      return existing;
    }

    const name = path.basename(targetPath) || targetPath;
    const panel = vscode.window.createWebviewPanel(
      PropertiesPanel.viewType,
      `Properties: ${name}`,
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'media')],
        retainContextWhenHidden: false,
      }
    );

    const instance = new PropertiesPanel(panel, extensionUri, path.resolve(targetPath), logger);
    PropertiesPanel.panels.set(normalizedKey, instance);
    await instance.loadMetadata(false);
    return instance;
  }

  public getLastMetadata(): ResourceMetadata | undefined {
    return this.lastMetadata;
  }

  public getWebviewPanel(): vscode.WebviewPanel {
    return this.panel;
  }

  public async loadMetadata(isRefresh: boolean): Promise<void> {
    if (this.isDisposed) {
      return;
    }

    this.postOrQueue({
      type: 'loading',
      path: this.targetPath,
      isRefresh,
    });

    try {
      const metadata = await getResourceMetadata(this.targetPath);
      if (this.isDisposed) {
        return;
      }
      this.lastMetadata = metadata;
      this.panel.title = `Properties: ${metadata.name}`;
      this.postOrQueue({
        type: 'loaded',
        metadata,
      });
    } catch (error: unknown) {
      if (this.isDisposed) {
        return;
      }
      const accessError = toResourceAccessError(error, this.targetPath);
      this.logger.error(`[${accessError.code}] ${accessError.message}`);
      this.postOrQueue({
        type: 'error',
        message: accessError.userMessage,
        path: this.targetPath,
      });
    }
  }

  private async handleWebviewMessage(message: unknown): Promise<void> {
    if (!isWebviewToExtensionMessage(message)) {
      this.logger.warn('Ignored invalid message received from Properties Webview.');
      return;
    }

    switch (message.type) {
      case 'ready':
        this.webviewReady = true;
        if (this.pendingMessage) {
          const msg = this.pendingMessage;
          this.pendingMessage = undefined;
          void this.panel.webview.postMessage(msg);
        } else if (this.lastMetadata) {
          void this.panel.webview.postMessage({
            type: 'loaded',
            metadata: this.lastMetadata,
          } satisfies ExtensionToWebviewMessage);
        }
        break;
      case 'refresh':
        await this.loadMetadata(true);
        break;
      case 'close':
        this.panel.dispose();
        break;
    }
  }

  private postOrQueue(message: ExtensionToWebviewMessage): void {
    if (this.isDisposed) {
      return;
    }
    if (this.webviewReady) {
      void this.panel.webview.postMessage(message);
    } else {
      this.pendingMessage = message;
    }
  }

  public dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this.isDisposed = true;

    const normalizedKey = process.platform === 'win32'
      ? this.targetPath.toLowerCase()
      : this.targetPath;
    if (PropertiesPanel.panels.get(normalizedKey) === this) {
      PropertiesPanel.panels.delete(normalizedKey);
    }

    while (this.disposables.length > 0) {
      const d = this.disposables.pop();
      d?.dispose();
    }
    this.panel.dispose();
  }
}
