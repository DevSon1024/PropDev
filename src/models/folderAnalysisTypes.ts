/**
 * Status of a recursive folder analysis operation.
 */
export type FolderAnalysisStatus =
  | 'calculating'
  | 'completed'
  | 'partial'
  | 'cancelled'
  | 'error';

/**
 * Snapshot of recursive folder analysis metrics.
 */
export interface FolderAnalysisResult {
  readonly status: FolderAnalysisStatus;
  readonly totalSizeBytes: number;
  readonly formattedTotalSize: string;
  readonly fileCount: number;
  readonly folderCount: number;
  readonly symlinkCount: number;
  readonly skippedCount: number;
  readonly errorMessage?: string;
}

/**
 * Options for configuring recursive folder analysis.
 */
export interface FolderAnalysisOptions {
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: FolderAnalysisResult) => void;
  readonly progressIntervalMs?: number;
  readonly concurrency?: number;
}
