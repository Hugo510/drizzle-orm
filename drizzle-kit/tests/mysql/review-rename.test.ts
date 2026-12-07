import { sql } from 'drizzle-orm';
import { check, int, mysqlTable, varchar } from 'drizzle-orm/mysql-core';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { diff, prepareTestDatabase, push, type TestDatabase } from './mocks';

let database: TestDatabase;
beforeAll(async () => {
	database = await prepareTestDatabase();
});
beforeEach(async () => {
	await database.clear();
});
afterAll(async () => {
	await database.close();
});

function schema(name: string, literal: string) {
	return {
		invoices: mysqlTable(
			name,
			{ id: int().primaryKey(), name: varchar({ length: 100 }) },
			(table) => [check('name_check', sql`${table.name} <> ${sql.raw(`'${literal}'`)}`)],
		),
	};
}

test('control: renaming a table with an ordinary CHECK needs no recreation', async () => {
	const result = await diff(schema('invoices', 'ordinary'), schema('invoices2', 'ordinary'), ['invoices->invoices2']);
	expect(result.sqlStatements).toStrictEqual(['RENAME TABLE `invoices` TO `invoices2`;']);
});

test('a table qualifier inside a string literal must not cause an unnecessary CHECK migration', async () => {
	const result = await diff(schema('invoices', 'literal `invoices`.'), schema('invoices2', 'literal `invoices`.'), [
		'invoices->invoices2',
	]);
	console.log('rename-only SQL:', result.sqlStatements);
	expect(result.sqlStatements).toStrictEqual(['RENAME TABLE `invoices` TO `invoices2`;']);
});

test('renaming a table must not hide a real change to a CHECK string literal', async () => {
	const from = schema('invoices', 'literal `invoices`.');
	const to = schema('invoices2', 'literal `invoices2`.');
	const result = await diff(from, to, ['invoices->invoices2']);
	console.log('rename plus literal change SQL:', result.sqlStatements);
	await push({ db: database.db, to: from });
	for (const statement of result.sqlStatements) await database.client.query(statement);
	const oldAllowed = await database.client.query('INSERT INTO invoices2 (id, name) VALUES (?, ?)', [
		1,
		'literal `invoices`.',
	]).then(() => true, () => false);
	const newAllowed = await database.client.query('INSERT INTO invoices2 (id, name) VALUES (?, ?)', [
		2,
		'literal `invoices2`.',
	]).then(() => true, () => false);
	expect({ oldAllowed, newAllowed }).toStrictEqual({ oldAllowed: true, newAllowed: false });
	expect(result.sqlStatements).toHaveLength(3);
});
