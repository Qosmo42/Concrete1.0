# Red Ring Films Monolith

Stack: **React (Vite) + Express + PostgreSQL**

## Setup
```bash
psql -U postgres -c "CREATE DATABASE red_ring_films;"

cd server
cp .env.example .env
npm install
npm run db:init

cd ../client && npm install
cd .. && npm install
npm run dev
```
- UI: http://localhost:5174  
- API: http://localhost:4020/api  

## API
- `GET /api/categories`
- `GET /api/films` · `?category=sci-fi`
- `GET /api/films/:id`
