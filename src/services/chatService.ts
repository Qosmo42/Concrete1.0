import { requireSupabase, toUserErrorMessage } from '../lib/supabase';
import type {
  ChatStudyMode,
  ConversationRecord,
  MessageRecord,
  SourceCitation,
} from '../types';
import type { Database } from '../types/database.types';

type ConversationRow = Database['public']['Tables']['conversations']['Row'];
type MessageRow = Database['public']['Tables']['messages']['Row'];

function mapConversation(row: ConversationRow): ConversationRecord {
  return {
    conversationId: row.id,
    ownerId: row.user_id,
    title: row.title,
    documentIds: Array.isArray(row.document_ids) ? row.document_ids : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMessage(row: MessageRow): MessageRecord {
  return {
    messageId: row.id,
    conversationId: row.conversation_id,
    ownerId: row.user_id,
    role: row.role,
    content: row.content,
    mode: (row.mode || undefined) as ChatStudyMode | undefined,
    sources: Array.isArray(row.sources) ? (row.sources as unknown as SourceCitation[]) : [],
    grounded: row.grounded,
    isFavourite: row.is_favourite,
    createdAt: row.created_at,
  };
}

export async function listConversations(limit = 50): Promise<ConversationRecord[]> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('conversations')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(limit);

  if (error) throw new Error(toUserErrorMessage(error, 'Unable to load conversations.'));
  return ((data ?? []) as ConversationRow[]).map(mapConversation);
}

export async function renameConversation(conversationId: string, title: string): Promise<ConversationRecord> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('conversations')
    .update({ title: title.trim() })
    .eq('id', conversationId)
    .select('*')
    .single();
  if (error || !data) throw new Error(toUserErrorMessage(error, 'Could not rename conversation.'));
  return mapConversation(data as ConversationRow);
}

export async function getConversationMessages(conversationId: string): Promise<{
  conversation: ConversationRecord;
  messages: MessageRecord[];
}> {
  const supabase = requireSupabase();
  const [convRes, msgRes] = await Promise.all([
    supabase.from('conversations').select('*').eq('id', conversationId).single(),
    supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true })
      .limit(200),
  ]);

  if (convRes.error || !convRes.data) {
    throw new Error(toUserErrorMessage(convRes.error, 'Conversation not found.'));
  }

  return {
    conversation: mapConversation(convRes.data as ConversationRow),
    messages: ((msgRes.data ?? []) as MessageRow[]).map(mapMessage),
  };
}

export async function clearConversationMessages(conversationId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('messages')
    .delete()
    .eq('conversation_id', conversationId);
  if (error) throw new Error(toUserErrorMessage(error, 'Could not clear messages.'));
}

export async function deleteConversation(conversationId: string): Promise<void> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from('conversations')
    .delete()
    .eq('id', conversationId);
  if (error) throw new Error(toUserErrorMessage(error, 'Could not delete conversation.'));
}

export async function toggleMessageFavourite(
  messageId: string,
  isFavourite: boolean
): Promise<MessageRecord> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('messages')
    .update({ is_favourite: isFavourite })
    .eq('id', messageId)
    .select('*')
    .single();
  if (error || !data) throw new Error(toUserErrorMessage(error, 'Could not update favourite.'));
  return mapMessage(data as MessageRow);
}

export async function askDocuments(params: {
  conversationId?: string;
  question: string;
  documentIds: string[];
  mode: ChatStudyMode;
}): Promise<{
  conversationId: string;
  userMessage: MessageRecord;
  assistantMessage: MessageRecord;
}> {
  const supabase = requireSupabase();
  const { data, error } = await supabase.functions.invoke('chat-with-documents', {
    body: {
      conversationId: params.conversationId,
      question: params.question,
      documentIds: params.documentIds,
      mode: params.mode,
    },
  });

  if (error || !data?.assistantMessage) {
    throw new Error(
      toUserErrorMessage(error || data?.error, 'Unable to get an AI response right now.')
    );
  }

  return {
    conversationId: data.conversationId as string,
    userMessage: mapMessage(data.userMessage as MessageRow),
    assistantMessage: mapMessage(data.assistantMessage as MessageRow),
  };
}

export async function countConversations(): Promise<number> {
  const supabase = requireSupabase();
  const { count } = await supabase
    .from('conversations')
    .select('id', { count: 'exact', head: true });
  return count ?? 0;
}

export async function listFavouriteMessages(): Promise<
  Array<MessageRecord & { conversationTitle: string }>
> {
  const supabase = requireSupabase();
  const [msgsRes, convsRes] = await Promise.all([
    supabase
      .from('messages')
      .select('*')
      .eq('is_favourite', true)
      .order('created_at', { ascending: false })
      .limit(100),
    supabase.from('conversations').select('id, title').limit(200),
  ]);

  if (msgsRes.error) throw new Error(toUserErrorMessage(msgsRes.error, 'Unable to load saved responses.'));
  const titleMap = new Map((convsRes.data ?? []).map((c) => [c.id as string, c.title as string]));
  return ((msgsRes.data ?? []) as MessageRow[]).map((row) => ({
    ...mapMessage(row),
    conversationTitle: titleMap.get(row.conversation_id) || 'Conversation',
  }));
}
