// eslint-disable no-console Logger utility intentionally uses console API
type LogLevel = 'debug' | 'info' | 'warn' | 'error'

interface LoggerOptions {
  level?: LogLevel
}

class Logger {
  private level: LogLevel

  constructor(options: LoggerOptions = {}) {
    this.level = options.level ?? 'info'
  }

  debug(...messages: unknown[]): void {
    if (this.level === 'debug') {
      // eslint-disable-line no-console
      console.log('[DEBUG]', ...messages)
    }
  }

  log(...messages: unknown[]): void {
    // eslint-disable-line no-console
    console.info(...messages)
  }

  info(...messages: unknown[]): void {
    // eslint-disable-line no-console
    console.info('[INFO]', ...messages)
  }

  warn(...messages: unknown[]): void {
    // eslint-disable-line no-console
    console.warn('[WARN]', ...messages)
  }

  error(...messages: unknown[]): void {
    // eslint-disable-line no-console
    console.error('[ERROR]', ...messages)
  }
}

// Singleton instance for app-wide use
export const logger = new Logger({ level: 'info' })

export type { LogLevel }
export { Logger }
