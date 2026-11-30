import * as path from 'path';
import * as vscode from 'vscode';
import { FolderAnalysisResult } from '../models/folderAnalysisTypes';
import { ResourceMetadata } from '../models/metadataTypes';
import {
  CopyableField,
  ExtensionToWebviewMessage,
  isWebviewToExtensionMessage,
} from '../models/webviewMessages';
import { analyzeFolder } from '../services/folderAnalysisService';
import { getResourceMetadata } from '../services/metadataService';
import { toResourceAccessError } from '../utils/errors';
import { ExtensionLogger } from '../utils/logger';
import { buildPropertiesHtml } from './propertiesHtml';

const COPY_FIELD_LABELS: Readonly<Record<CopyableField, string>> = {
  name: 'Filename',
  directory: 'Directory path',
  fullPath: 'Full path',
  extension: 'File extension',
  exactSize: 'Exact size',
};

/**
 * Controls a Properties WebviewPanel for a single filesystem resource.
 */
export class PropertiesPanel implements vscode.Disposable {
  public static readonly viewType = 'fileProperties.panel';
  private static readonly panels = new Map<string, PropertiesPanel>();

  private readonly panel: vscode.WebviewPanel;
  private readonly extensionUri: vscode.Uri;
  private readonly targetPath: string;
  private readonly targetUri: vscode.Uri;
  private readonly logger: ExtensionLogger;
  private readonly disposables: vscode.Disposable[] = [];

  private isDisposed = false;
  private webviewReady = false;
  private lastMetadata: ResourceMetadata | undefined;
  private lastFolderAnalysis: FolderAnalysisResult | undefined;
  private pendingMessage: ExtensionToWebviewMessage | undefined;
  private activeAnalysisController: AbortController | undefined;
  private activeAnalysisPromise: Promise<void> | undefined;
  private analysisGeneration = 0;

  private constructor(
    panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    targetPath: string,
    logger: ExtensionLogger
  ) {
    this.panel = panel;
    this.extensionUri = extensionUri;
    this.targetPath = targetPath;
    this.targetUri = vscode.Uri.file(targetPath);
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
    const resolvedPath = path.resolve(targetPath);
    const normalizedKey = process.platform === 'win32'
      ? resolvedPath.toLowerCase()
      : resolvedPath;

    const existing = PropertiesPanel.panels.get(normalizedKey);
    if (existing && !existing.isDisposed) {
      existing.panel.reveal(vscode.ViewColumn.Active);
      await existing.loadMetadata(true);
      return existing;
    }

    const name = path.basename(resolvedPath) || resolvedPath;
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

    const instance = new PropertiesPanel(panel, extensionUri, resolvedPath, logger);
    PropertiesPanel.panels.set(normalizedKey, instance);
    await instance.loadMetadata(false);
    return instance;
  }

  public getLastMetadata(): ResourceMetadata | undefined {
    return this.lastMetadata;
  }

  public getLastFolderAnalysis(): FolderAnalysisResult | undefined {
    return this.lastFolderAnalysis;
  }

  public async waitForFolderAnalysis(): Promise<void> {
    if (this.activeAnalysisPromise) {
      await this.activeAnalysisPromise;
    }
  }

  public getWebviewPanel(): vscode.WebviewPanel {
    return this.panel;
  }

  public async loadMetadata(isRefresh: boolean): Promise<void> {
    if (this.isDisposed) {
      return;
    }

    this.cancelActiveFolderAnalysis();
    this.lastFolderAnalysis = undefined;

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

      if (metadata.kind === 'directory') {
        this.startFolderAnalysis();
      }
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

  /**
   * Processes a validated Webview message against the panel's own bound resource.
   */
  public async handleWebviewMessage(message: unknown): Promise<void> {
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
        if (this.lastFolderAnalysis) {
          void this.panel.webview.postMessage({
            type: 'folderAnalysis',
            analysis: this.lastFolderAnalysis,
          } satisfies ExtensionToWebviewMessage);
        }
        break;
      case 'refresh':
        await this.loadMetadata(true);
        break;
      case 'close':
        this.panel.dispose();
        break;
      case 'openDirectory':
        await this.openContainingDirectory();
        break;
      case 'revealResource':
        await this.revealSelectedResource();
        break;
      case 'cancelFolderAnalysis':
        this.cancelActiveFolderAnalysis();
        break;
      case 'copy':
        await this.copyFieldValue(message.field);
        break;
    }
  }

