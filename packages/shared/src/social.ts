import { z } from 'zod';

export const WS_EVENTS = {
  CHANNEL_JOIN: 'channel:join',
  CHANNEL_LEAVE: 'channel:leave',
  CHAT_SEND: 'chat:send',
  CHAT_EDIT: 'chat:edit',
  CHAT_DELETE: 'chat:delete',
  CHAT_REACT: 'chat:react',
  CHAT_TYPING: 'chat:typing',
  CHAT_MESSAGE: 'chat:message',
  CHAT_UPDATED: 'chat:updated',
  CHAT_DELETED: 'chat:deleted',
  CHAT_REACTION: 'chat:reaction',
  PRESENCE_UPDATE: 'presence:update',
  NOTIFICATION_NEW: 'notification:new',
} as const;

export const createPostSchema = z.object({
  content: z.string().trim().min(1, 'Post cannot be empty').max(1000),
  roomId: z.string().uuid().optional().nullable(),
  matchId: z.string().uuid().optional().nullable(),
  imageUrl: z.string().url().optional().or(z.literal('')),
  poll: z
    .object({
      question: z.string().trim().min(3).max(200),
      options: z.array(z.string().trim().min(1).max(80)).min(2).max(6),
    })
    .optional()
    .nullable(),
});

export const createCommentSchema = z.object({
  content: z.string().trim().min(1).max(500),
  parentId: z.string().uuid().optional().nullable(),
});

export const toggleReactionSchema = z.object({
  emoji: z.string().trim().min(1).max(16),
});

export const votePollSchema = z.object({
  optionId: z.string().uuid(),
});

export const sendMessageSchema = z.object({
  channelId: z.string().uuid().optional(),
  clientMsgId: z.string().trim().min(4).max(80).optional(),
  body: z.string().trim().min(1).max(2000),
  replyToId: z.string().uuid().optional().nullable(),
  imageUrl: z.string().url().optional().or(z.literal('')),
});

export const editMessageSchema = z.object({
  body: z.string().trim().min(1).max(2000),
});

export const updateNotificationPrefsSchema = z.object({
  notifyMatchStart: z.boolean().optional(),
  notifyDeadlines: z.boolean().optional(),
  notifyPlayingXI: z.boolean().optional(),
  notifyIneligible: z.boolean().optional(),
  notifySettlement: z.boolean().optional(),
  notifyRankChange: z.boolean().optional(),
  notifyAchievements: z.boolean().optional(),
  notifySocial: z.boolean().optional(),
});

export const resolveReportSchema = z.object({
  status: z.enum(['REVIEWING', 'RESOLVED', 'DISMISSED']),
  note: z.string().trim().max(300).optional(),
});

export const moderateRoomMemberSchema = z.object({
  action: z.enum(['MUTE_1H', 'MUTE_24H', 'UNMUTE', 'BAN', 'UNBAN']),
});

export type CreatePostInput = z.infer<typeof createPostSchema>;
export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type ToggleReactionInput = z.infer<typeof toggleReactionSchema>;
export type VotePollInput = z.infer<typeof votePollSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type EditMessageInput = z.infer<typeof editMessageSchema>;
export type UpdateNotificationPrefsInput = z.infer<typeof updateNotificationPrefsSchema>;
export type ResolveReportInput = z.infer<typeof resolveReportSchema>;
export type ModerateRoomMemberInput = z.infer<typeof moderateRoomMemberSchema>;

export function extractHashtags(text: string): string[] {
  const matches = text.match(/#([a-zA-Z0-9_]{2,32})/g) ?? [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase()))).slice(0, 10);
}

export function extractMentions(text: string): string[] {
  const matches = text.match(/@([a-zA-Z0-9_]{3,24})/g) ?? [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase()))).slice(0, 10);
}

export interface ReactionSummaryDto {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

export interface PollDto {
  id: string;
  question: string;
  totalVotes: number;
  myOptionId: string | null;
  options: Array<{
    id: string;
    label: string;
    votes: number;
    percentage: number;
  }>;
}

export interface PostCommentDto {
  id: string;
  postId: string;
  parentId: string | null;
  content: string;
  createdAt: string;
  author: {
    id: string;
    username: string;
    displayName: string;
    favouriteTeamCode: string | null;
  };
  replies: PostCommentDto[];
}

export interface PostDto {
  id: string;
  content: string;
  visibility: 'PUBLIC' | 'ROOM';
  hashtags: string[];
  mentions: string[];
  imageUrl: string | null;
  createdAt: string;
  author: {
    id: string;
    username: string;
    displayName: string;
    favouriteTeamCode: string | null;
    favouriteTeamColor: string | null;
  };
  room: { id: string; slug: string; name: string; visibility: 'PUBLIC' | 'PRIVATE' } | null;
  match: { id: string; title: string; matchNumber: number } | null;
  poll: PollDto | null;
  reactions: ReactionSummaryDto[];
  commentCount: number;
  canDelete: boolean;
}

export interface ChatMessageDto {
  id: string;
  channelId: string;
  clientMsgId: string | null;
  body: string;
  mentions: string[];
  isPinned: boolean;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  imageUrl: string | null;
  sender: {
    id: string;
    username: string;
    displayName: string;
    favouriteTeamCode: string | null;
    favouriteTeamColor: string | null;
  };
  replyTo: {
    id: string;
    body: string;
    senderDisplayName: string;
  } | null;
  reactions: ReactionSummaryDto[];
}

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string;
  linkUrl: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPrefsDto {
  notifyMatchStart: boolean;
  notifyDeadlines: boolean;
  notifyPlayingXI: boolean;
  notifyIneligible: boolean;
  notifySettlement: boolean;
  notifyRankChange: boolean;
  notifyAchievements: boolean;
  notifySocial: boolean;
}
