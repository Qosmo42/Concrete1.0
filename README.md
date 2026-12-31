# Local Mind

A responsive React and TypeScript AI chat interface built with Next.js.

## Installation

```bash
npm install
```

Create a local environment file:

```bash
cp .env.example .env.local
```

The default chat endpoint is `https://localhost:7147/api/chat/stream`. Override it with `NEXT_PUBLIC_CHAT_STREAM_URL` in `.env.local`.

## Run

```bash
npm run dev
```

Open `http://localhost:3000`.

## Build

```bash
npm run build
npm start
```

## Request format

The UI assumes the API accepts a JSON POST body with this shape:

```json
{
  "message": "Hello"
}
```

Change the assumed format in `src/types/chat.ts`, `src/services/chatService.ts`, or `src/hooks/useChat.ts` if the backend contract differs.

## ASP.NET Core CORS

Configure CORS in `Program.cs` for the Next.js origin:

```csharp
builder.Services.AddCors(options =>
{
    options.AddPolicy("LocalMind", policy =>
        policy.WithOrigins("http://localhost:3000")
              .AllowAnyHeader()
              .AllowAnyMethod());
});

var app = builder.Build();

app.UseCors("LocalMind");
app.MapControllers();

app.Run();
```

For streamed responses, use `Response.Headers.ContentType = "text/event-stream"` and write SSE frames such as:

```text
event: message
data: {"text":"Int"}

event: done
data: {}
```
