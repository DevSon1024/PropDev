import { ResourceKind } from './resourceTypes';
import { ResourceErrorCode } from '../utils/errors';

/**
 * Structured error returned or thrown by the metadata engine.
 */
export interface MetadataError {
  readonly code: ResourceErrorCode | 'SYMLINK_LOOP';
  readonly message: string;
  readonly path?: string;
  readonly errno?: string;
}

/**
 * Inferred MIME type information. Always extension-based, never content-verified.
 */
export interface MimeTypeInfo {
  readonly mimeType: string;
  readonly source: 'extension-inferred';
  readonly isContentVerified: false;
  readonly extension: string;
}

/**
 * Filesystem timestamps stored as numeric epoch milliseconds.
 * Undefined when unavailable or unsupported by the underlying filesystem.
 */
export interface ResourceTimestamps {
  readonly birthtimeMs?: number;
  readonly mtimeMs?: number;
  readonly atimeMs?: number;
  readonly ctimeMs?: number;
}

/**
 * Posix mode breakdown for Unix-like platforms.
 */
export interface PosixModeInfo {
  readonly octal: string;
  readonly symbolic: string;
}

/**
 * Filesystem permission details.
 * On Windows, detailed ACLs are unsupported and Unix mode bits are not presented as ACLs.
 */
export interface FilesystemPermissions {
  readonly readable: boolean;
  readonly writable: boolean;
  readonly executable?: boolean;
  readonly isReadOnly: boolean;
  readonly detailedSupported: boolean;
  readonly posixMode?: PosixModeInfo;
  readonly note?: string;
}

/**
 * Owner information retrieved only when supported by the platform.
 */
export interface OwnerInfo {
  readonly supported: boolean;
  readonly uid?: number;
  readonly gid?: number;
  readonly reason?: string;
}

/**
 * Common metadata shared by files, folders, and symbolic links.
 */
export interface BaseResourceMetadata {
  readonly name: string;
  readonly baseName: string;
  readonly extension: string;
  readonly fullPath: string;
  readonly parentDirectory: string;
  readonly kind: ResourceKind;
  readonly isHidden: boolean;
  readonly isSymbolicLink: boolean;
  readonly symlinkTarget?: string;
  readonly symlinkTargetExists?: boolean;
  readonly timestamps: ResourceTimestamps;
  readonly permissions: FilesystemPermissions;
  readonly owner: OwnerInfo;
}

/**
 * Metadata for a regular file (or symbolic link pointing to a file).
 */
export interface FileProperties extends BaseResourceMetadata {
  readonly kind: 'file';
  readonly sizeBytes: number;
  readonly formattedSize: string;
  readonly mime: MimeTypeInfo;
}

/**
 * Metadata for a directory.
 * Recursive sizeBytes and item counts are optional until computed by folder analysis.
 */
export interface FolderProperties extends BaseResourceMetadata {
  readonly kind: 'directory';
  readonly sizeBytes?: number;
  readonly formattedSize?: string;
  readonly fileCount?: number;
  readonly folderCount?: number;
}

/**
 * Metadata for a symbolic link or special filesystem entry.
 */
export interface SpecialResourceProperties extends BaseResourceMetadata {
  readonly kind: 'symlink' | 'other';
  readonly sizeBytes?: number;
  readonly formattedSize?: string;
  readonly mime?: MimeTypeInfo;
}

/**
 * Union of all resource metadata models produced by the metadata engine.
 */
export type ResourceMetadata = FileProperties | FolderProperties | SpecialResourceProperties;
