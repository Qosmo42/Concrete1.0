# Отчет по ДЗ 5

Я нарешал на 10

## 4. Готовый инструмент на localhost

### initialize

```bash
curl -sS -i --max-time 15 http://127.0.0.1:8000/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' --data '{"jsonrpc":"2.0","method":"initialize","id":1,"params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"curl","version":"1.0"}}}'
```

```http
HTTP/1.1 200 OK
date: Sun, 20 Dec 2026 14:32:53 GMT
server: uvicorn
content-type: application/json
content-length: 275

{"jsonrpc":"2.0","id":1,"result":{"capabilities":{"prompts":{"listChanged":false},"resources":{"listChanged":false,"subscribe":false},"tools":{"listChanged":false}},"protocolVersion":"2025-11-25","serverInfo":{"name":"Клубное расписание","version":"0.1.0"}}}
```

### notifications/initialized

```bash
curl -sS -i --max-time 15 http://127.0.0.1:8000/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H 'MCP-Protocol-Version: 2025-11-25' --data '{"jsonrpc":"2.0","method":"notifications/initialized"}'
```

```http
HTTP/1.1 202 Accepted
date: Sun, 20 Dec 2026 14:32:53 GMT
server: uvicorn
content-type: application/json
content-length: 0
```

### tools/list

```bash
curl -sS -i --max-time 15 http://127.0.0.1:8000/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H 'MCP-Protocol-Version: 2025-11-25' --data '{"jsonrpc":"2.0","method":"tools/list","id":2}'
```

```http
HTTP/1.1 200 OK
date: Sun, 20 Dec 2026 14:32:53 GMT
server: uvicorn
content-type: application/json
content-length: 334

{"jsonrpc":"2.0","id":2,"result":{"tools":[{"description":"Проверить связь с сервером","inputSchema":{"properties":{},"type":"object","title":"pingArguments"},"name":"ping","outputSchema":{"properties":{"result":{"title":"Result","type":"string"}},"required":["result"],"type":"object","title":"pingOutput"}}]}}
```

В inputSchema у ping нет обязательных аргументов, поэтому в arguments передаю {}.

### tools/call

```bash
curl -sS -i --max-time 15 http://127.0.0.1:8000/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H 'MCP-Protocol-Version: 2025-11-25' --data '{"jsonrpc":"2.0","method":"tools/call","id":3,"params":{"name":"ping","arguments":{}}}'
```

```http
HTTP/1.1 200 OK
date: Sun, 20 Dec 2026 14:32:53 GMT
server: uvicorn
content-type: application/json
content-length: 131

{"jsonrpc":"2.0","id":3,"result":{"content":[{"text":"pong","type":"text"}],"isError":false,"structuredContent":{"result":"pong"}}}
```

## 6. Поиск аудитории на localhost

Сравниваю club_id с идентификатором каждой записи через ==. Регистр сохраняется. Если совпадений нет, возвращаю строку «Клуб не найден».

```bash
python3.14 -B -m unittest discover -s tests -v
```

```
test_all_clubs (test_lookup.LookupTests.test_all_clubs) ... ok
test_lookup_is_case_sensitive (test_lookup.LookupTests.test_lookup_is_case_sensitive) ... ok
test_unknown_club (test_lookup.LookupTests.test_unknown_club) ... ok
test_ping (test_ping.PingTests.test_ping) ... ok

----------------------------------------------------------------------
Ran 4 tests in 0.000s

OK
```

### initialize

```bash
curl -sS -i --max-time 15 http://127.0.0.1:8000/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' --data '{"jsonrpc":"2.0","method":"initialize","id":1,"params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"curl","version":"1.0"}}}'
```

```http
HTTP/1.1 200 OK
date: Sun, 20 Dec 2026 14:32:53 GMT
server: uvicorn
content-type: application/json
content-length: 275

{"jsonrpc":"2.0","id":1,"result":{"capabilities":{"prompts":{"listChanged":false},"resources":{"listChanged":false,"subscribe":false},"tools":{"listChanged":false}},"protocolVersion":"2025-11-25","serverInfo":{"name":"Клубное расписание","version":"0.1.0"}}}
```

