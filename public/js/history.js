const API_URL = '/api/todos'

const monthLabel = document.getElementById('monthLabel');
const calenderGrid = document.getElementById('calendarGrid');
const prevMonthBtn = document.getElementById('prevMonth');
const nextMonthBtn = document.getElementById('nextMonth');
const dayDetail = document.getElementById('dayDetail');
const dayDetailTitle = document.getElementById('dayDetailTitle');
const dayDetailList = document.getElementById('dayDetailList');
const statsList = document.getElementById('statsList');

const namaBulan = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

//state untuk bulan dan tahun yang sedang di tampilkan 
let currentYear = new Date().getFullYear();
let currentMonth = new Date().getMonth(); // valeu nya ini 0 - 11 maka nanti harus + 1

function pad(n) {
    return String(n).padStart(2, '0');
}

// render kalender untuk bulan dan tahun tertentu 
async function renderCalendar() {
    monthLabel.textContent = `${namaBulan[currentMonth]} ${currentYear}`;

    const yearMonth = `${currentYear}-${pad(currentMonth + 1)}`;
    const res = await fetch (`${API_URL}/summary/${yearMonth}`);
    const summary = await res.json();

    //conver array summary menjadi sebuah object agar lebih muda dicari
    const summaryMap = new Map(summary.map((row) => [row.todo_date, row]));

    const firstDay = new Date(currentYear, currentMonth, 1);
    const startWeekday = firstDay.getDay(); // 0 = minggu
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

    calenderGrid.innerHTML = '';

    //kotak kosong sebelum tanggal 1 ( supaya grid rata dan rapi)
    for (let i = 0 ; i < startWeekday; i++) {
        calenderGrid.innerHTML += `<div></div>`;
    }

    //kotak untuk tiap tanggal di bulan ini 
    for(let date = 1; date <= daysInMonth; date++) {
        const dateStr = `${currentYear}-${pad(currentMonth + 1)}-${pad(date)}`;
        const dayData = summaryMap.get(dateStr);
        const today = new Date();
        const todayStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
        const isPastDate = dateStr < todayStr;

        let bgColor = 'bg-gray-100 text-gray-400';
        if (isPastDate) {
            bgColor = 'bg-gray-100 text-gray-300 cursor-not-allowed';
        } else if(dayData) {
            const percentage = dayData.total === 0 ? 0 : Math.round((dayData.completed / dayData.total) * 100);
            if(percentage === 100) {
                bgColor = 'bg-green-500 text-white';
            } else if (percentage > 0 ) {
                bgColor = 'bg-yellow-300 text-gray-800';
            } else {
                bgColor = 'bg-red-100 text-gray-700';
            }
        }

        const cell = document.createElement('button');
        cell.className = `${bgColor} rounded p-2 text-sm hover:opacity-80 transition-opacity`;
        cell.textContent = date;
        cell.setAttribute('aria-label', isPastDate
            ? `${dateStr}: tanggal sudah lewat`
            : `Pilih tanggal ${dateStr}`);

        cell.addEventListener('click', () => {
            showDayDetail(dateStr);
        })
        calenderGrid.appendChild(cell);
    }
}

