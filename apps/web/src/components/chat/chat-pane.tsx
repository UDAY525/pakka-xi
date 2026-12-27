'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import {
  Flag,
  Pencil,
  Pin,
  Reply,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatISTTimeOnly,
  WS_EVENTS,
  type ChatMessageDto,
  type ReactionSummaryDto,
} from '@pakkaxi/shared';
import { useCurrentUser } from '@/components/providers';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';

const QUICK_EMOJIS = ['🔥', '😂', '👏', '❤️', '😬'];

interface Props {
  channelId: string;
  canPin?: boolean;
  title?: string;
}

export function ChatPane({ channelId, canPin = false, title }: Props) {
  const queryClient = useQueryClient();
  const { data: authData } = useCurrentUser();
  const user = authData?.user ?? null;

  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessageDto | null>(null);
  const [editing, setEditing] = useState<ChatMessageDto | null>(null);
  const [onlineCount, setOnlineCount] = useState(0);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { data: initialData, isLoading } = useQuery<{
    nextCursor: string | null;
    items: ChatMessageDto[];
  }>({
    queryKey: ['chat-messages', channelId],
    queryFn: () => apiFetch(`/channels/${channelId}/messages?limit=30`),
    enabled: Boolean(channelId),
  });

  const { data: pinnedData } = useQuery<{ items: ChatMessageDto[] }>({
    queryKey: ['chat-pinned', channelId],
    queryFn: () => apiFetch(`/channels/${channelId}/pinned`),
    enabled: Boolean(channelId),
  });

  useEffect(() => {
    if (initialData) {
      setMessages(initialData.items);
      setNextCursor(initialData.nextCursor);
    }
  }, [initialData]);

  // Connect Socket.IO for live updates (gracefully falls back to REST if WS unavailable)
  useEffect(() => {
    if (!channelId) return;
    const wsUrl = process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:4000';
    const socket = io(wsUrl, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit(WS_EVENTS.CHANNEL_JOIN, { channelId });
    });

    socket.on(WS_EVENTS.CHAT_MESSAGE, (msg: ChatMessageDto) => {
      if (msg.channelId !== channelId) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    });

    socket.on(WS_EVENTS.CHAT_UPDATED, (msg: ChatMessageDto) => {
      if (msg.channelId !== channelId) return;
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
      queryClient.invalidateQueries({ queryKey: ['chat-pinned', channelId] });
    });

    socket.on(WS_EVENTS.CHAT_DELETED, (payload: { channelId: string; messageId: string }) => {
      if (payload.channelId !== channelId) return;
      setMessages((prev) => prev.filter((m) => m.id !== payload.messageId));
    });

    socket.on(
      WS_EVENTS.CHAT_REACTION,
      (payload: { channelId: string; messageId: string; reactions: ReactionSummaryDto[] }) => {
        if (payload.channelId !== channelId) return;
        setMessages((prev) =>
          prev.map((m) => (m.id === payload.messageId ? { ...m, reactions: payload.reactions } : m)),
        );
      },
    );

    socket.on(WS_EVENTS.PRESENCE_UPDATE, (payload: { channelId: string; onlineCount: number }) => {
      if (payload.channelId === channelId) setOnlineCount(payload.onlineCount);
    });

    socket.on(WS_EVENTS.CHAT_TYPING, (payload: { channelId: string; username: string; isTyping: boolean }) => {
      if (payload.channelId !== channelId) return;
      if (payload.isTyping && payload.username !== user?.username) {
        setTypingUser(payload.username);
        if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
        typingTimerRef.current = setTimeout(() => setTypingUser(null), 2500);
      } else if (!payload.isTyping) {
        setTypingUser(null);
      }
    });

    return () => {
      socket.emit(WS_EVENTS.CHANNEL_LEAVE, { channelId });
      socket.disconnect();
      socketRef.current = null;
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, [channelId, user?.username, queryClient]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  async function loadOlder() {
    if (!nextCursor) return;
    const res = await apiFetch<{ nextCursor: string | null; items: ChatMessageDto[] }>(
      `/channels/${channelId}/messages?cursor=${encodeURIComponent(nextCursor)}&limit=30`,
    );
    setMessages((prev) => [...res.items, ...prev]);
    setNextCursor(res.nextCursor);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !user) return;
    setError(null);
    setSending(true);
    try {
      if (editing) {
        const res = await apiFetch<{ message: ChatMessageDto }>(`/messages/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ body: text }),
        });
        setMessages((prev) => prev.map((m) => (m.id === editing.id ? res.message : m)));
        setEditing(null);
      } else {
        const clientMsgId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        const res = await apiFetch<{ message: ChatMessageDto }>(`/channels/${channelId}/messages`, {
          method: 'POST',
          body: JSON.stringify({
            body: text,
            clientMsgId,
            replyToId: replyTo?.id ?? null,
          }),
        });
        setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
        setReplyTo(null);
      }
      setDraft('');
      socketRef.current?.emit(WS_EVENTS.CHAT_TYPING, { channelId, isTyping: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message failed');
    } finally {
      setSending(false);
    }
  }

  async function toggleReaction(messageId: string, emoji: string) {
    if (!user) return;
    const res = await apiFetch<{ reactions: ReactionSummaryDto[] }>(`/messages/${messageId}/reactions`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    });
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions: res.reactions } : m)));
  }

  async function handleDelete(messageId: string) {
    await apiFetch(`/messages/${messageId}`, { method: 'DELETE' });
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
  }

  async function handlePin(messageId: string) {
    const res = await apiFetch<{ message: ChatMessageDto }>(`/messages/${messageId}/pin`, { method: 'POST' });
    setMessages((prev) => prev.map((m) => (m.id === messageId ? res.message : m)));
    queryClient.invalidateQueries({ queryKey: ['chat-pinned', channelId] });
  }

  async function handleReport(messageId: string) {
    if (!user) return;
    await apiFetch('/reports', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'MESSAGE', targetId: messageId, reason: 'Inappropriate chat message' }),
    });
    setError('Reported to moderators.');
    setTimeout(() => setError(null), 2000);
  }

  const pinned = pinnedData?.items ?? [];

  return (
    <div className="rounded-2xl border border-border bg-surface flex flex-col overflow-hidden h-[540px]">
      {/* Header */}
      <div className="px-4 py-3 border-b border-border flex items-center justify-between bg-surface-muted/40">
        <div className="min-w-0">
          <h3 className="font-display font-semibold text-sm truncate">{title ?? 'Live Chat'}</h3>
          <p className="text-[11px] text-muted">
            {typingUser ? `@${typingUser} is typing...` : onlineCount > 0 ? `${onlineCount} online` : 'Real-time thread'}
          </p>
        </div>
      </div>

      {/* Pinned Strip */}
      {pinned.length > 0 && (
        <div className="px-4 py-2 border-b border-border/70 bg-accent/10 flex items-center gap-2 text-xs">
          <Pin className="h-3.5 w-3.5 text-accent shrink-0" />
          <span className="truncate font-medium">
            {pinned[0]!.sender.displayName}: {pinned[0]!.body}
          </span>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {nextCursor && (
          <div className="text-center">
            <button onClick={loadOlder} className="text-xs text-accent hover:underline">
              Load older messages
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="text-xs text-muted text-center py-6">Loading chat...</div>
        ) : messages.length === 0 ? (
          <div className="text-xs text-muted text-center py-10">No messages yet. Start the banter!</div>
        ) : (
          messages.map((m) => {
            const mine = Boolean(user && m.sender.id === user.id);
            return (
              <div key={m.id} className={cn('flex flex-col gap-1', mine ? 'items-end' : 'items-start')}>
                <div
                  className={cn(
                    'group max-w-[85%] rounded-2xl px-3.5 py-2.5 border text-sm space-y-1',
                    mine
                      ? 'bg-accent/15 border-accent/30 text-fg'
                      : 'bg-surface-muted/70 border-border text-fg',
                  )}
                >
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="font-semibold" style={{ color: m.sender.favouriteTeamColor || undefined }}>
                      {m.sender.displayName}
                    </span>
                    <span className="text-muted">@{m.sender.username}</span>
                    {m.isPinned && <Pin className="h-3 w-3 text-accent" />}
                  </div>

                  {m.replyTo && (
                    <div className="rounded-md bg-bg/60 border-l-2 border-accent px-2 py-1 text-[11px] text-muted truncate">
                      <strong>{m.replyTo.senderDisplayName}:</strong> {m.replyTo.body}
                    </div>
                  )}

                  <p className="text-xs leading-relaxed whitespace-pre-wrap break-words">{m.body}</p>

                  <div className="flex items-center justify-between gap-3 pt-0.5 text-[10px] text-muted">
                    <span>
                      {formatISTTimeOnly(m.createdAt)} {m.editedAt ? '· edited' : ''}
                    </span>
                    {user && (
                      <div className="flex items-center gap-1.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                        {QUICK_EMOJIS.slice(0, 3).map((em) => (
                          <button
                            key={em}
                            onClick={() => toggleReaction(m.id, em)}
                            className="hover:scale-110 transition-transform"
                            title={`React ${em}`}
                          >
                            {em}
                          </button>
                        ))}
                        <button onClick={() => setReplyTo(m)} title="Reply" className="hover:text-fg">
                          <Reply className="h-3 w-3" />
                        </button>
                        {mine && (
                          <button
                            onClick={() => {
                              setEditing(m);
                              setDraft(m.body);
                            }}
                            title="Edit"
                            className="hover:text-fg"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        )}
                        {(mine || canPin) && (
                          <button onClick={() => handleDelete(m.id)} title="Delete" className="hover:text-red-400">
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                        {canPin && (
                          <button onClick={() => handlePin(m.id)} title="Toggle pin" className="hover:text-accent">
                            <Pin className="h-3 w-3" />
                          </button>
                        )}
                        {!mine && (
                          <button onClick={() => handleReport(m.id)} title="Report" className="hover:text-amber-400">
                            <Flag className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {m.reactions.length > 0 && (
                  <div className="flex flex-wrap gap-1 px-1">
                    {m.reactions.map((r) => (
                      <button
                        key={r.emoji}
                        onClick={() => toggleReaction(m.id, r.emoji)}
                        className={cn(
                          'rounded-full border px-2 py-0.5 text-[11px] flex items-center gap-1',
                          r.reactedByMe ? 'border-accent/50 bg-accent/15' : 'border-border bg-surface',
                        )}
                      >
                        <span>{r.emoji}</span>
                        <span>{r.count}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form onSubmit={handleSubmit} className="border-t border-border p-3 space-y-2 bg-surface-muted/30">
        {(replyTo || editing) && (
          <div className="flex items-center justify-between text-[11px] bg-bg px-2.5 py-1.5 rounded-lg border border-border">
            <span className="truncate text-muted">
              {editing ? `Editing message` : `Replying to ${replyTo!.sender.displayName}: ${replyTo!.body}`}
            </span>
            <button
              type="button"
              onClick={() => {
                setReplyTo(null);
                setEditing(null);
                setDraft('');
              }}
            >
              <X className="h-3.5 w-3.5 text-muted" />
            </button>
          </div>
        )}
        {error && <p className="text-[11px] text-amber-400">{error}</p>}
        <div className="flex items-center gap-2">
          <input
            disabled={!user || sending}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              socketRef.current?.emit(WS_EVENTS.CHAT_TYPING, { channelId, isTyping: true });
            }}
            placeholder={user ? 'Type a message... (@mention friends)' : 'Sign in to join the chat'}
            className="flex-1 rounded-lg border border-border bg-bg px-3 py-2 text-sm focus:outline-none focus:border-accent disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!user || !draft.trim() || sending}
            className="h-9 w-9 rounded-lg bg-accent text-accent-fg flex items-center justify-center disabled:opacity-40"
            aria-label="Send message"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
