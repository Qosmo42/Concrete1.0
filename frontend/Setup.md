# Setup

## 1. Install dependencies

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cd frontend && npm install && cd ..
```

## 2. Prepare data

```bash
make data
```

## 3. Train the model

```bash
make train
```

## 4. Chat in terminal (optional)

```bash
make chat
```

## 5. Start backend (terminal 1)

```bash
source .venv/bin/activate
make api
```

## 6. Start frontend (terminal 2)

```bash
make web
```

## 7. Open in browser

```
http://localhost:3000
```
