const API_URL = '/api/todos';

const form = document.getElementById('todoForm');
const titleInput = document.getElementById('todoTitle');
const todoListEl = document.getElementById('todoList');
const progressBar = document.getElementById('progressBar');
const percentageText = document.getElementById('percentageText');
const summaryText = document.getElementById('summaryText');
const errorDiv = document.getElementById('errorMessage');

let errorTimeout;

function showError(message) {
    clearTimeout(errorTimeout);
        errorDiv.textContent = message || 'Terjadi kesalahan';
        errorDiv.classList.remove('hidden', 'hide');
        
        requestAnimationFrame(()=> {
            requestAnimationFrame(() => {
                errorDiv.classList.add('show');
            });
        });
        errorTimeout = setTimeout (() => {
            hideError()
        }, 4000)
}

function hideError() {
    errorDiv.classList.remove('show');
    errorDiv.classList.add('hide');
    setTimeout(() => {
        errorDiv.classList.add('hidden');
        errorDiv.classList.remove('hide');
    }, 300)
}

//untuk format tanggal YYY-MM-DD
function getTodayDate() {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

//ambil dan tampilkan semua todo yang ada 
async function loadTodos() {
    const res = await fetch(API_URL);
    const data = await res.json();

    if(!res.ok) {
        showError(data.error || 'Gagal memuat daftar task');
        return;
    }

    const {todos, total, completed , percentage} = data;

    //update progress bar 
    progressBar.style.width = `${percentage}%`;
    percentageText.textContent = `${percentage}%`;
    summaryText.textContent = `${completed} dari ${total} kegiatan selesai `;

    //render data list Todo dari db 
    todoListEl.replaceChildren();

    if(todos.length === 0) {
        const emptyText = document.createElement('p');
        emptyText.className = 'text-gray-400 text-sm text-center py-4';
        emptyText.textContent = 'Belum ada todo.';
        todoListEl.appendChild(emptyText);
        return;
    }

    todos.forEach((todo) => {
        const li = document.createElement('li');
        li.className = 'flex flex-col sm:flex-row sm:items-center gap-3 p-3 border border-gray-100 rounded hover:bg-gray-50';

        const toggle = document.createElement('input');
        toggle.type = 'checkbox';
        toggle.className = 'toggle w-5 h-5 shrink-0 accent-green-500 cursor-pointer';
        toggle.checked = Boolean(todo.is_done);
        toggle.setAttribute('aria-label', `Tandai ${todo.title} sebagai selesai`);

        const title = document.createElement('span');
        title.className = `flex-1 min-w-0 break-words ${todo.is_done ? 'line-through text-gray-400' : 'text-gray-800'}`;
        title.textContent = `${todo.title} — ${todo.todo_date} pukul ${todo.todo_time || '23:59'} (${todo.timezone || 'UTC'})`;

        const actions = document.createElement('div');
        actions.className = 'flex items-center gap-2 ml-8 sm:ml-0';

        const editButton = document.createElement('button');
        editButton.type = 'button';
        editButton.className = 'edit text-blue-500 hover:text-blue-700 text-sm';
        editButton.textContent = 'Edit';

        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.className = 'delete text-red-400 hover:text-red-600 text-sm';
        deleteButton.textContent = 'Hapus';

        actions.append(editButton, deleteButton);
        li.append(toggle, title, actions);

        toggle.addEventListener('change', async () => {
            await requestTodo(`${API_URL}/${todo.id}/toggle`, 'PUT');
            await loadTodos();
        });

        deleteButton.addEventListener('click', async () => {
            if (!confirm(`Hapus task "${todo.title}"?`)) {
                return;
            }
            await requestTodo(`${API_URL}/${todo.id}`, 'DELETE');
            await loadTodos();
        });

        editButton.addEventListener('click', () => {
            openEditMode(li, todo);
        });

        todoListEl.appendChild(li);
    });
}

async function requestTodo(url, method, body) {
    const options = {method};
    if (body) {
        options.headers = {'content-type': 'application/json'};
        options.body = JSON.stringify(body);
    }

    const res = await fetch(url, options);
    const data = await res.json();
    if (!res.ok) {
        showError(data.error || 'Operasi task gagal');
        return null;
    }
    return data;
}

function openEditMode(li, todo) {
    li.replaceChildren();

    const editForm = document.createElement('form');
    editForm.className = 'flex flex-col sm:flex-row sm:items-center gap-2 w-full';

    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.required = true;
    titleInput.maxLength = 200;
    titleInput.value = todo.title;
    titleInput.className = 'w-full flex-1 border border-gray-300 rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500';

    const dateInput = document.createElement('input');
    dateInput.type = 'date';
    dateInput.required = true;
    dateInput.value = todo.todo_date;
    dateInput.min = getTodayDate();
    dateInput.className = 'border border-gray-300 rounded px-3 py-2';

    const timeInput = document.createElement('input');
    timeInput.type = 'time';
    timeInput.required = true;
    timeInput.value = todo.todo_time || '23:59';
    timeInput.className = 'border border-gray-300 rounded px-3 py-2';

    const saveButton = document.createElement('button');
    saveButton.type = 'submit';
    saveButton.className = 'bg-blue-600 hover:bg-blue-700 text-white text-sm px-3 py-2 rounded';
    saveButton.textContent = 'Simpan';

    const cancelButton = document.createElement('button');
    cancelButton.type = 'button';
    cancelButton.className = 'border border-gray-300 text-gray-600 text-sm px-3 py-2 rounded hover:bg-gray-50';
    cancelButton.textContent = 'Batal';

    editForm.append(titleInput, dateInput, timeInput, saveButton, cancelButton);
    li.appendChild(editForm);

    editForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const updated = await requestTodo(`${API_URL}/${todo.id}`, 'PUT', {
            title: titleInput.value,
            todoDate: dateInput.value,
            todoTime: timeInput.value,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
        });
        if (updated) {
            await loadTodos();
        }
    });

    cancelButton.addEventListener('click', async () => {
        await loadTodos();
    });
}

form.addEventListener('submit', async(e) => {
    e.preventDefault();

    const title = titleInput.value.trim();

    if (!title) {
        showError('Judul task tidak boleh kosong');
        return;
    }

    sessionStorage.setItem('pendingTodoTitle', title);
    window.location.href = './history.html';
})

//logout
document.getElementById('logoutBtn').addEventListener('click', async () => {
    await fetch('./api/auth/logout', {method : 'post'});
    window.location.href = './login.html';
});

//muat todo saat pertama kali di buka pagenya 
loadTodos();