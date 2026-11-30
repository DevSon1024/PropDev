import * as fs from 'fs';
import * as path from 'path';
import {
  FolderAnalysisOptions,
  FolderAnalysisResult,
  FolderAnalysisStatus,
} from '../models/folderAnalysisTypes';
import { toResourceAccessError } from '../utils/errors';
import { formatBytes } from '../utils/formatters';

const DEFAULT_PROGRESS_INTERVAL_MS = 120;
const DEFAULT_CONCURRENCY = 4;

interface AnalysisCounters {
  totalSizeBytes: number;
  fileCount: number;
  folderCount: number;
  symlinkCount: number;
  skippedCount: number;
}

function buildSnapshot(
  status: FolderAnalysisStatus,
  counters: AnalysisCounters,
  errorMessage?: string
): FolderAnalysisResult {
  return {
    status,
    totalSizeBytes: counters.totalSizeBytes,
    formattedTotalSize: formatBytes(counters.totalSizeBytes),
    fileCount: counters.fileCount,
    folderCount: counters.folderCount,
    symlinkCount: counters.symlinkCount,
    skippedCount: counters.skippedCount,
    errorMessage,
  };
}

/**
 * Recursively analyzes a directory asynchronously using bounded concurrency and fs.opendir.
 * Does not follow symbolic links and supports AbortSignal cancellation.
 */
export async function analyzeFolder(
  rootInputPath: string,
  options: FolderAnalysisOptions = {}
): Promise<FolderAnalysisResult> {
  const rootPath = path.resolve(rootInputPath);
  const {
    signal,
    onProgress,
    progressIntervalMs = DEFAULT_PROGRESS_INTERVAL_MS,
    concurrency = DEFAULT_CONCURRENCY,
  } = options;

  const counters: AnalysisCounters = {
    totalSizeBytes: 0,
    fileCount: 0,
    folderCount: 0,
    symlinkCount: 0,
    skippedCount: 0,
  };

  if (signal?.aborted) {
    return buildSnapshot('cancelled', counters);
  }

  let rootError: string | undefined;
  const dirQueue: string[] = [rootPath];
  let activeWorkers = 0;
  let lastProgressTime = 0;
  const waiters: Array<() => void> = [];

  const notifyAll = (): void => {
    while (waiters.length > 0) {
      const resolve = waiters.pop();
      resolve?.();
    }
  };

  const waitForWork = (): Promise<void> => {
    if (signal?.aborted || dirQueue.length > 0 || activeWorkers === 0) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      waiters.push(resolve);
    });
  };

  const maybeReportProgress = (force = false): void => {
    if (!onProgress) {
      return;
    }
    const now = Date.now();
    if (force || now - lastProgressTime >= progressIntervalMs) {
      lastProgressTime = now;
      onProgress(buildSnapshot('calculating', counters));
    }
  };

  const processDirectory = async (currentDir: string, isRoot: boolean): Promise<void> => {
    let dir: fs.Dir;
    try {
      dir = await fs.promises.opendir(currentDir);
    } catch (error: unknown) {
      if (isRoot) {
        rootError = toResourceAccessError(error, currentDir).userMessage;
      } else {
        counters.skippedCount += 1;
      }
      return;
    }

    try {
      for await (const entry of dir) {
        if (signal?.aborted) {
          break;
        }

        const entryPath = path.join(currentDir, entry.name);

        if (entry.isSymbolicLink()) {
          counters.symlinkCount += 1;
          maybeReportProgress();
          continue;
        }

        if (entry.isDirectory()) {
          counters.folderCount += 1;
          dirQueue.push(entryPath);
          notifyAll();
          maybeReportProgress();
          continue;
        }

        if (entry.isFile()) {
          try {
            const stats = await fs.promises.lstat(entryPath);
            if (stats.isSymbolicLink()) {
              counters.symlinkCount += 1;
            } else if (stats.isFile()) {
              counters.fileCount += 1;
              counters.totalSizeBytes += stats.size;
            }
          } catch {
            counters.skippedCount += 1;
          }
          maybeReportProgress();
          continue;
        }

        // Fallback for entries with unknown dirent type on certain filesystems
        try {
          const stats = await fs.promises.lstat(entryPath);
          if (stats.isSymbolicLink()) {
            counters.symlinkCount += 1;
          } else if (stats.isDirectory()) {
            counters.folderCount += 1;
            dirQueue.push(entryPath);
            notifyAll();
          } else if (stats.isFile()) {
            counters.fileCount += 1;
            counters.totalSizeBytes += stats.size;
          }
        } catch {
          counters.skippedCount += 1;
        }
        maybeReportProgress();
      }
    } catch {
      if (isRoot) {
        rootError = `Unable to complete reading directory "${currentDir}".`;
      } else {
        counters.skippedCount += 1;
      }
    } finally {
      await dir.close().catch(() => {
        // Ignore close errors if handle was already closed by iteration
      });
    }
  };

  signal?.addEventListener('abort', notifyAll, { once: true });
  maybeReportProgress(true);

  let rootProcessed = false;
  const workerCount = Math.max(1, Math.min(concurrency, 16));
  const workers = Array.from({ length: workerCount }, async () => {
    while (!signal?.aborted) {
      const nextDir = dirQueue.shift();
      if (nextDir === undefined) {
        if (activeWorkers === 0) {
          break;
        }
        await waitForWork();
        continue;
      }

      const isRoot = !rootProcessed;
      rootProcessed = true;
      activeWorkers += 1;
      try {
        await processDirectory(nextDir, isRoot);
      } finally {
        activeWorkers -= 1;
        notifyAll();
      }
    }
  });

  try {
    await Promise.all(workers);
  } finally {
    signal?.removeEventListener('abort', notifyAll);
  }

  if (rootError) {
    return buildSnapshot('error', counters, rootError);
  }
  if (signal?.aborted) {
    return buildSnapshot('cancelled', counters);
  }
  if (counters.skippedCount > 0) {
    return buildSnapshot('partial', counters);
  }
  return buildSnapshot('completed', counters);
}
