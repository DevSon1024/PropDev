import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { ResolvedResource, ResourceKind } from '../models/resourceTypes';
import { ResourceAccessError, toResourceAccessError } from '../utils/errors';

function classifyStats(stats: fs.Stats): ResourceKind {
  if (stats.isSymbolicLink()) {
    return 'symlink';
  }
  if (stats.isFile()) {
    return 'file';
  }
  if (stats.isDirectory()) {
    return 'directory';
  }
  return 'other';
}

/**
 * Validates a VS Code resource URI and resolves its local filesystem kind using lstat.
 * Does not follow symbolic links automatically.
 */
export async function resolveResource(uri: unknown): Promise<ResolvedResource> {
  if (!(uri instanceof vscode.Uri)) {
    throw new ResourceAccessError(
      'INVALID_URI',
      'No valid file or folder was selected.',
      `Expected vscode.Uri, received ${typeof uri}`
    );
  }

  if (uri.scheme !== 'file') {
    throw new ResourceAccessError(
      'UNSUPPORTED_RESOURCE',
      `Properties are only supported for local files and folders (unsupported scheme: "${uri.scheme}").`,
      `Unsupported URI scheme "${uri.scheme}" for ${uri.toString()}`
    );
  }

  const fsPath = uri.fsPath;
  if (!fsPath) {
    throw new ResourceAccessError(
      'INVALID_URI',
      'The selected resource does not have a valid local filesystem path.',
      `Empty fsPath for URI ${uri.toString()}`
    );
  }

  let stats: fs.Stats;
  try {
    stats = await fs.promises.lstat(fsPath);
  } catch (error: unknown) {
    throw toResourceAccessError(error, fsPath);
  }

  const kind = classifyStats(stats);
  const name = path.basename(fsPath) || fsPath;

  return {
    name,
    fsPath,
    kind,
  };
}
