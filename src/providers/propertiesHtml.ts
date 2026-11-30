import * as crypto from 'crypto';
import * as vscode from 'vscode';

/**
 * Escapes HTML special characters to prevent markup injection.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createNonce(): string {
  return crypto.randomBytes(16).toString('base64');
}

/**
 * Generates the Content-Security-Policy-protected HTML shell for the Properties Webview.
 */
export function buildPropertiesHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  title: string
): string {
  const nonce = createNonce();
  const styleUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, 'media', 'styles', 'properties.css')
  );
  const scriptUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, 'media', 'scripts', 'properties.js')
  );

  const csp = [
    "default-src 'none'",
    `style-src ${webview.cspSource}`,
    `script-src 'nonce-${nonce}'`,
    `img-src ${webview.cspSource}`,
  ].join('; ');

  const safeTitle = escapeHtml(title);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <title>${safeTitle}</title>
  <link rel="stylesheet" href="${styleUri.toString()}" />
</head>
<body>
  <div id="app" class="app" data-state="loading">
    <header class="panel-header">
      <div class="header-identity">
        <div id="resource-icon" class="resource-icon" aria-hidden="true"></div>
        <div class="header-text">
          <h1 id="resource-name" class="resource-name">Loading...</h1>
          <p id="resource-type" class="resource-type">Inspecting filesystem resource</p>
        </div>
      </div>
      <div class="header-actions">
        <button id="refresh-btn" type="button" class="btn btn-secondary" title="Refresh properties">Refresh</button>
        <button id="close-btn" type="button" class="btn btn-primary" title="Close properties">Close</button>
      </div>
    </header>

    <main id="panel-body" class="panel-body" aria-live="polite"></main>
  </div>
  <script nonce="${nonce}" src="${scriptUri.toString()}"></script>
</body>
</html>`;
}
