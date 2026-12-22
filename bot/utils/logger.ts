type LogLevel = 'INFO' | 'SUCCESS' | 'WARN' | 'ERROR' | 'DEBUG';

function formatTimestamp(): string {
    return new Date().toLocaleString('en-US', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
    });
}

function log(level: LogLevel, message: string, ...args: unknown[]): void {
    const prefix = `[${formatTimestamp()}] [${level.padEnd(7)}]`;
    switch (level) {
        case 'ERROR':
            console.error(prefix, message, ...args);
            break;
        case 'WARN':
            console.warn(prefix, message, ...args);
            break;
        default:
            console.log(prefix, message, ...args);
            break;
    }
}

export const logger = {
    info: (message: string, ...args: unknown[]) => log('INFO', message, ...args),
    success: (message: string, ...args: unknown[]) => log('SUCCESS', message, ...args),
    warn: (message: string, ...args: unknown[]) => log('WARN', message, ...args),
    error: (message: string, ...args: unknown[]) => log('ERROR', message, ...args),
    debug: (message: string, ...args: unknown[]) => log('DEBUG', message, ...args),
};
