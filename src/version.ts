import { createRequire } from 'node:module';

// Single source of truth: the version in package.json (always shipped with the package).
const pkg = createRequire(import.meta.url)('../package.json') as { name: string; version: string };

export const SERVER_NAME = pkg.name;
export const VERSION = pkg.version;
