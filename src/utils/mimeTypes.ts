import { MimeTypeInfo } from '../models/metadataTypes';

const EXTENSION_MIME_MAP: Readonly<Record<string, string>> = {
  // Web & text
  '.html': 'text/html',
  '.htm': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.cjs': 'text/javascript',
  '.jsx': 'text/jsx',
  '.ts': 'text/typescript',
  '.mts': 'text/typescript',
  '.cts': 'text/typescript',
  '.tsx': 'text/tsx',
  '.json': 'application/json',
  '.jsonc': 'application/json',
  '.xml': 'application/xml',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.csv': 'text/csv',
  '.tsv': 'text/tab-separated-values',
  '.yaml': 'application/yaml',
  '.yml': 'application/yaml',
  '.toml': 'application/toml',
  '.ini': 'text/plain',
  '.log': 'text/plain',
  '.env': 'text/plain',

  // Code & scripts
  '.py': 'text/x-python',
  '.java': 'text/x-java-source',
  '.c': 'text/x-c',
  '.h': 'text/x-c',
  '.cpp': 'text/x-c++',
  '.hpp': 'text/x-c++',
  '.cs': 'text/x-csharp',
  '.go': 'text/x-go',
  '.rs': 'text/x-rust',
  '.rb': 'text/x-ruby',
  '.php': 'application/x-httpd-php',
  '.sh': 'application/x-sh',
  '.bash': 'application/x-sh',
  '.ps1': 'application/x-powershell',
  '.bat': 'application/x-msdos-program',
  '.cmd': 'application/x-msdos-program',
  '.sql': 'application/sql',
  '.wasm': 'application/wasm',

  // Images
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.bmp': 'image/bmp',
  '.tiff': 'image/tiff',
  '.tif': 'image/tiff',
  '.avif': 'image/avif',

  // Documents & archives
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.tar': 'application/x-tar',
  '.gz': 'application/gzip',
  '.7z': 'application/x-7z-compressed',
  '.rar': 'application/vnd.rar',
  '.vsix': 'application/vsix',

  // Audio, video, fonts
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

const DEFAULT_MIME_TYPE = 'application/octet-stream';

/**
 * Infers a MIME type strictly from the file extension.
 * Does not inspect file contents.
 */
export function inferMimeTypeFromExtension(extension: string): MimeTypeInfo {
  const normalized = extension.trim().toLowerCase();
  const mimeType = normalized ? (EXTENSION_MIME_MAP[normalized] ?? DEFAULT_MIME_TYPE) : DEFAULT_MIME_TYPE;

  return {
    mimeType,
    source: 'extension-inferred',
    isContentVerified: false,
    extension: normalized,
  };
}
