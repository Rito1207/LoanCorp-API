const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const lockfile = require('proper-lockfile');

const directory = process.env.PORTABLE_DATA_DIR;
fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
const unlock = lockfile.lockSync(directory);
const database = new PGlite(directory);

async function initialize() {
  await database.waitReady;
  await database.transaction(async tx => {
    const result = await tx.query("SELECT to_regclass('public.customers') AS existing");
    if (result.rows[0].existing) return;

    // Use only the creation section of the reset script, on an empty database.
    const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    const start = schema.indexOf('CREATE TABLE customers (');
    if (start < 0) throw new Error('Missing portable schema');
    await tx.exec(schema.slice(start));
    await tx.exec(fs.readFileSync(path.join(__dirname, 'partners-only.sql'), 'utf8'));
    const examples = require('./examples');
    for (const [table, rows] of Object.entries(examples)) {
      const columns = Object.keys(rows[0]);
      const placeholders = columns.map((_, i) => '$' + (i + 1));
      const sql = 'INSERT INTO ' + table + ' (' + columns.join(',') + ') VALUES (' + placeholders.join(',') + ')';
      for (const row of rows) await tx.query(sql, columns.map(key => row[key]));
    }
  });
}

const ready = initialize();
module.exports = {
  ready,
  async query(sql, params = []) {
    await ready;
    return database.query(sql, params);
  },
  async end() {
    await database.close();
    unlock();
  }
};
