"use client";

import { useCallback, useRef, useState } from "react";
import { streamChat } from "@/src/services/chatService";
import type { ChatMessage } from "@/src/types/chat";

function createId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const sendMessage = useCallback(async (text: string) => {
    const content = text.trim();
    if (!content || abortRef.current) return;

    setError(null);

    const userId = createId();
    const assistantId = createId();
    const userMessage: ChatMessage = { id: userId, role: "user", content };
    const assistantMessage: ChatMessage = { id: assistantId, role: "assistant", content: "", isStreaming: true };

    setMessages((current) => [...current, userMessage, assistantMessage]);
    setIsLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    const updateAssistant = (update: Partial<ChatMessage>) => {
      setMessages((current) =>
        current.map((message) =>
          message.id === assistantId ? { ...message, ...update } : message,
        ),
      );
    };

    try {
      await streamChat(
        { message: content },
        {
          onText: (chunk) =>
            setMessages((current) =>
              current.map((message) =>
                message.id === assistantId
                  ? { ...message, content: message.content + chunk }
                  : message,
              ),
            ),
        },
        controller.signal,
      );
      updateAssistant({ isStreaming: false });
    } catch (caughtError) {
      if (controller.signal.aborted) {
        updateAssistant({ isStreaming: false });
        setError("Response cancelled.");
      } else {
        const message =
          caughtError instanceof Error
            ? caughtError.message
            : "Something went wrong. Please try again.";
        setError(message);
        updateAssistant({ content: message, isStreaming: false, isError: true });
      }
    } finally {
      abortRef.current = null;
      setIsLoading(false);
    }
  }, []);

  return { messages, isLoading, error, sendMessage, cancel };
}