//klik tanggal tertentu dan tanggal itu akan memberikan detail todo di tanggal itu 
async function showDayDetail(dateStr) {
    const res = await fetch(`${API_URL}/date/${dateStr}`);
    const data = await res.json();

    dayDetail.classList.remove('hidden');
    dayDetailTitle.textContent = `kegiatan pada ${dateStr}`;
    dayDetailList.innerHTML = '';

    const today = new Date();
    const todayStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

    if (dateStr < todayStr) {
        const pastMessage = document.createElement('li');
        pastMessage.className = 'text-sm text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2';
        pastMessage.textContent = `Tanggal ${dateStr} sudah lewat dan tidak dapat digunakan untuk menambahkan todo.`;
        dayDetailList.appendChild(pastMessage);
        return;
    }

    if (dateStr >= todayStr) {
        const pendingTitle = sessionStorage.getItem('pendingTodoTitle');

        if (pendingTitle) {
            const schedule = document.createElement('li');
            schedule.className = 'flex flex-col sm:flex-row gap-2 items-start sm:items-end';

            const titleLabel = document.createElement('span');
            titleLabel.className = 'text-sm text-gray-700 flex-1';
            titleLabel.textContent = pendingTitle;

            const timeInput = document.createElement('input');
            timeInput.type = 'time';
            timeInput.required = true;
            const now = new Date();
            if (dateStr === todayStr) {
                const nextHour = new Date(now.getTime() + 30 * 60 * 1000);
                timeInput.value = `${pad(nextHour.getHours())}:${pad(nextHour.getMinutes())}`;
                timeInput.min = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
            } else {
                timeInput.value = '23:59';
            }
            timeInput.className = 'border border-gray-300 rounded px-2 py-1 text-sm';

            const saveButton = document.createElement('button');
            saveButton.type = 'button';
            saveButton.className = 'bg-blue-600 hover:bg-blue-700 text-white text-sm px-3 py-1.5 rounded';
            saveButton.textContent = 'Simpan todo';

            saveButton.addEventListener('click', async () => {
                if (!timeInput.value) {
                    return;
                }

                const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
                const res = await fetch(API_URL, {
                    method: 'POST',
                    headers: {'content-type': 'application/json'},
                    body: JSON.stringify({
                        title: pendingTitle,
                        todoDate: dateStr,
                        todoTime: timeInput.value,
                        timezone
                    })
                });
                const data = await res.json();

                if (!res.ok) {
                    alert(data.error || 'Gagal menyimpan todo');
                    return;
                }

                sessionStorage.removeItem('pendingTodoTitle');
                window.location.href = './todolist.html';
            });

            schedule.append(titleLabel, timeInput, saveButton);
            dayDetailList.appendChild(schedule);
        } else {
            const action = document.createElement('li');
            const link = document.createElement('a');
            link.href = './todolist.html';
            link.className = 'inline-block mt-2 text-sm text-blue-600 hover:underline';
            link.textContent = 'Masukkan todo baru';
            action.appendChild(link);
            dayDetailList.appendChild(action);
        }
    }

    if(data.todos.length === 0) {
        const empty = document.createElement('li');
        empty.className = 'text-gray-400 text-sm';
        empty.textContent = 'Tidak ada Kegiatan yang Tercatat.';
        dayDetailList.appendChild(empty);
        return;
    }

    data.todos.forEach((todo) => {
        const li = document.createElement('li');
        li.className = 'text-sm flex items-center gap-2';
        const status = document.createElement('span');
        status.textContent = todo.is_done ? '✅' : '❌';
        const title = document.createElement('span');
        title.className = todo.is_done ? 'text-gray-800' : 'text-gray-400 line-through';
        title.textContent = `${todo.title} — ${todo.todo_time || '23:59'} (${todo.timezone || 'UTC'})`;
        li.append(status, title);
        dayDetailList.appendChild(li);
    });
}

//ambil dan tampilkan tugas yang paling sering belum selesai
async function loadStats() {
    const res = await fetch(`${API_URL}/stats?days=30`);
    const stats = await res.json();

    statsList.innerHTML = '';

    if(stats.length === 0) {
        statsList.innerHTML = `<p class="text-gray-400 text-sm">Belum cukup data untuk menampilkan statistik</p>`;
        return;
    };

    stats.forEach((item) => {
        const skipRate = Math.round((item.total_skip / item.total_muncul) * 100);

        const div = document.createElement('div');
        div.className = `flex justify-between items-center text-sm`;
        const title = document.createElement('span');
        title.className = 'text-gray-700';
        title.textContent = item.title;
        const detail = document.createElement('span');
        detail.className = 'text-gray-500';
        detail.textContent = `${item.total_skip}x terlewat dari ${item.total_muncul}x (${skipRate}%)`;
        div.append(title, detail);
        statsList.appendChild(div);
    });
}

prevMonthBtn.addEventListener('click', () => {
    currentMonth--;
    if(currentMonth < 0 ) {
        currentMonth = 11;
        currentYear--;
    } 
    dayDetail.classList.add('hidden');
    renderCalendar();
});

//navigasi untuk bulan berikutnya 
nextMonthBtn.addEventListener('click', () => {
    currentMonth++;
    if(currentMonth > 11) {
        currentMonth = 0;
        currentYear++;
    } 
    dayDetail.classList.add('hidden');
    renderCalendar();
});

// muat ulang setiap page pertama kali dibuka
renderCalendar();
loadStats();

if (sessionStorage.getItem('pendingTodoTitle')) {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    showDayDetail(todayStr);
}

//new Date(currentYear, currentMonth + 1, 0) code ini bertugas