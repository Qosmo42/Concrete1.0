import React, { useMemo, useState } from "react";
import { MessageSquare, Search, Send, UserRound } from "lucide-react";
import { UserProfileLink } from "../common/UserProfileLink";
import { MansaBackButton } from "../common/MansaBackButton";

const formatMessageTime = (value?: string) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(date);
};
const messageDayLabel = (value?: string) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diff = Math.round((start - day) / 86400000);
  if (diff === 0) return "Aujourd’hui";
  if (diff === 1) return "Hier";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
};

export interface SupportInboxMessage {
  id: string;
  sender: "member" | "creator";
  text: string;
  time: string;
}

export interface SupportInboxConversation {
  id: string;
  companyId: string;
  memberUid?: string;
  memberName: string;
  memberEmail: string;
  messages: SupportInboxMessage[];
}

interface SupportInboxViewProps {
  mode: "creator" | "member" | "personal";
  companyName?: string;
  conversations: SupportInboxConversation[];
  selectedConversationId: string | null;
  onSelectConversation: (conversationId: string | null) => void;
  onSendMessage: (conversation: SupportInboxConversation, text: string) => void;
  mobileConversationOpen?: boolean;
  onBack?: () => void;
  headerAction?: React.ReactNode;
  settingsContent?: React.ReactNode;
  safeArea?: boolean;
}

