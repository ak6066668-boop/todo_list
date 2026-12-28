const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(join(__dirname, 'todo.sqlite'));
db.exec('PRAGMA foreign_keys = ON');

function sendJson(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(data));
}

async function readJson(request) {
  let body = '';
  request.setEncoding('utf8');

  for await (const chunk of request) {
    body += chunk;
    if (body.length > 16_384) return null;
  }

  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

function taskToJson(task) {
  return { ...task, done: task.done === 1 };
}

function softDeleteList(listId) {
  const deletedAt = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    const { changes } = db.prepare(`
      UPDATE lists SET delited_at = 'true', date_delete = ?
      WHERE list_id = ? AND delited_at IS NOT 'true'
    `).run(deletedAt, listId);

    if (changes) {
      db.prepare(`
        UPDATE tasks SET delited_at = 'true', date_delete = ?
        WHERE list_id = ? AND delited_at IS NOT 'true'
      `).run(deletedAt, listId);
    }

    db.exec('COMMIT');
    return changes > 0;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://127.0.0.1');
  const method = request.method;

  try {
    if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
      const html = await readFile(join(__dirname, 'index.html'), 'utf8');
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return response.end(html.replace('<html lang="ru">', '<html lang="ru" data-api>'));
    }

    if (method === 'GET' && (pathname === '/app.js' || pathname === '/styles.css')) {
      const asset = await readFile(join(__dirname, pathname.slice(1)), 'utf8');
      const type = pathname === '/app.js' ? 'text/javascript' : 'text/css';
      response.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
      return response.end(asset);
    }

    if (method === 'GET' && pathname === '/api/lists') {
      const lists = db.prepare(`
        SELECT list_id AS id, name FROM lists
        WHERE delited_at IS NOT 'true' ORDER BY list_id
      `).all();
      return sendJson(response, 200, lists);
    }

    if (method === 'POST' && pathname === '/api/lists') {
      const body = await readJson(request);
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      if (!name) return sendJson(response, 400, { error: 'Укажи название списка' });

      const list = db.prepare('INSERT INTO lists (name) VALUES (?) RETURNING list_id AS id, name')
        .get(name);
      return sendJson(response, 201, list);
    }

    const listPath = pathname.match(/^\/api\/lists\/([1-9]\d*)$/);
    if (method === 'DELETE' && listPath) {
      const listId = Number(listPath[1]);
      if (!Number.isSafeInteger(listId)) {
        return sendJson(response, 400, { error: 'Некорректный ID списка' });
      }
      if (!softDeleteList(listId)) {
        return sendJson(response, 404, { error: 'Список не найден' });
      }
      return sendJson(response, 200, { id: listId });
    }

    if (method === 'PATCH' && listPath) {
      const listId = Number(listPath[1]);
      const body = await readJson(request);
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      if (!Number.isSafeInteger(listId) || !name) {
        return sendJson(response, 400, { error: 'Укажи корректный ID и название списка' });
      }

      const list = db.prepare(`
        UPDATE lists SET name = ? WHERE list_id = ? AND delited_at IS NOT 'true'
        RETURNING list_id AS id, name
      `).get(name, listId);

      if (!list) return sendJson(response, 404, { error: 'Список не найден' });
      return sendJson(response, 200, list);
    }

    const listTasks = pathname.match(/^\/api\/lists\/([1-9]\d*)\/tasks$/);
    if (listTasks && (method === 'GET' || method === 'POST')) {
      const listId = Number(listTasks[1]);
      if (!Number.isSafeInteger(listId)) {
        return sendJson(response, 400, { error: 'Некорректный ID списка' });
      }

      const list = db.prepare(`
        SELECT list_id FROM lists WHERE list_id = ? AND delited_at IS NOT 'true'
      `).get(listId);
      if (!list) {
        return sendJson(response, 404, { error: 'Список не найден' });
      }

      if (method === 'GET') {
        const tasks = db.prepare(`
          SELECT task_id AS id, name, done FROM tasks
          WHERE list_id = ? AND delited_at IS NOT 'true' ORDER BY task_id
        `).all(listId);
        return sendJson(response, 200, tasks.map(taskToJson));
      }

      const body = await readJson(request);
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      if (!name) return sendJson(response, 400, { error: 'Укажи название задачи' });

      const task = db.prepare(`
        INSERT INTO tasks (list_id, name)
        SELECT list_id, ? FROM lists WHERE list_id = ? AND delited_at IS NOT 'true'
        RETURNING task_id AS id, name, done
      `).get(name, listId);
      if (!task) return sendJson(response, 404, { error: 'Список не найден' });
      return sendJson(response, 201, taskToJson(task));
    }

    const taskPath = pathname.match(/^\/api\/tasks\/([1-9]\d*)$/);
    if (method === 'DELETE' && taskPath) {
      const taskId = Number(taskPath[1]);
      if (!Number.isSafeInteger(taskId)) {
        return sendJson(response, 400, { error: 'Некорректный ID задачи' });
      }

      const { changes } = db.prepare(`
        UPDATE tasks SET delited_at = 'true', date_delete = ?
        WHERE task_id = ? AND delited_at IS NOT 'true'
      `).run(new Date().toISOString(), taskId);
      if (!changes) return sendJson(response, 404, { error: 'Задача не найдена' });
      return sendJson(response, 200, { id: taskId });
    }

    if (method === 'PATCH' && taskPath) {
      const taskId = Number(taskPath[1]);
      const body = await readJson(request);
      const hasName = Object.hasOwn(body ?? {}, 'name');
      const hasDone = Object.hasOwn(body ?? {}, 'done');
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      if (!Number.isSafeInteger(taskId) || (!hasName && !hasDone) ||
          (hasName && !name) || (hasDone && typeof body.done !== 'boolean')) {
        return sendJson(response, 400, { error: 'Укажи корректное название или статус задачи' });
      }

      const task = db.prepare(`
        UPDATE tasks SET name = COALESCE(?, name), done = COALESCE(?, done)
        WHERE task_id = ? AND delited_at IS NOT 'true'
        RETURNING task_id AS id, name, done
      `).get(hasName ? name : null, hasDone ? Number(body.done) : null, taskId);

      if (!task) return sendJson(response, 404, { error: 'Задача не найдена' });
      return sendJson(response, 200, taskToJson(task));
    }

    return sendJson(response, 404, { error: 'Маршрут не найден' });
  } catch (error) {
    console.error(error);
    return sendJson(response, 500, { error: 'Ошибка сервера' });
  }
});

server.listen(3000, '127.0.0.1', () => {
  console.log('API запущено на http://127.0.0.1:3000');
});
