const listForm = document.querySelector('#create-list-form');
const listName = document.querySelector('#list-name');
const listSelect = document.querySelector('#selected-list');
const taskForm = document.querySelector('#create-task-form');
const taskName = document.querySelector('#task-name');
const taskItems = document.querySelector('#tasks');

const storageKey = 'todo-lists';
const savedLists = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
const lists = savedLists.map((list) =>
  typeof list === 'string' ? { name: list, tasks: [] } : list
);

function saveLists() {
  localStorage.setItem(storageKey, JSON.stringify(lists));
}

function addListOption(list) {
  const option = document.createElement('option');
  option.textContent = list.name;
  listSelect.append(option);
}

function renderTasks() {
  const selectedList = lists[listSelect.selectedIndex];
  taskForm.hidden = !selectedList;
  taskItems.replaceChildren();

  if (!selectedList) return;

  for (const task of selectedList.tasks) {
    const item = document.createElement('li');
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    const text = document.createElement('span');

    checkbox.type = 'checkbox';
    checkbox.checked = task.done;

    function updateText() {
      const status = task.done ? 'Готово' : 'К выполнению';
      text.textContent = ` ${task.name} — ${status}`;
    }

    checkbox.addEventListener('change', () => {
      task.done = checkbox.checked;
      saveLists();
      updateText();
    });

    updateText();
    label.append(checkbox, text);
    item.append(label);
    taskItems.append(item);
  }
}

lists.forEach(addListOption);
renderTasks();

listSelect.addEventListener('change', renderTasks);

listForm.addEventListener('submit', (event) => {
  event.preventDefault();

  const name = listName.value.trim();
  if (!name) return;

  const list = { name, tasks: [] };
  lists.push(list);
  saveLists();

  addListOption(list);
  listSelect.selectedIndex = lists.length - 1;
  renderTasks();

  listForm.reset();
  listName.focus();
});

taskForm.addEventListener('submit', (event) => {
  event.preventDefault();

  const name = taskName.value.trim();
  const selectedList = lists[listSelect.selectedIndex];
  if (!name || !selectedList) return;

  selectedList.tasks.push({ name, done: false });
  saveLists();
  renderTasks();

  taskForm.reset();
  taskName.focus();
});