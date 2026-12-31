"use client";

import { useChat } from "@/src/hooks/useChat";
import ChatInput from "./ChatInput";
import ChatMessageList from "./ChatMessageList";

export default function ChatWindow() {
  const { messages, isLoading, error, sendMessage, cancel } = useChat();

  return (
    <main className="chat-window">
      <section className="conversation" aria-label="Conversation">
        <ChatMessageList messages={messages} />
      </section>
      <ChatInput
        onSend={sendMessage}
        onCancel={cancel}
        isLoading={isLoading}
        error={error}
      />
    </main>
  );
}
