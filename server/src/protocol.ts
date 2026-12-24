import { z } from 'zod';

const InterestSchema = z.string().trim().min(1).max(32);

export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('identify'),
    nickname: z.string().trim().min(1).max(28).optional(),
    country: z.string().trim().min(2).max(40).optional(),
    flag: z.string().trim().min(1).max(8).optional(),
    avatarKey: z.enum(['avatar1', 'avatar2', 'avatar3', 'avatar4']).optional(),
  }),
  z.object({
    type: z.literal('join_queue'),
    mode: z.enum(['voice', 'chat']),
    language: z.string().trim().min(2).max(40).default('Global (English)'),
    interests: z.array(InterestSchema).max(5).default([]),
    hideIpRelay: z.boolean().default(true),
  }),
  z.object({
    type: z.literal('leave_queue'),
  }),
  z.object({
    type: z.literal('next_stranger'),
    mode: z.enum(['voice', 'chat']),
    language: z.string().trim().min(2).max(40).default('Global (English)'),
    interests: z.array(InterestSchema).max(5).default([]),
    hideIpRelay: z.boolean().default(true),
  }),
  z.object({
    type: z.literal('chat_message'),
    roomId: z.string().min(6).max(64),
    clientMsgId: z.string().min(2).max(64),
    text: z.string().trim().max(1000).optional(),
    imageUrl: z
      .string()
      .max(85_000)
      .refine(
        (val) => val.startsWith('data:image/') || val.startsWith('/'),
        'Invalid image payload'
      )
      .optional(),
  }),
  z.object({
    type: z.literal('typing'),
    roomId: z.string().min(6).max(64),
    isTyping: z.boolean(),
  }),
  z.object({
    type: z.literal('chat_read'),
    roomId: z.string().min(6).max(64),
    messageId: z.string().min(2).max(64),
  }),
  z.object({
    type: z.literal('call_upgrade'),
    roomId: z.string().min(6).max(64),
    action: z.enum(['request', 'accept', 'decline']),
  }),
  z.object({
    type: z.literal('rtc_offer'),
    roomId: z.string().min(6).max(64),
    sdp: z.string().min(10).max(20_000),
  }),
  z.object({
    type: z.literal('rtc_answer'),
    roomId: z.string().min(6).max(64),
    sdp: z.string().min(10).max(20_000),
  }),
  z.object({
    type: z.literal('rtc_ice'),
    roomId: z.string().min(6).max(64),
    candidate: z.object({
      candidate: z.string().max(2000),
      sdpMid: z.string().max(64).nullable().optional(),
      sdpMLineIndex: z.number().int().min(0).max(32).nullable().optional(),
      usernameFragment: z.string().max(128).nullable().optional(),
    }),
  }),
  z.object({
    type: z.literal('friend_action'),
    roomId: z.string().min(6).max(64),
    action: z.enum(['request', 'accept', 'decline']),
  }),
  z.object({
    type: z.literal('report_user'),
    roomId: z.string().min(6).max(64),
    reason: z.string().trim().min(3).max(160),
  }),
  z.object({
    type: z.literal('end_session'),
    roomId: z.string().min(6).max(64),
  }),
  z.object({
    type: z.literal('ping'),
  }),
]);

export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export interface PeerPublicProfile {
  id: string;
  name: string;
  country: string;
  flag: string;
  avatarKey: 'avatar1' | 'avatar2' | 'avatar3' | 'avatar4';
  interests: string[];
  trustScore: number;
}