### notifications/initialized

```bash
curl -sS -i --max-time 15 http://127.0.0.1:8000/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H 'MCP-Protocol-Version: 2025-11-25' --data '{"jsonrpc":"2.0","method":"notifications/initialized"}'
```

```http
HTTP/1.1 202 Accepted
date: Sun, 20 Dec 2026 14:32:53 GMT
server: uvicorn
content-type: application/json
content-length: 0
```

### tools/list

```bash
curl -sS -i --max-time 15 http://127.0.0.1:8000/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H 'MCP-Protocol-Version: 2025-11-25' --data '{"jsonrpc":"2.0","method":"tools/list","id":2}'
```

```http
HTTP/1.1 200 OK
date: Sun, 20 Dec 2026 14:32:53 GMT
server: uvicorn
content-type: application/json
content-length: 767

{"jsonrpc":"2.0","id":2,"result":{"tools":[{"description":"Проверить связь с сервером","inputSchema":{"properties":{},"type":"object","title":"pingArguments"},"name":"ping","outputSchema":{"properties":{"result":{"title":"Result","type":"string"}},"required":["result"],"type":"object","title":"pingOutput"}},{"description":"Найти аудиторию клуба по точному идентификатору","inputSchema":{"properties":{"club_id":{"title":"Club Id","type":"string"}},"required":["club_id"],"type":"object","title":"lookup_club_roomArguments"},"name":"lookup_club_room","outputSchema":{"properties":{"result":{"title":"Result","type":"string"}},"required":["result"],"type":"object","title":"lookup_club_roomOutput"}}]}}
```

### tools/call

```bash
curl -sS -i --max-time 15 http://127.0.0.1:8000/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H 'MCP-Protocol-Version: 2025-11-25' --data '{"jsonrpc":"2.0","method":"tools/call","id":3,"params":{"name":"lookup_club_room","arguments":{"club_id":"orbit"}}}'
```

```http
HTTP/1.1 200 OK
date: Sun, 20 Dec 2026 14:32:53 GMT
server: uvicorn
content-type: application/json
content-length: 135

{"jsonrpc":"2.0","id":3,"result":{"content":[{"text":"Б-204","type":"text"}],"isError":false,"structuredContent":{"result":"Б-204"}}}
```

### tools/call

```bash
curl -sS -i --max-time 15 http://127.0.0.1:8000/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H 'MCP-Protocol-Version: 2025-11-25' --data '{"jsonrpc":"2.0","method":"tools/call","id":4,"params":{"name":"lookup_club_room","arguments":{"club_id":"ORBIT"}}}'
```

```http
HTTP/1.1 200 OK
date: Sun, 20 Dec 2026 14:32:53 GMT
server: uvicorn
content-type: application/json
content-length: 175

{"jsonrpc":"2.0","id":4,"result":{"content":[{"text":"Клуб не найден","type":"text"}],"isError":false,"structuredContent":{"result":"Клуб не найден"}}}
```

## 8. Контейнер на MacBook

Docker Desktop, порт опубликован только на 127.0.0.1. Команды выполнены из starter.

```bash
docker build -t club-server .
```

```bash
docker run --rm -d --name club-server -p 127.0.0.1:8000:8000 club-server
```

```bash
docker ps --filter name=club-server
```

```
CONTAINER ID   IMAGE         COMMAND                  CREATED        STATUS                  PORTS                      NAMES
4988223d39e5   club-server   "python server.py --…"   1 second ago   Up Less than a second   127.0.0.1:8000->8000/tcp   club-server
```

### initialize

```bash
curl -sS -i --max-time 15 http://127.0.0.1:8000/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' --data '{"jsonrpc":"2.0","method":"initialize","id":1,"params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"curl","version":"1.0"}}}'
```

