import { readFileSync, existsSync } from 'node:fs';

const configPath = process.env.CHAT_VAULT_CONFIG ?? 'config.json';
const { server = {} } = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : {};

process.env.HOST ??= server.host || '0.0.0.0';
process.env.PORT ??= String(server.port || 4935);
if (server.origin) process.env.ORIGIN ??= server.origin;
if (server.addressHeader) process.env.ADDRESS_HEADER ??= server.addressHeader;

if (!existsSync('build/index.js')) {
	console.error('The website is not built yet. Run "pnpm build" first.');
	process.exit(1);
}

await import('./build/index.js');
