import * as vscode from 'vscode';

/**
 * Lightweight wrapper around VS Code's LogOutputChannel for extension logging.
 */
export class ExtensionLogger implements vscode.Disposable {
  private readonly channel: vscode.LogOutputChannel;

  constructor(name: string) {
    this.channel = vscode.window.createOutputChannel(name, { log: true });
  }

  public info(message: string): void {
    this.channel.info(message);
  }

  public warn(message: string): void {
    this.channel.warn(message);
  }

  public error(message: string, error?: unknown): void {
    if (error instanceof Error) {
      this.channel.error(`${message}: ${error.message}`);
    } else if (error !== undefined) {
      this.channel.error(`${message}: ${String(error)}`);
    } else {
      this.channel.error(message);
    }
  }

  public dispose(): void {
    this.channel.dispose();
  }
}