  private startFolderAnalysis(): void {
    this.cancelActiveFolderAnalysis();
    const controller = new AbortController();
    this.activeAnalysisController = controller;
    const generation = ++this.analysisGeneration;

    const run = async (): Promise<void> => {
      const result = await analyzeFolder(this.targetPath, {
        signal: controller.signal,
        onProgress: (progress) => {
          if (this.isDisposed || generation !== this.analysisGeneration) {
            return;
          }
          this.lastFolderAnalysis = progress;
          if (this.webviewReady) {
            void this.panel.webview.postMessage({
              type: 'folderAnalysis',
              analysis: progress,
            } satisfies ExtensionToWebviewMessage);
          }
        },
      });

      if (this.isDisposed || generation !== this.analysisGeneration) {
        return;
      }

      this.lastFolderAnalysis = result;
      if (this.activeAnalysisController === controller) {
        this.activeAnalysisController = undefined;
      }
      if (this.webviewReady) {
        void this.panel.webview.postMessage({
          type: 'folderAnalysis',
          analysis: result,
        } satisfies ExtensionToWebviewMessage);
      }
    };

    this.activeAnalysisPromise = run().catch((error: unknown) => {
      this.logger.error(`Unexpected folder analysis failure for ${this.targetPath}`, error);
    });
  }

  private cancelActiveFolderAnalysis(): void {
    if (this.activeAnalysisController) {
      this.activeAnalysisController.abort();
      this.activeAnalysisController = undefined;
    }
  }

  private async openContainingDirectory(): Promise<void> {
    const dirPath = this.lastMetadata?.parentDirectory ?? path.dirname(this.targetPath);
    try {
      const opened = await vscode.env.openExternal(vscode.Uri.file(dirPath));
      if (!opened) {
        this.logger.warn(`Unable to open directory in system file manager: ${dirPath}`);
        void vscode.window.showWarningMessage(`Could not open directory "${dirPath}".`);
      }
    } catch (error: unknown) {
      this.logger.error(`Failed to open directory ${dirPath}`, error);
      void vscode.window.showErrorMessage(`Unable to open directory "${dirPath}".`);
    }
  }

  private async revealSelectedResource(): Promise<void> {
    try {
      await vscode.commands.executeCommand('revealFileInOS', this.targetUri);
    } catch (error: unknown) {
      this.logger.error(`Failed to reveal resource ${this.targetPath}`, error);
      void vscode.window.showErrorMessage(`Unable to reveal "${this.targetPath}" in the system file manager.`);
    }
  }

  private async copyFieldValue(field: CopyableField): Promise<void> {
    const value = this.extractCopyValue(field);
    if (value === undefined) {
      return;
    }

    try {
      await vscode.env.clipboard.writeText(value);
      const label = COPY_FIELD_LABELS[field];
      this.postOrQueue({
        type: 'copied',
        field,
        label,
      });
    } catch (error: unknown) {
      this.logger.error(`Failed to copy ${field} to clipboard`, error);
      void vscode.window.showErrorMessage('Unable to copy value to clipboard.');
    }
  }

  private extractCopyValue(field: CopyableField): string | undefined {
    const meta = this.lastMetadata;
    if (!meta) {
      return undefined;
    }

    switch (field) {
      case 'name':
        return meta.name;
      case 'directory':
        return meta.parentDirectory;
      case 'fullPath':
        return meta.fullPath;
      case 'extension':
        return meta.extension || undefined;
      case 'exactSize':
        return typeof meta.sizeBytes === 'number' ? String(meta.sizeBytes) : undefined;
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
    this.analysisGeneration += 1;
    this.cancelActiveFolderAnalysis();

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
