"use client";

import Header from "@/src/components/common/Header";
import ChatWindow from "@/src/components/chat/ChatWindow";

export default function App() {
  return (
    <div className="app-shell">
      <Header />
      <ChatWindow />
    </div>
  );
}
