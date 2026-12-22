// Creates the tables: npm run database. Safe to repeat; nothing that exists is changed.
import pg from 'pg';
import { SCHEMA } from '../server/schema.ts';

const c = new pg.Client({ connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL });
await c.connect();
await c.query(SCHEMA);
const { rows } = await c.query("select table_name from information_schema.tables where table_schema = 'public' order by 1");
console.log(rows.map((r) => r.table_name).join(', '));
await c.end();
