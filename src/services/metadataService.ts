import * as fs from 'fs';
import * as path from 'path';
import {
  BaseResourceMetadata,
  FilesystemPermissions,
  OwnerInfo,
  ResourceMetadata,
  ResourceTimestamps,
} from '../models/metadataTypes';
import { ResourceKind } from '../models/resourceTypes';
import { toResourceAccessError } from '../utils/errors';
import { formatBytes, formatPosixMode } from '../utils/formatters';
import { inferMimeTypeFromExtension } from '../utils/mimeTypes';

function classifyLstat(stats: fs.Stats): ResourceKind {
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

function toValidTimestamp(ms: number): number | undefined {
  return Number.isFinite(ms) && ms > 0 ? ms : undefined;
}

function extractTimestamps(stats: fs.Stats): ResourceTimestamps {
  return {
    birthtimeMs: toValidTimestamp(stats.birthtimeMs),
    mtimeMs: toValidTimestamp(stats.mtimeMs),
    atimeMs: toValidTimestamp(stats.atimeMs),
    ctimeMs: toValidTimestamp(stats.ctimeMs),
  };
}

function extractOwnerInfo(stats: fs.Stats): OwnerInfo {
  if (process.platform === 'win32') {
    return {
      supported: false,
      reason: 'Not available on this platform',
    };
  }

  return {
    supported: true,
    uid: stats.uid,
    gid: stats.gid,
  };
}

async function canAccess(targetPath: string, mode: number): Promise<boolean> {
  try {
    await fs.promises.access(targetPath, mode);
    return true;
  } catch {
    return false;
  }
}

async function readPermissions(
  targetPath: string,
  stats: fs.Stats,
  isSymbolicLink: boolean
): Promise<FilesystemPermissions> {
  const isWindows = process.platform === 'win32';

  // For symbolic links, fs.access follows the link; if broken, fall back to false without throwing.
  const [readable, writable, executable] = await Promise.all([
    canAccess(targetPath, fs.constants.R_OK),
    canAccess(targetPath, fs.constants.W_OK),
    isWindows ? Promise.resolve(undefined) : canAccess(targetPath, fs.constants.X_OK),
  ]);

  if (isWindows) {
    return {
      readable,
      writable,
      isReadOnly: !writable && !isSymbolicLink,
      detailedSupported: false,
      note: 'Detailed Windows ACL permissions are not available via Node.js filesystem APIs.',
    };
  }

  return {
    readable,
    writable,
    executable,
    isReadOnly: !writable && !isSymbolicLink,
    detailedSupported: true,
    posixMode: formatPosixMode(stats.mode),
  };
}

async function readSymlinkDetails(
  targetPath: string
): Promise<{ symlinkTarget?: string; symlinkTargetExists?: boolean }> {
  let symlinkTarget: string | undefined;
  try {
    symlinkTarget = await fs.promises.readlink(targetPath);
  } catch {
    symlinkTarget = undefined;
  }

  let symlinkTargetExists: boolean | undefined;
  try {
    await fs.promises.stat(targetPath);
    symlinkTargetExists = true;
  } catch {
    symlinkTargetExists = false;
  }

  return { symlinkTarget, symlinkTargetExists };
}

function isHiddenByName(name: string): boolean {
  return name.startsWith('.') && name !== '.' && name !== '..';
}

/**
 * Retrieves fresh filesystem metadata for a local file, directory, or symbolic link.
 * Never reads file contents and never returns fabricated metadata.
 */
export async function getResourceMetadata(inputPath: string): Promise<ResourceMetadata> {
  const fullPath = path.resolve(inputPath);

  let stats: fs.Stats;
  try {
    stats = await fs.promises.lstat(fullPath);
  } catch (error: unknown) {
    throw toResourceAccessError(error, fullPath);
  }

  const kind = classifyLstat(stats);
  const isSymbolicLink = kind === 'symlink';
  const name = path.basename(fullPath) || fullPath;
  const extension = kind === 'directory' ? '' : path.extname(name);
  const baseName = extension ? name.slice(0, name.length - extension.length) : name;
  const parentDirectory = path.dirname(fullPath);

  const [permissions, symlinkDetails] = await Promise.all([
    readPermissions(fullPath, stats, isSymbolicLink),
    isSymbolicLink ? readSymlinkDetails(fullPath) : Promise.resolve({}),
  ]);

  const base: BaseResourceMetadata = {
    name,
    baseName,
    extension,
    fullPath,
    parentDirectory,
    kind,
    isHidden: isHiddenByName(name),
    isSymbolicLink,
    ...symlinkDetails,
    timestamps: extractTimestamps(stats),
    permissions,
    owner: extractOwnerInfo(stats),
  };

  if (kind === 'file') {
    return {
      ...base,
      kind: 'file',
      sizeBytes: stats.size,
      formattedSize: formatBytes(stats.size),
      mime: inferMimeTypeFromExtension(extension),
    };
  }

  if (kind === 'directory') {
    return {
      ...base,
      kind: 'directory',
    };
  }

  return {
    ...base,
    kind,
    sizeBytes: stats.size,
    formattedSize: formatBytes(stats.size),
    mime: extension ? inferMimeTypeFromExtension(extension) : undefined,
  };
}
