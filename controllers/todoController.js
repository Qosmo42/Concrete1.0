const todoModel = require('../models/todoModel')

function isValidDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year
        && date.getMonth() === month - 1
        && date.getDate() === day;
}

function isValidId(value) {
    return /^\d+$/.test(String(value)) && Number(value) > 0;
}

function isValidTime(value) {
    return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function getUserNow(timezone) {
    try {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: timezone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23'
        }).formatToParts(new Date());
        const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
        return {
            date: `${values.year}-${values.month}-${values.day}`,
            time: `${values.hour}:${values.minute}`
        };
    } catch {
        return null;
    }
}

function validateSchedule(todoDate, todoTime, timezone) {
    if (!isValidDate(todoDate)) {
        return 'format tanggal harus YYYY-MM-DD';
    }
    if (!isValidTime(todoTime)) {
        return 'format jam harus HH:mm';
    }
    if (typeof timezone !== 'string' || timezone.length > 100) {
        return 'zona waktu tidak valid';
    }

    const userNow = getUserNow(timezone);
    if (!userNow) {
        return 'zona waktu tidak valid';
    }
    if (todoDate < userNow.date) {
        return 'tanggal todo tidak boleh sudah lewat';
    }
    if (todoDate === userNow.date && todoTime < userNow.time) {
        return 'jam todo tidak boleh sudah lewat';
    }
    return null;
}

async function create(req, res) {
    try {
        const {title, todoDate, todoTime, timezone} = req.body;
        if(!title || title.trim() === '') {
            return res.status(400).json({error : 'judul todo tidak boleh kosong'});
        }
        if (title.trim().length > 200) {
            return res.status(400).json({error: 'judul todo maksimal 200 karakter'});
        }
        const scheduleDate = todoDate || getUserNow(timezone || 'UTC')?.date;
        const scheduleTime = todoTime || '23:59';
        const scheduleTimezone = timezone || 'UTC';
        const scheduleError = validateSchedule(scheduleDate, scheduleTime, scheduleTimezone);
        if (scheduleError) {
            return res.status(400).json({error: scheduleError});
        }

        const accountId = req.session.userId;
        const todo = await todoModel.createTodo(
            accountId,
            title.trim(),
            scheduleDate,
            scheduleTime,
            scheduleTimezone
        );
        res.status(201).json({todo});
    } catch(err) {
        res.status(500).json({error: err.message});
    }
}

async function getAll(req, res) {
    try {
        const todos = await todoModel.getAllTodos(req.session.userId);
        const completed = todos.filter(todo => todo.is_done === 1).length;
        const percentage = todos.length === 0 ? 0 : Math.round((completed / todos.length) * 100);
        res.json({todos, total: todos.length, completed, percentage});
    } catch (err) {
        res.status(500).json({error: err.message});
    }
}

async function update(req, res) {
    try {
        const {id} = req.params;
        const {title, todoDate, todoTime, timezone} = req.body;

        if (!isValidId(id)) {
            return res.status(400).json({error: 'ID todo tidak valid'});
        }
        if (!title || title.trim() === '') {
            return res.status(400).json({error: 'judul todo tidak boleh kosong'});
        }
        if (title.trim().length > 200) {
            return res.status(400).json({error: 'judul todo maksimal 200 karakter'});
        }
        const scheduleTime = todoTime || '23:59';
        const scheduleTimezone = timezone || 'UTC';
        const scheduleError = validateSchedule(todoDate, scheduleTime, scheduleTimezone);
        if (scheduleError) {
            return res.status(400).json({error: scheduleError});
        }

        const changes = await todoModel.updateTodo(
            id,
            req.session.userId,
            title.trim(),
            todoDate,
            scheduleTime,
            scheduleTimezone
        );

        if (changes === 0) {
            return res.status(404).json({error: 'todo tidak ditemukan'});
        }

        res.json({
            message: 'todo berhasil diperbarui',
            todo: {
                id: Number(id),
                title: title.trim(),
                todo_date: todoDate,
                todo_time: scheduleTime,
                timezone: scheduleTimezone
            }
        });
    } catch (err) {
        res.status(500).json({error: err.message});
    }
}

async function getByDate(req, res) {
        try{
            const accountId = req.session.userId;
            const date  = req.params.date; // format yang di tampilkan YYYY-MM-DD
            if (!isValidDate(date)) {
                return res.status(400).json({error: 'format tanggal harus YYYY-MM-DD'});
            }

            const todos = await todoModel.getTodayTodos(accountId, date);

            const total = todos.length;
            const completed = todos.filter(t => t.is_done === 1).length;
            const percentage = total === 0 ? 0 : Math.round((completed/ total) * 100);
            res.json({todos, total, completed, percentage});
        } catch (err) {
            res.status(500).json({error : err.message});
        }
}

async function getSummary(req, res) {
    try {
        const accountId = req.session.userId;
        const yearMonth = req.params.yearMonth;
        if (!/^\d{4}-\d{2}$/.test(yearMonth)) {
            return res.status(400).json({error: 'format bulan harus YYYY-MM'});
        }

        const summary = await todoModel.getMonthSummary(accountId, yearMonth);
        res.json(summary);
    } catch (err) {
        res.status(500).json({error: err.message});
    }
}

async function getStats(req, res) {
    try{
        const accountId = req.session.userId;
        const days = req.query.days || 30;
        if (!/^\d+$/.test(String(days)) || Number(days) < 1 || Number(days) > 365) {
            return res.status(400).json({error: 'jumlah hari harus berupa angka antara 1 dan 365'});
        }
        
        const stats = await todoModel.getSkippedStats(accountId, days);
        res.json(stats);
    } catch (err) {
        res.status(500).json({error : err.message});
    }
}

async function toggle(req, res) {
    try {
        const accountId = req.session.userId;
        if (!isValidId(req.params.id)) {
            return res.status(400).json({error: 'ID todo tidak valid'});
        }

        const change = await todoModel.toggleTodo(req.params.id, accountId);

        if (change === 0 ) {
            return res.status(404).json({ message : 'todo tidak ditemukan'});
        } 
        res.json({ message : 'status todo berhasil diperbarui'});
    } catch (err) {
        res.status(500).json({error: err.message});
    }
}


async function remove(req, res) {
    try {
        const accountId = req.session.userId;
        if (!isValidId(req.params.id)) {
            return res.status(400).json({error: 'ID todo tidak valid'});
        }

        const change = await todoModel.deleteTodo(req.params.id, accountId);

        if(change === 0 ) {
            return res.status(404).json({error : 'todo tidak ditemukan'});
        }

        res.json({ message : 'todo berhasil dihapus'});
    } catch(err) {
        res.status(500).json({error: err.message});
    }
}

module.exports = {create, getAll, getByDate, getStats, getSummary, update, toggle, remove};

//accountId selalu di ambil dari req.params.userId, dan bukan di ambil dari body, karena kalo kita ambil dari body maka orang lain juga bisa menyuntikan user password baru melalui postmand
//dan juga diabisa memanipulasikan todo user lainnya. dan juga session lebih bisa dipercaya karena hanay server yang bisa mengaksesnya dan mengisinya (saat login berhasi)