/**
 * Supported filesystem resource kinds identified via lstat.
 */
export type ResourceKind = 'file' | 'directory' | 'symlink' | 'other';

/**
 * Resolved local filesystem resource metadata for Phase 2 validation.
 */
export interface ResolvedResource {
  readonly name: string;
  readonly fsPath: string;
  readonly kind: ResourceKind;
}

/**
 * Human-readable label for a ResourceKind.
 */
export function formatResourceKind(kind: ResourceKind): string {
  switch (kind) {
    case 'file':
      return 'File';
    case 'directory':
      return 'Folder';
    case 'symlink':
      return 'Symbolic Link';
    case 'other':
      return 'Special Resource';
  }
}
