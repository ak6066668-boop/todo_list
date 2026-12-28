const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(join(__dirname, 'todo.sqlite'));

try {
  db.exec('BEGIN IMMEDIATE');
  db.exec(`
    CREATE TABLE IF NOT EXISTS lists (
      list_id INTEGER PRIMARY KEY,
      name TEXT NOT NULL CHECK (length(trim(name)) > 0)
    );

    CREATE TABLE IF NOT EXISTS tasks (
      task_id INTEGER PRIMARY KEY,
      list_id INTEGER NOT NULL REFERENCES lists(list_id),
      name TEXT NOT NULL CHECK (length(trim(name)) > 0),
      done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1))
    );
  `);

  for (const [table, primaryKey] of [['lists', 'list_id'], ['tasks', 'task_id']]) {
    const columns = db.prepare('SELECT name FROM pragma_table_info(?)').all(table);
    const names = new Set(columns.map(({ name }) => name));

    if (names.has('id')) {
      db.exec(`ALTER TABLE ${table} RENAME COLUMN id TO ${primaryKey}`);
    }

    for (const column of ['date_create', 'date_modifire', 'date_delete', 'delited_at']) {
      if (!names.has(column)) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT`);
      }
    }
  }

  db.exec('COMMIT');

  const tables = db.prepare(`
    SELECT name FROM sqlite_schema
    WHERE type = 'table' AND name IN ('lists', 'tasks')
    ORDER BY name
  `).all();

  console.log('Таблицы:', tables.map((table) => table.name).join(', '));
} finally {
  db.close();
}
