import Database from 'better-sqlite3';
import { customType, integer, sqliteTable } from 'drizzle-orm/sqlite-core';
import { expect, test } from 'vitest';
import { diffAfterPull } from './mocks';

test.each([false, true])('untyped columns round-trip through pull with notNull=%s #6755', async (notNull) => {
	const sqlite = new Database(':memory:');
	try {
		const column = customType<{ data: unknown }>({ dataType: () => '' })();
		const schema = {
			t: sqliteTable('t', {
				id: integer().primaryKey(),
				c: notNull ? column.notNull() : column,
			}),
		};
		const result = await diffAfterPull(sqlite, schema, `untyped-column-${notNull}`);
		expect(result.pushSqlStatements).toStrictEqual([]);
		expect(result.generateSqlStatements).toStrictEqual([]);
		expect(result.ddlFromPulledTsSchema.columns.one({ table: 't', name: 'c' })?.type).toBe('');
		expect(result.ddlFromPulledTsSchema.columns.one({ table: 't', name: 'c' })?.notNull).toBe(notNull);
		sqlite.prepare('INSERT INTO t (id, c) VALUES (?, ?)').run(1, 'text');
		sqlite.prepare('INSERT INTO t (id, c) VALUES (?, ?)').run(2, 42);
		expect(sqlite.prepare('SELECT c FROM t ORDER BY id').all()).toStrictEqual([{ c: 'text' }, { c: 42 }]);
	} finally {
		sqlite.close();
	}
});
