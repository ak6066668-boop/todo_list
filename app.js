const listForm = document.querySelector('#create-list-form');
const listName = document.querySelector('#list-name');
const listChoices = document.querySelector('#list-choices');
const emptyList = document.querySelector('#empty-list');
const taskForm = document.querySelector('#create-task-form');
const taskName = document.querySelector('#task-name');
const taskItems = document.querySelector('#tasks');
const taskHeading = document.querySelector('#tasks-heading');
const taskProgress = document.querySelector('#task-progress');
const taskEmpty = document.querySelector('#task-empty');
const appError = document.querySelector('#app-error');
const itemActions = document.querySelector('#item-actions');
const renameDialog = document.querySelector('#rename-dialog');
const renameForm = document.querySelector('#rename-form');
const renameHeading = document.querySelector('#rename-heading');
const renameName = document.querySelector('#rename-name');
const renameError = document.querySelector('#rename-error');
const renameCancel = document.querySelector('#rename-cancel');
const deleteDialog = document.querySelector('#delete-dialog');
const deleteForm = document.querySelector('#delete-form');
const deleteHeading = document.querySelector('#delete-heading');
const deleteDescription = document.querySelector('#delete-description');
const deleteSubmit = document.querySelector('#delete-submit');
const deleteError = document.querySelector('#delete-error');
const deleteCancel = document.querySelector('#delete-cancel');
const useApi = document.documentElement.hasAttribute('data-api');

const storageKey = 'todo-lists';
let lists = [];
let selectedIndex = 0;
let busy = false;
let renameTarget;
let confirmDeletion;

async function request(path, method = 'GET', body) {
  const options = { method };
  if (body !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(body);
  }

  const response = await fetch('/api' + path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

async function run(action, errorOutput = appError) {
  if (busy) return;
  busy = true;
  errorOutput.textContent = '';
  const controls = document.querySelectorAll('main input, main button');
  controls.forEach((control) => { control.disabled = true; });
  try {
    return await action();
  } catch (error) {
    console.error(error);
    errorOutput.textContent = 'Не удалось выполнить действие. Попробуйте ещё раз.';
  } finally {
    controls.forEach((control) => { control.disabled = false; });
    busy = false;
  }
}

function saveLists() {
  localStorage.setItem(storageKey, JSON.stringify(lists));
}

function isActive(record) {
  return record.delited_at !== 'true';
}

async function softDelete(route, records) {
  if (useApi) await request(route, 'DELETE');

  const active = records.filter(isActive);
  const previous = active.map(({ delited_at, date_delete }) => ({ delited_at, date_delete }));
  const deletedAt = new Date().toISOString();
  for (const record of active) {
    record.delited_at = 'true';
    record.date_delete = deletedAt;
  }

  if (!useApi) {
    try {
      saveLists();
    } catch (error) {
      active.forEach((record, index) => Object.assign(record, previous[index]));
      throw error;
    }
  }
}

function renderListChoices() {
  emptyList.hidden = lists.some(isActive);
  listChoices.replaceChildren();

  lists.forEach((list, index) => {
    if (!isActive(list)) return;
    const row = document.createElement('div');
    const label = document.createElement('label');
    const radio = document.createElement('input');
    const text = document.createElement('span');
    const actions = itemActions.content.cloneNode(true);
    const edit = actions.querySelector('[data-edit]');
    const remove = actions.querySelector('[data-delete]');

    row.className = 'list-row';
    radio.type = 'radio';
    radio.name = 'current-list';
    radio.checked = index === selectedIndex;
    function updateName() {
      text.textContent = list.name;
      edit.setAttribute('aria-label', 'Редактировать список: ' + list.name);
      remove.setAttribute('aria-label', 'Удалить список: ' + list.name);
      if (index === selectedIndex) taskHeading.textContent = list.name;
    }
    updateName();

    radio.addEventListener('change', () => {
      selectedIndex = index;
      renderTasks();
    });
    edit.addEventListener('click', () => {
      openRename('Переименовать список', list, '/lists/' + list.id, updateName);
    });
    remove.addEventListener('click', () => {
      openDelete('Удалить список', `Список «${list.name}» и все его задачи будут скрыты.`, async () => {
        await softDelete('/lists/' + list.id, [list, ...list.tasks]);
        if (selectedIndex === index) selectedIndex = lists.findIndex(isActive);
        renderListChoices();
        renderTasks();
        return listChoices.querySelector('input:checked') ?? listName;
      });
    });

    label.append(radio, text);
    row.append(label, actions);
    listChoices.append(row);
  });
}

function openRename(heading, record, route, refresh) {
  renameTarget = { record, route, refresh };
  renameHeading.textContent = heading;
  renameName.value = record.name;
  renameName.setCustomValidity('');
  renameError.textContent = '';
  renameDialog.showModal();
  renameName.select();
}

function openDelete(action, description, onConfirm) {
  confirmDeletion = onConfirm;
  deleteHeading.textContent = action + '?';
  deleteDescription.textContent = description;
  deleteSubmit.textContent = action;
  deleteError.textContent = '';
  deleteDialog.showModal();
}

deleteCancel.addEventListener('click', () => deleteDialog.close());
deleteDialog.addEventListener('cancel', (event) => {
  if (busy) event.preventDefault();
});

deleteForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const focusTarget = await run(confirmDeletion, deleteError);
  if (focusTarget) {
    deleteDialog.close();
    focusTarget.focus();
  } else {
    deleteCancel.focus();
  }
});