```http
HTTP/1.1 200 OK
date: Sun, 20 Dec 2026 15:13:03 GMT
server: uvicorn
content-type: application/json
content-length: 275

{"jsonrpc":"2.0","id":1,"result":{"capabilities":{"prompts":{"listChanged":false},"resources":{"listChanged":false,"subscribe":false},"tools":{"listChanged":false}},"protocolVersion":"2025-11-25","serverInfo":{"name":"Клубное расписание","version":"0.1.0"}}}
```

### notifications/initialized

```bash
curl -sS -i --max-time 15 http://127.0.0.1:8000/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H 'MCP-Protocol-Version: 2025-11-25' --data '{"jsonrpc":"2.0","method":"notifications/initialized"}'
```

```http
HTTP/1.1 202 Accepted
date: Sun, 20 Dec 2026 15:13:03 GMT
server: uvicorn
content-type: application/json
content-length: 0
```

### tools/list

```bash
curl -sS -i --max-time 15 http://127.0.0.1:8000/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H 'MCP-Protocol-Version: 2025-11-25' --data '{"jsonrpc":"2.0","method":"tools/list","id":2}'
```

```http
HTTP/1.1 200 OK
date: Sun, 20 Dec 2026 15:13:03 GMT
server: uvicorn
content-type: application/json
content-length: 767

{"jsonrpc":"2.0","id":2,"result":{"tools":[{"description":"Проверить связь с сервером","inputSchema":{"properties":{},"type":"object","title":"pingArguments"},"name":"ping","outputSchema":{"properties":{"result":{"title":"Result","type":"string"}},"required":["result"],"type":"object","title":"pingOutput"}},{"description":"Найти аудиторию клуба по точному идентификатору","inputSchema":{"properties":{"club_id":{"title":"Club Id","type":"string"}},"required":["club_id"],"type":"object","title":"lookup_club_roomArguments"},"name":"lookup_club_room","outputSchema":{"properties":{"result":{"title":"Result","type":"string"}},"required":["result"],"type":"object","title":"lookup_club_roomOutput"}}]}}
```

### tools/call

```bash
curl -sS -i --max-time 15 http://127.0.0.1:8000/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H 'MCP-Protocol-Version: 2025-11-25' --data '{"jsonrpc":"2.0","method":"tools/call","id":3,"params":{"name":"lookup_club_room","arguments":{"club_id":"orbit"}}}'
```

```http
HTTP/1.1 200 OK
date: Sun, 20 Dec 2026 15:13:03 GMT
server: uvicorn
content-type: application/json
content-length: 135

{"jsonrpc":"2.0","id":3,"result":{"content":[{"text":"Б-204","type":"text"}],"isError":false,"structuredContent":{"result":"Б-204"}}}
```

## 10. Вопрос ассистенту

Использовал Claude Desktop на MacBook. Контейнер из предыдущего пункта оставил запущенным. Через локальное расширение «Клубное расписание» подключил Claude к серверу. Расширение принимает сообщения по stdio и пересылает их по HTTP на `http://127.0.0.1:8000/mcp`. Исходники расширения лежат в папке `bridge/`.

**Мой вопрос**

> Где встречается клуб с идентификатором orbit?

**Вызов инструмента**

В карточке «Клубное расписание → Lookup club room» Claude передал `club_id` со значением `orbit`. В ответ получил `Б-204`.

Запись из журнала Claude Desktop (`main.log`), которую вывело расширение после ответа сервера

```text
2026-12-20 18:29:25 [info] [UtilityProcess stderr] {"id":4,"name":"lookup_club_room","arguments":{"club_id":"orbit"},"result":{"content":[{"text":"Б-204","type":"text"}],"isError":false,"structuredContent":{"result":"Б-204"}}}
```

**Ответ Claude**

> Клуб orbit встречается в аудитории Б-204.
