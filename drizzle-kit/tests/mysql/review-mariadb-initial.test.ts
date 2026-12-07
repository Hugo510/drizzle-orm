import { expect, test } from 'vitest';
import { createDDL, interimToDDL } from '../../src/dialects/mysql/ddl';
import { ddlDiffDry } from '../../src/dialects/mysql/diff';
import { fromDatabaseForDrizzle } from '../../src/dialects/mysql/introspect';
import { prepareTestDatabase } from './mocks';

test('initial SQL from MariaDB pull must preserve CHECK backslash literals', async () => {
	const database = await prepareTestDatabase();
	try {
		await database.clear();
		await database.client.query(
			"CREATE TABLE source_table (id int primary key, name varchar(100), CONSTRAINT name_check CHECK (name <> 'a\\\\b'))",
		);
		const pulled = await fromDatabaseForDrizzle(database.db, 'drizzle', () => true, () => {}, {
			schema: 'drizzle',
			table: '__drizzle_migrations',
		});
		const { ddl, errors } = interimToDDL(pulled);
		expect(errors).toStrictEqual([]);
		const { sqlStatements } = await ddlDiffDry(createDDL(), ddl, 'push');
		const create = sqlStatements.find((statement) => statement.startsWith('CREATE TABLE'))!;
		console.log('initial SQL:', create);
		await database.client.query(
			create.replace('CREATE TABLE `source_table`', 'CREATE TABLE `copy_table`').replace(
				'`name_check`',
				'`copy_check`',
			),
		);
		const sourceAllows = await database.client.query('INSERT INTO source_table (id, name) VALUES (?, ?)', [1, 'a\\b'])
			.then(() => true, () => false);
		const copyAllows = await database.client.query('INSERT INTO copy_table (id, name) VALUES (?, ?)', [1, 'a\\b']).then(
			() => true,
			() => false,
		);
		expect(sourceAllows).toBe(false);
		expect(copyAllows).toBe(sourceAllows);
	} finally {
		await database.close();
	}
});