export const SupportInboxView: React.FC<SupportInboxViewProps> = ({
  mode,
  companyName,
  conversations,
  selectedConversationId,
  onSelectConversation,
  onSendMessage,
  mobileConversationOpen,
  onBack,
  headerAction,
  settingsContent,
  safeArea = false,
}) => {
  const [reply, setReply] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortOrder, setSortOrder] = useState<"recent" | "oldest">("recent");
  const isMember = mode === "member";
  const isPersonal = mode === "personal";
  const visibleConversations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return conversations
      .filter(
        (conversation) =>
          !query ||
          `${conversation.memberName} ${conversation.memberEmail} ${conversation.messages[conversation.messages.length - 1]?.text || ""}`
            .toLowerCase()
            .includes(query),
      )
      .sort((a, b) => {
        const aLast = a.messages[a.messages.length - 1]?.id || "";
        const bLast = b.messages[b.messages.length - 1]?.id || "";
        return sortOrder === "recent"
          ? bLast.localeCompare(aLast)
          : aLast.localeCompare(bLast);
      });
  }, [conversations, searchQuery, sortOrder]);
  const selectedConversation =
    visibleConversations.find((conversation) => conversation.id === selectedConversationId) || null;
  const isConversationOpenOnMobile =
    mobileConversationOpen ?? Boolean(selectedConversation);
  const heightClass = visibleConversations.length > 0 ? "h-[calc(100dvh-140px)] min-h-0" : "";
  const safeAreaClass = safeArea ? "mansa-keyboard-scroll mansa-safe-bottom" : "";
  const heading = isPersonal ? "Assistance" : "Chats de support";
  const subtitle = isPersonal
    ? "Vos demandes d’assistance"
    : `Assistance de ${companyName || "votre entreprise"}`;

  const handleSend = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = reply.trim();
    if (!selectedConversation || !text) return;
    onSendMessage(selectedConversation, text);
    setReply("");
  };

  return (
    <div
      className={`mansa-support-inbox ${safeAreaClass} flex w-full ${heightClass} flex-col bg-[#050505] px-4 animate-in fade-in duration-200`}
    >
      <header className="flex shrink-0 items-center justify-between border-b border-[#222429] bg-[#050505] px-0 py-3">
        <div className="flex items-center gap-3">
          {onBack && <MansaBackButton onBack={onBack} ariaLabel="Retour" />}
          <div>
            <h1 className="text-sm font-bold text-white">{heading}</h1>
            <p className="text-[11px] text-zinc-500">{subtitle}</p>
          </div>
        </div>
        {headerAction}
      </header>
      {settingsContent}
      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[300px_1fr]">
        <aside
          className={`min-h-0 border-b border-white/10 lg:border-b-0 lg:border-r ${isConversationOpenOnMobile ? "hidden lg:block" : "block"}`}
        >
          <div className="space-y-2 border-b border-white/10 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500" />
              <input
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Rechercher…"
                className="w-full rounded-2xl border border-[#222429] bg-[#111214] py-2.5 pl-9 pr-3 text-base text-white outline-none focus:border-[#00C805]"
              />
            </div>
            <select
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value as "recent" | "oldest")}
              className="rounded-2xl border border-[#222429] bg-[#111214] px-2.5 py-2 text-base text-zinc-300 outline-none"
              aria-label="Trier les conversations"
            >
              <option value="recent">Dernière activité</option>
              <option value="oldest">Plus ancienne</option>
            </select>
          </div>
          <div className="max-h-56 overflow-y-auto lg:max-h-none">
            {visibleConversations.length === 0 ? (
              <div className="p-5 text-xs leading-relaxed text-zinc-500">
                {isPersonal
                  ? "Vos demandes d’assistance apparaîtront ici."
                  : "Les demandes des membres apparaîtront ici."}
              </div>
            ) : (
              visibleConversations.map((conversation) => {
                const last = conversation.messages[conversation.messages.length - 1];
                const isSelected = selectedConversationId === conversation.id;
                return (
                  <div
                    key={conversation.id}
                    className={`border-b border-white/[0.06] p-4 ${isSelected ? "bg-white/[0.06]" : "hover:bg-white/[0.03]"}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      {isMember ? (
                        <span className="truncate text-xs font-semibold text-white">{companyName}</span>
                      ) : (
                        <UserProfileLink
                          userId={conversation.memberUid}
                          className="truncate text-xs font-semibold text-white"
                        >
                          {conversation.memberName}
                        </UserProfileLink>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onSelectConversation(conversation.id);
                          setReply("");
                        }}
                        className="rounded p-1 text-zinc-400 hover:text-white"
                        aria-label="Ouvrir la conversation"
                      >
                        <MessageSquare className="size-4" />
                      </button>
                    </div>
                    <div className="truncate text-[11px] text-zinc-500">
                      {isMember ? "Assistance officielle" : conversation.memberEmail}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectConversation(conversation.id);
                        setReply("");
                      }}
                      className="mt-1 block w-full truncate text-left text-[11px] text-zinc-400"
                    >
                      {last?.text || "Nouvelle conversation"}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>
        <main
          className={`min-h-0 flex-1 flex-col ${isConversationOpenOnMobile ? "flex" : "hidden lg:flex"}`}
        >
          {!selectedConversation ? (
            <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-zinc-500">
              Sélectionnez une conversation pour consulter le chat.
            </div>
          ) : (
            <>
              <div className="flex shrink-0 items-center gap-3 border-b border-white/10 px-4 py-3 sm:px-5">
                <MansaBackButton
                  onBack={() => onSelectConversation(null)}
                  ariaLabel="Retour à la liste"
                  className="lg:hidden"
                />

                <div>
                  {isMember ? (
                    <div className="text-sm font-semibold text-white">{companyName}</div>
                  ) : (
                    <UserProfileLink
                      userId={selectedConversation.memberUid}
                      className="text-sm font-semibold text-white"
                    >
                      {selectedConversation.memberName}
                    </UserProfileLink>
                  )}
                  <div className="text-[11px] text-zinc-500">
                    {isMember ? "Assistance officielle" : selectedConversation.memberEmail}
                  </div>
                </div>
              </div>
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
                {selectedConversation.messages.map((item, index) => {
                  const isOutgoing = isMember
                    ? item.sender === "member"
                    : item.sender === "creator";
                  const previous = selectedConversation.messages[index - 1];
                  return (
                    <React.Fragment key={item.id}>
                      {(!previous || messageDayLabel(previous.time) !== messageDayLabel(item.time)) && <div className="py-2 text-center text-[10px] font-medium text-zinc-500">{messageDayLabel(item.time)}</div>}
                    <div
                      key={`${item.id}-bubble`}
                      className={`flex ${isOutgoing ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${isOutgoing ? "bg-[#00C805] text-black" : "bg-[#111214] text-zinc-200"}`}
                      >
                        <div>{item.text}</div>
                        <div
                          className={`mt-1 text-[10px] ${isOutgoing ? "text-black/60" : "text-zinc-500"}`}
                        >
                          {formatMessageTime(item.time)}
                        </div>
                      </div>
                    </div>
                    </React.Fragment>
                  );
                })}
              </div>
              <form
                onSubmit={handleSend}
                className={`flex shrink-0 gap-2 border-t border-white/10 p-3 sm:p-4 ${safeArea ? "mansa-safe-bottom" : ""}`}
              >
                <textarea
                  value={reply}
                  onChange={(event) => setReply(event.target.value)}
                  rows={2}
                  placeholder="Écrire un message…"
                  enterKeyHint="send"
                  className="min-w-0 flex-1 resize-none rounded-xl border border-[#222429] bg-[#111214] p-3 text-base text-white outline-none focus:border-[#00C805]"
                  aria-label="Écrire un message"
                />
                <button
                  type="submit"
                  disabled={!reply.trim()}
                  aria-label="Envoyer"
                  className="ui-btn-primary self-end px-4 py-2.5 text-xs disabled:opacity-50"
                >
                  <Send className="size-3.5" />
                </button>
              </form>
            </>
          )}
        </main>
      </div>
    </div>
  );
};
