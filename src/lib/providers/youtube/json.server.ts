export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function field(value: unknown, path: string): unknown {
	for (const key of path.split('.')) {
		if (Array.isArray(value)) value = value[Number(key)];
		else if (isRecord(value)) value = value[key];
		else return;
	}
	return value;
}
export function stringAt(node: unknown, path: string): string | undefined {
	const value = field(node, path);
	return typeof value === 'string' ? value : undefined;
}
export function list(node: unknown, path: string): unknown[] {
	const value = field(node, path);
	return Array.isArray(value) ? value : [];
}
export function textOf(node: unknown): string | undefined {
	const text = stringAt(node, 'simpleText');
	if (text !== undefined) return text;
	const runs = list(node, 'runs');
	return runs.length ? runs.map((run) => stringAt(run, 'text')).join('') : undefined;
}