renameCancel.addEventListener('click', () => renameDialog.close());
renameDialog.addEventListener('cancel', (event) => {
  if (busy) event.preventDefault();
});
renameName.addEventListener('input', () => renameName.setCustomValidity(''));

renameForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = renameName.value.trim();
  if (!name) {
    renameName.setCustomValidity('Введите название.');
    renameName.reportValidity();
    return;
  }

  const { record, route, refresh } = renameTarget;
  if (name === record.name) {
    renameDialog.close();
    return;
  }

  const saved = await run(async () => {
    if (useApi) {
      record.name = (await request(route, 'PATCH', { name })).name;
    } else {
      const previous = record.name;
      record.name = name;
      try {
        saveLists();
      } catch (error) {
        record.name = previous;
        throw error;
      }
    }
    refresh();
    return true;
  }, renameError);

  if (saved) renameDialog.close();
  else renameName.focus();
});

function renderTasks() {
  const selectedList = lists[selectedIndex];
  taskForm.hidden = !selectedList;
  taskItems.replaceChildren();
  taskHeading.textContent = selectedList?.name ?? 'Задачи';
  const tasks = selectedList?.tasks.filter(isActive) ?? [];
  taskEmpty.hidden = tasks.length > 0;
  taskEmpty.textContent = selectedList
    ? 'Список пуст. Добавьте первую задачу.'
    : 'Создайте список, чтобы добавить задачи.';

  function updateProgress() {
    const complete = tasks.filter((task) => task.done).length;
    taskProgress.textContent = selectedList ? `Выполнено ${complete} из ${tasks.length}` : '';
  }
  updateProgress();

  for (const task of tasks) {
    const item = document.createElement('li');
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    const text = document.createElement('span');
    const badge = document.createElement('span');
    const actions = itemActions.content.cloneNode(true);
    const edit = actions.querySelector('[data-edit]');
    const remove = actions.querySelector('[data-delete]');

    checkbox.type = 'checkbox';
    checkbox.checked = task.done;
    text.className = 'task-title';
    text.textContent = task.name;
    badge.className = 'task-status';
    badge.setAttribute('aria-hidden', 'true');
    edit.setAttribute('aria-label', 'Редактировать задачу: ' + task.name);
    remove.setAttribute('aria-label', 'Удалить задачу: ' + task.name);
    edit.addEventListener('click', () => {
      openRename('Редактировать задачу', task, '/tasks/' + task.id, () => {
        text.textContent = task.name;
        edit.setAttribute('aria-label', 'Редактировать задачу: ' + task.name);
        remove.setAttribute('aria-label', 'Удалить задачу: ' + task.name);
      });
    });
    remove.addEventListener('click', () => {
      openDelete('Удалить задачу', `Задача «${task.name}» будет скрыта.`, async () => {
        await softDelete('/tasks/' + task.id, [task]);
        renderTasks();
        return taskName;
      });
    });

    function updateStatus() {
      badge.textContent = task.done ? 'Готово' : 'К выполнению';
    }

    checkbox.addEventListener('change', async () => {
      const done = checkbox.checked;
      checkbox.checked = task.done;
      await run(async () => {
        if (useApi) {
          const updated = await request('/tasks/' + task.id, 'PATCH', { done });
          task.done = updated.done;
        } else {
          const previous = task.done;
          task.done = done;
          try {
            saveLists();
          } catch (error) {
            task.done = previous;
            throw error;
          }
        }
        checkbox.checked = task.done;
        updateStatus();
        updateProgress();
      });
      checkbox.focus();
    });

    updateStatus();
    label.append(checkbox, text, badge);
    item.append(label, actions);
    taskItems.append(item);
  }
}

listForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const name = listName.value.trim();
  if (!name) return;

  await run(async () => {
    const list = { ...(useApi ? await request('/lists', 'POST', { name }) : { name }), tasks: [] };
    const nextLists = [...lists, list];
    if (!useApi) localStorage.setItem(storageKey, JSON.stringify(nextLists));
    lists = nextLists;
    selectedIndex = lists.length - 1;
    renderListChoices();
    renderTasks();
    listForm.reset();
  });
  listName.focus();
});

taskForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const name = taskName.value.trim();
  const selectedList = lists[selectedIndex];
  if (!name || !selectedList) return;

  await run(async () => {
    const task = useApi
      ? await request('/lists/' + selectedList.id + '/tasks', 'POST', { name })
      : { name, done: false };
    selectedList.tasks.push(task);
    if (!useApi) {
      try {
        saveLists();
      } catch (error) {
        selectedList.tasks.pop();
        throw error;
      }
    }
    renderTasks();
    taskForm.reset();
  });
  taskName.focus();
});

run(async () => {
  if (useApi) {
    const savedLists = await request('/lists');
    lists = await Promise.all(savedLists.map(async (list) => ({
      ...list,
      tasks: await request('/lists/' + list.id + '/tasks')
    })));
  } else {
    const savedLists = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    lists = savedLists.map((list) =>
      typeof list === 'string' ? { name: list, tasks: [] } : list
    );
  }
  selectedIndex = lists.findIndex(isActive);
  renderListChoices();
  renderTasks();
});
