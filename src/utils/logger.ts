/**
 * Minimal structured logger.
 *
 * Everything is written to stderr as one JSON object per line. Never log to stdout:
 * in stdio mode stdout carries the MCP protocol and any stray output corrupts it.
 */

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 } as const;
export type LogLevel = keyof typeof LEVELS;

function currentLevel(): number {
  const raw = (process.env.LOG_LEVEL || 'info').toLowerCase();
  return raw in LEVELS ? LEVELS[raw as LogLevel] : LEVELS.info;
}

function write(level: Exclude<LogLevel, 'silent'>, message: string, context?: object): void {
  if (LEVELS[level] < currentLevel()) return;
  console.error(JSON.stringify({ time: new Date().toISOString(), level, message, ...context }));
}

export const logger = {
  debug: (message: string, context?: object) => write('debug', message, context),
  info: (message: string, context?: object) => write('info', message, context),
  warn: (message: string, context?: object) => write('warn', message, context),
  error: (message: string, context?: object) => write('error', message, context),
};
