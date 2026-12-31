import LoadingIndicator from "@/src/components/common/LoadingIndicator";
import type { ChatMessage as ChatMessageType } from "@/src/types/chat";

interface ChatMessageProps {
  message: ChatMessageType;
}

export default function ChatMessage({ message }: ChatMessageProps) {
  const isUser = message.role === "user";
  const showLoading = message.isStreaming && message.content.length === 0;

  return (
    <div className={`message-row ${isUser ? "message-row-user" : "message-row-ai"}`}>
      {!isUser && (
        <div className="assistant-avatar" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M12 3a7 7 0 0 0-4.6 12.26L6 21l3.78-1.96A7 7 0 1 0 12 3Z" />
            <path d="M9 11h6M12 8v6" />
          </svg>
        </div>
      )}
      <div
        className={`message-bubble ${isUser ? "message-user" : "message-ai"} ${
          message.isError ? "message-error" : ""
        }`}
      >
        {showLoading ? <LoadingIndicator /> : message.content}
      </div>
    </div>
  );
}
