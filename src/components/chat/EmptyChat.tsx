export default function EmptyChat() {
  return (
    <div className="empty-chat">
      <div className="empty-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M12 3a7 7 0 0 0-4.6 12.26L6 21l3.78-1.96A7 7 0 1 0 12 3Z" />
          <path d="M9 11h6M12 8v6" />
        </svg>
      </div>
      <h1>How can I help you today?</h1>
    </div>
  );
}
