import { PosixModeInfo } from '../models/metadataTypes';

const SIZE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'] as const;

/**
 * Formats a non-negative byte count into a human-readable string.
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${Math.trunc(bytes)} B`;
  }

  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < SIZE_UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const formatted = value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2);
  return `${formatted} ${SIZE_UNITS[unitIndex]}`;
}

/**
 * Formats a POSIX file mode into octal (e.g. "0644") and symbolic (e.g. "rw-r--r--") strings.
 */
export function formatPosixMode(mode: number): PosixModeInfo {
  const perms = mode & 0o777;
  const octal = `0${perms.toString(8).padStart(3, '0')}`;

  const triplets = [
    (perms >> 6) & 0o7,
    (perms >> 3) & 0o7,
    perms & 0o7,
  ];

  const symbolic = triplets
    .map((bits) => {
      const r = bits & 0o4 ? 'r' : '-';
      const w = bits & 0o2 ? 'w' : '-';
      const x = bits & 0o1 ? 'x' : '-';
      return `${r}${w}${x}`;
    })
    .join('');

  return { octal, symbolic };
}
