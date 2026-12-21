import { type LogOptions, createLogger } from 'vite';
import { readFileSync, existsSync } from 'node:fs';
import { sveltekit } from '@sveltejs/kit/vite';
import { execSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-node';
import tailwindcss from '@tailwindcss/vite';

const configPath = process.env.CHAT_VAULT_CONFIG ?? 'config.json';
const read = (path: string) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {});
const { port } = { ...read('example_config.json').server, ...read(configPath).server } as {
	port: number;
};

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

function currentCommit(): string | null {
	try {
		return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
			.toString()
			.trim();
	} catch {
		return null;
	}
}

const logger = createLogger();
const originalWarn = logger.warn.bind(logger);
(logger as { warn: (msg: string, options?: LogOptions) => void }).warn = (
	msg: string,
	options?: LogOptions
) => {
	if (
		typeof msg === 'string' &&
		msg.includes('Assets in the public directory are served at the root path')
	) {
		return;
	}
	originalWarn(msg, options);
};

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			adapter: adapter(),
			// For src/lib/translate.remote.ts
			experimental: { remoteFunctions: true }
		})
	],
	define: {
		__VERSION__: JSON.stringify(version),
		__COMMIT__: JSON.stringify(currentCommit())
	},
	customLogger: logger,
	preview: {
		port,
		strictPort: false,
		allowedHosts: ['chatvau.lt']
	},
	server: {
		port,
		strictPort: false
	},
	test: {
		include: ['src/**/*.test.ts'],
		environment: 'node'
	}
});
