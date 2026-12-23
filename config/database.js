const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// Selalu membuka database yang sama, meskipun server dijalankan dari folder lain.
const databasePath = path.resolve(__dirname, '..', 'database.db');
const db = new sqlite3.Database(databasePath, (err) =>{
    if(err) {
        console.log('gagal connection ke database:',err.message);
    } else {
        console.log(`berhasil terhubung ke database: ${databasePath}`)
    }
});

// //sqlite3.Database('./database.db', ...) → membuka (atau membuat) file database bernama database.db

// CREATE TABLE IF NOT EXISTS → bikin tabel users kalau belum ada, supaya tidak error kalau dijalankan berkali-kali

// module.exports = db → supaya file lain (controller) bisa "pinjam" koneksi database ini


// membuat tabbel user di dbnya
db.serialize(() => {
    db.run('PRAGMA foreign_keys = on');

    db.run(`
        create table if not exists accounts (
            id integer primary key autoincrement,
            username text not null unique,
            password text not null,
            role text not null default 'user',
            created_at datetime default current_timestamp
        )
    `);

    db.run(`
        create table if not exists todos (
            id integer primary key autoincrement,
            account_id integer not null,
            title text not null,
            is_done integer not null default 0,
            todo_date date not null default (date('now')),
            todo_time text not null default '23:59',
            timezone text not null default 'UTC',
            created_at datetime default current_timestamp,
            foreign key (account_id) references accounts(id)
                on delete cascade
        )
    `);

    // Pastikan tabel lama yang Foreign Key-nya salah menuju tabel accounts.
    db.all('pragma foreign_key_list(todos)', (foreignKeyError, foreignKeys) => {
        if (foreignKeyError) {
            console.error('gagal memeriksa tabel todos:', foreignKeyError.message);
            return;
        }

        const needsMigration = foreignKeys.some((foreignKey) =>
            foreignKey.table !== 'accounts'
        );

        if (!needsMigration) {
            return;
        }

        db.exec(`
            begin transaction;
            create table todos_migration (
                id integer primary key autoincrement,
                account_id integer not null,
                title text not null,
                is_done integer not null default 0,
                todo_date date not null default (date('now')),
                todo_time text not null default '23:59',
                timezone text not null default 'UTC',
                created_at datetime default current_timestamp,
                foreign key (account_id) references accounts(id)
                    on delete cascade
            );
            insert into todos_migration
                (id, account_id, title, is_done, todo_date, todo_time, timezone, created_at)
            select id, account_id, title, is_done, todo_date, '23:59', 'UTC', created_at
            from todos;
            drop table todos;
            alter table todos_migration rename to todos;
            commit;
        `, (migrationError) => {
            if (migrationError) {
                console.error('gagal migrasi tabel todos:', migrationError.message);
            } else {
                console.log('migrasi tabel todos berhasil');
            }
        });
    });

    db.run(`alter table todos add column todo_time text not null default '23:59'`, (err) => {
        if (err && !err.message.includes('duplicate column name')) {
            console.error('gagal menambahkan kolom todo_time:', err.message);
        }
    });
    db.run(`alter table todos add column timezone text not null default 'UTC'`, (err) => {
        if (err && !err.message.includes('duplicate column name')) {
            console.error('gagal menambahkan kolom timezone:', err.message);
        }
    });
});
// sccount_id menyimpan "milik siapa" ( untuk memisahkan data setiap user). dan juga ini terhubung ke table account dan ini di sebeut foreign key yaitu cara menghubungkan kedua table database yang berbeda
//is_done adalah variabel yang menenetukan apakah task hari ini sudah selesai atau belum ( karena sql tidak punya boolean maka kita mengunakan angka 0 dan 1 )
//dan todo_date adalah tempat menyimpan otomatis tanggal hari ini ( realtime ) yang di set di (date('now)), dan dipakai untuk filter "apa yang ingin di lakukan hari ini " 
module.exports = db; // ini berfungsi untuk mengeksport connection databasenya agar bisa di gunakan kembali di file lainnya 