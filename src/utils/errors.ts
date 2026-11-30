import * as vscode from 'vscode';
import { ExtensionLogger } from './logger';

export type ResourceErrorCode =
  | 'INVALID_URI'
  | 'UNSUPPORTED_RESOURCE'
  | 'NOT_FOUND'
  | 'PERMISSION_DENIED'
  | 'SYMLINK_LOOP'
  | 'UNEXPECTED';

/**
 * Structured error for safe user-facing reporting without exposing stack traces.
 */
export class ResourceAccessError extends Error {
  public readonly code: ResourceErrorCode;
  public readonly userMessage: string;

  constructor(code: ResourceErrorCode, userMessage: string, technicalMessage?: string) {
    super(technicalMessage ?? userMessage);
    this.name = 'ResourceAccessError';
    this.code = code;
    this.userMessage = userMessage;
  }
}

/**
 * Extracts a Node.js errno code from an unknown error if present.
 */
export function getErrnoCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

/**
 * Converts an unknown filesystem error into a safe ResourceAccessError.
 */
export function toResourceAccessError(error: unknown, resourcePath?: string): ResourceAccessError {
  if (error instanceof ResourceAccessError) {
    return error;
  }

  const errno = getErrnoCode(error);
  const target = resourcePath ? `"${resourcePath}"` : 'the selected resource';

  if (errno === 'ENOENT' || errno === 'ENOTDIR') {
    return new ResourceAccessError(
      'NOT_FOUND',
      `The resource ${target} could not be found. It may have been moved or deleted.`,
      error instanceof Error ? error.message : String(error)
    );
  }

  if (errno === 'EACCES' || errno === 'EPERM') {
    return new ResourceAccessError(
      'PERMISSION_DENIED',
      `Permission denied while accessing ${target}.`,
      error instanceof Error ? error.message : String(error)
    );
  }

  if (errno === 'ELOOP') {
    return new ResourceAccessError(
      'SYMLINK_LOOP',
      `Too many symbolic link levels encountered while accessing ${target}.`,
      error instanceof Error ? error.message : String(error)
    );
  }

  return new ResourceAccessError(
    'UNEXPECTED',
    `Unable to read properties for ${target}.`,
    error instanceof Error ? error.message : String(error)
  );
}

/**
 * Logs technical details to the output channel and shows a safe notification to the user.
 */
export function handleResourceError(error: unknown, logger: ExtensionLogger, resourcePath?: string): void {
  const accessError = toResourceAccessError(error, resourcePath);
  logger.error(`[${accessError.code}] ${accessError.message}`);

  if (accessError.code === 'UNSUPPORTED_RESOURCE' || accessError.code === 'INVALID_URI') {
    void vscode.window.showWarningMessage(accessError.userMessage);
    return;
  }

  void vscode.window.showErrorMessage(accessError.userMessage);
}
