import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('wait-for-cubrid timeout', () => {
	const dir = mkdtempSync(join(tmpdir(), 'wait-for-cubrid-'));
	const script = join(dir, 'wait-for-cubrid.mjs');

	beforeAll(() => {
		// Run the real CLI with a local client stub, without a broker or retry delays.
		copyFileSync('scripts/wait-for-cubrid.mjs', script);
		const stub = join(dir, 'node_modules', 'cubrid-client');
		mkdirSync(stub, { recursive: true });
		writeFileSync(join(stub, 'package.json'), JSON.stringify({ type: 'module', main: 'index.js' }));
		writeFileSync(
			join(stub, 'index.js'),
			`
			export function createClient() {
				console.log('client created');
				return { async query() { return [{ v: 'stub' }]; }, async close() {} };
			}
		`,
		);
	});

	afterAll(() => rmSync(dir, { recursive: true, force: true }));

	function run(...args: string[]) {
		return spawnSync(process.execPath, [script, ...args], {
			encoding: 'utf8',
			timeout: 5000,
			env: { ...process.env, GITHUB_STEP_SUMMARY: '' },
		});
	}

	it.each(['bad', 'NaN', 'Infinity', '0', '-1', '1e308'])('rejects %s before creating a client', (value) => {
		const result = run(value);
		expect(result.status).toBe(1);
		expect(result.stderr).toMatch(/timeout/i);
		expect(result.stdout).not.toContain('client created');
	});

	it('accepts the default and positive fractional timeouts', () => {
		for (const result of [run(), run('0.5')]) {
			expect(result.status).toBe(0);
			expect(result.stdout).toContain('CUBRID ready after 1 attempt(s): stub');
		}
	});
});
