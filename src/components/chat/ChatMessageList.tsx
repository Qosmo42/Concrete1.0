"use client";

import { useEffect, useRef } from "react";
import ChatMessage from "./ChatMessage";
import EmptyChat from "./EmptyChat";
import type { ChatMessage as ChatMessageType } from "@/src/types/chat";

interface ChatMessageListProps {
  messages: ChatMessageType[];
}

export default function ChatMessageList({ messages }: ChatMessageListProps) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  if (messages.length === 0) return <EmptyChat />;

  return (
    <div className="message-list" role="log" aria-live="polite" aria-relevant="text additions">
      {messages.map((message) => (
        <ChatMessage key={message.id} message={message} />
      ))}
      <div ref={endRef} />
    </div>
  );
}
