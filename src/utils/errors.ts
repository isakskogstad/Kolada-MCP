/**
 * Errors that tools report back to the model.
 *
 * A KoladaError carries a machine-readable code and, when possible, a suggestion telling
 * the model what to try next. Tool handlers simply throw; the tool wrapper in
 * `tools/define.ts` converts the error into an MCP tool result with `isError: true`.
 */

export type ErrorCode =
  'NOT_FOUND' | 'INVALID_INPUT' | 'NO_DATA' | 'RATE_LIMITED' | 'API_ERROR' | 'NETWORK_ERROR';

export class KoladaError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly suggestion?: string
  ) {
    super(message);
    this.name = 'KoladaError';
  }
}

export function toErrorPayload(error: unknown): {
  error: ErrorCode;
  message: string;
  suggestion?: string;
} {
  if (error instanceof KoladaError) {
    return {
      error: error.code,
      message: error.message,
      ...(error.suggestion ? { suggestion: error.suggestion } : {}),
    };
  }
  return {
    error: 'API_ERROR',
    message: error instanceof Error ? error.message : String(error),
  };
}
