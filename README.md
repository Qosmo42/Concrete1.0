# HelpHands (React + Spring Boot + SQLite / MySQL)

Need: JDK 17+, Maven, Node.js.
MySQL 8 is optional — you can run zero-setup with **SQLite**.

## Terminal 1: backend (SQLite — recommended quickstart)
    cd backend
    $env:ADMIN_PASSWORD="Helphands@2026"
    mvn spring-boot:run -Dspring-boot.run.profiles=sqlite

Creates `./helphands.db` automatically using `schema-sqlite.sql` (`database/schema-sqlite.sql` is a copy for reference). Override file path with `$env:SQLITE_DB_PATH`.

## Terminal 1 (alternative): backend (MySQL 8)
    cd backend
    $env:DB_PASSWORD="your-mysql-password"
    $env:ADMIN_PASSWORD="Helphands@2026"
    mvn spring-boot:run

Database and tables are created automatically on first backend run (`database/schema.sql` is a copy for reference).

## Terminal 2: frontend (from this folder)
    cd frontend
    npm install
    npm run dev

Site:   http://localhost:5173
Admin:  http://localhost:5173/admin  (admin@helphands.demo)
Health: http://localhost:8080/api/health

Not saved to the database yet: notifications, profile edits, contact form.
