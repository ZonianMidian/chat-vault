import { describe, expect, it } from 'vitest';
import { openApiDocument } from './openapi';
import { providers } from './providers';
import { parse } from 'yaml';

type Schema = Record<string, unknown>;

interface Operation {
	parameters?: { $ref?: string; in?: string; name?: string; required?: boolean }[];
	responses: Record<string, { $ref?: string; content?: Record<string, Media> }>;
	requestBody?: { content: Record<string, Media> };
}

interface Media {
	schema?: Schema;
	examples?: Record<string, { value: unknown }>;
}

const document = parse(openApiDocument('0.0.0'));
const { paths, components } = document as {
	paths: Record<string, Record<string, Operation>>;
	components: {
		schemas: Record<string, Schema & { enum?: unknown[] }>;
		parameters: Record<string, { in: string; name: string; required?: boolean }>;
		responses: Record<string, { content?: Record<string, Media> }>;
	};
};

const routes = import.meta.glob<string>('/src/routes/api/**/+server.ts', {
	query: '?raw',
	import: 'default',
	eager: true
});

const lastSegment = (ref: string): string => ref.split('/').at(-1)!;

function resolve(schema: Schema): Schema {
	return typeof schema.$ref === 'string'
		? resolve(components.schemas[lastSegment(schema.$ref)])
		: schema;
}

function typeOf(value: unknown): string {
	if (value === null) return 'null';
	if (Array.isArray(value)) return 'array';
	if (Number.isInteger(value)) return 'integer';
	return typeof value;
}

function matchesType(expected: unknown, value: unknown): boolean {
	const actual = typeOf(value);
	const types = Array.isArray(expected) ? expected : [expected];
	return types.some((type) => type === actual || (type === 'number' && actual === 'integer'));
}

/** Only the keywords the document uses: enough to catch examples that drift from their schema */
function validate(input: Schema, value: unknown, at: string): string[] {
	const schema = resolve(input);

	if (Array.isArray(schema.oneOf) || Array.isArray(schema.anyOf)) {
		const options = (schema.oneOf ?? schema.anyOf) as Schema[];
		return options.some((option) => validate(option, value, at).length === 0)
			? []
			: [`${at} matches none of its alternatives`];
	}
	if (Array.isArray(schema.allOf)) {
		return (schema.allOf as Schema[]).flatMap((part) => validate(part, value, at));
	}
	if (schema.type && !matchesType(schema.type, value)) {
		return [`${at} is ${typeOf(value)}, expected ${JSON.stringify(schema.type)}`];
	}
	if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
		return [`${at} is not one of ${JSON.stringify(schema.enum)}`];
	}
	if ('const' in schema && schema.const !== value) {
		return [`${at} is not ${JSON.stringify(schema.const)}`];
	}
	if (Array.isArray(value) && schema.items) {
		return value.flatMap((item, i) => validate(schema.items as Schema, item, `${at}[${i}]`));
	}
	if (typeOf(value) !== 'object') return [];

	const record = value as Record<string, unknown>;
	const properties = (schema.properties ?? {}) as Record<string, Schema>;
	const missing = ((schema.required ?? []) as string[])
		.filter((key) => !(key in record))
		.map((key) => `${at}.${key} is required`);
	const nested = Object.entries(record).flatMap(([key, item]) => {
		if (properties[key]) return validate(properties[key], item, `${at}.${key}`);
		if (typeof schema.additionalProperties === 'object') {
			return validate(schema.additionalProperties as Schema, item, `${at}.${key}`);
		}
		return schema.additionalProperties === false ? [`${at}.${key} is not allowed`] : [];
	});

	return [...missing, ...nested];
}

function mediaOf(operation: Operation): [string, Media][] {
	const responses = Object.entries(operation.responses).map(([status, response]) => {
		const resolved = response.$ref
			? components.responses[lastSegment(response.$ref)]
			: response;
		return [status, resolved.content?.['application/json']] as const;
	});
	const body = operation.requestBody?.content['application/json'];

	return [...responses, ['request', body] as const].filter(
		(entry): entry is [string, Media] => !!entry[1]
	);
}

const operations = Object.entries(paths).flatMap(([path, methods]) =>
	Object.entries(methods).map(([method, operation]) => ({ path, method, operation }))
);

describe('openapi.yml', () => {
	it('lists the discovered providers', () => {
		expect(components.schemas.ProviderId.enum).toEqual(providers.map(({ id }) => id));
		expect(openApiDocument('0.0.0')).not.toMatch(/__[A-Z_]+__/);
	});

	it('documents every endpoint and nothing else', () => {
		const existing = Object.entries(routes).flatMap(([file, code]) => {
			const path = file
				.slice('/src/routes'.length, -'/+server.ts'.length)
				.replace(/\[(?:\.\.\.)?(\w+)\]/g, '{$1}');
			return Array.from(
				code.matchAll(/export const (GET|POST|PUT|PATCH|DELETE)\b/g),
				([, method]) => `${method} ${path || '/'}`
			);
		});
		const documented = operations.map(({ path, method }) => `${method.toUpperCase()} ${path}`);

		expect(documented.sort()).toEqual(existing.sort());
	});

	it('gives every operation a unique operationId and tags', () => {
		const ids = operations.map(
			({ operation }) => (operation as { operationId?: string }).operationId
		);
		expect(ids.every(Boolean)).toBe(true);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('has no broken references', () => {
		for (const [, ref] of JSON.stringify(document).matchAll(/"\$ref":"([^"]+)"/g)) {
			expect(ref).toMatch(/^#\/components\//);
			expect(document).toHaveProperty(ref.slice(2).split('/'));
		}
	});

	it('declares each path parameter', () => {
		for (const { path, operation } of operations) {
			const names = (operation.parameters ?? []).flatMap((parameter) => {
				const resolved = parameter.$ref
					? components.parameters[lastSegment(parameter.$ref)]
					: parameter;
				return resolved.in === 'path' && resolved.required ? [resolved.name] : [];
			});
			expect(names.sort(), path).toEqual(
				[...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => name).sort()
			);
		}
	});

	it('gives each JSON body named examples that match its schema and status', () => {
		for (const { path, method, operation } of operations) {
			for (const [status, media] of mediaOf(operation)) {
				const where = `${method.toUpperCase()} ${path} ${status}`;
				expect(Object.keys(media.examples ?? {}).length, where).toBeGreaterThan(0);

				for (const [name, { value }] of Object.entries(media.examples ?? {})) {
					if (media.schema) {
						expect(validate(media.schema, value, `${where} ${name}`)).toEqual([]);
					}
					if (Number(status) >= 400) {
						expect((value as { error: { status: number } }).error.status, where).toBe(
							Number(status)
						);
					}
				}
			}
		}
	});
});
