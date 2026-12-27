'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart2, Flag, MessageCircle, Plus, Send, Trash2 } from 'lucide-react';
import { formatIST, type PollDto, type PostCommentDto, type PostDto } from '@pakkaxi/shared';
import { useCurrentUser } from '@/components/providers';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';

const POST_EMOJIS = ['🔥', '😂', '👏', '💯'];

interface Props {
  tab: 'community' | 'following' | 'room' | 'match';
  roomId?: string;
  matchId?: string;
}

export function FeedSection({ tab, roomId, matchId }: Props) {
  const queryClient = useQueryClient();
  const { data: authData } = useCurrentUser();
  const user = authData?.user ?? null;

  const [content, setContent] = useState('');
  const [showPoll, setShowPoll] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [openCommentsId, setOpenCommentsId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const queryKey = ['feed', tab, roomId ?? '', matchId ?? ''];
  const params = new URLSearchParams({ tab });
  if (roomId) params.set('roomId', roomId);
  if (matchId) params.set('matchId', matchId);

  const { data, isLoading, error } = useQuery<{ items: PostDto[]; nextCursor: string | null }>({
    queryKey,
    queryFn: () => apiFetch(`/feed?${params.toString()}`),
    enabled: tab !== 'following' || Boolean(user),
  });

  const { data: commentsData } = useQuery<{ items: PostCommentDto[] }>({
    queryKey: ['post-comments', openCommentsId],
    queryFn: () => apiFetch(`/posts/${openCommentsId}/comments`),
    enabled: Boolean(openCommentsId),
  });

  async function handleCreatePost(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !content.trim()) return;
    setPosting(true);
    setFeedback(null);
    try {
      const validOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
      await apiFetch('/posts', {
        method: 'POST',
        body: JSON.stringify({
          content: content.trim(),
          roomId: roomId ?? null,
          matchId: matchId ?? null,
          poll:
            showPoll && pollQuestion.trim().length >= 3 && validOpts.length >= 2
              ? { question: pollQuestion.trim(), options: validOpts }
              : null,
        }),
      });
      setContent('');
      setShowPoll(false);
      setPollQuestion('');
      setPollOptions(['', '']);
      await queryClient.invalidateQueries({ queryKey });
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to post');
    } finally {
      setPosting(false);
    }
  }

  async function toggleReaction(postId: string, emoji: string) {
    if (!user) return;
    await apiFetch(`/posts/${postId}/reactions`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    });
    await queryClient.invalidateQueries({ queryKey });
  }

  async function votePoll(pollId: string, optionId: string) {
    if (!user) return;
    await apiFetch(`/polls/${pollId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ optionId }),
    });
    await queryClient.invalidateQueries({ queryKey });
  }

  async function deletePost(postId: string) {
    await apiFetch(`/posts/${postId}`, { method: 'DELETE' });
    await queryClient.invalidateQueries({ queryKey });
  }

  async function addComment(postId: string, e: React.FormEvent) {
    e.preventDefault();
    if (!user || !commentDraft.trim()) return;
    await apiFetch(`/posts/${postId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content: commentDraft.trim() }),
    });
    setCommentDraft('');
    await queryClient.invalidateQueries({ queryKey: ['post-comments', postId] });
    await queryClient.invalidateQueries({ queryKey });
  }

  async function reportPost(postId: string) {
    if (!user) return;
    await apiFetch('/reports', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'POST', targetId: postId, reason: 'Inappropriate feed post' }),
    });
    setFeedback('Post reported to moderators.');
    setTimeout(() => setFeedback(null), 2000);
  }

  const posts = data?.items ?? [];

  return (
    <div className="space-y-4">
      {/* Composer */}
      {user ? (
        <form onSubmit={handleCreatePost} className="rounded-xl border border-border bg-surface p-4 space-y-3">
          <textarea
            rows={2}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            maxLength={1000}
            placeholder="Share a bold cricket take, #hashtag, or @mention..."
            className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm resize-none focus:outline-none focus:border-accent"
          />

          {showPoll && (
            <div className="rounded-lg border border-border/80 bg-surface-muted/40 p-3 space-y-2">
              <input
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Poll question..."
                className="w-full rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs"
              />
              {pollOptions.map((opt, idx) => (
                <input
                  key={idx}
                  value={opt}
                  onChange={(e) => {
                    const copy = [...pollOptions];
                    copy[idx] = e.target.value;
                    setPollOptions(copy);
                  }}
                  placeholder={`Option ${idx + 1}`}
                  className="w-full rounded-md border border-border bg-bg px-2.5 py-1.5 text-xs"
                />
              ))}
              {pollOptions.length < 4 && (
                <button
                  type="button"
                  onClick={() => setPollOptions((p) => [...p, ''])}
                  className="inline-flex items-center gap-1 text-[11px] text-accent"
                >
                  <Plus className="h-3 w-3" /> Add option
                </button>
              )}
            </div>
          )}

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowPoll((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium',
                showPoll ? 'border-accent text-accent bg-accent/10' : 'border-border text-muted hover:text-fg',
              )}
            >
              <BarChart2 className="h-3.5 w-3.5" /> Poll
            </button>
            <button
              type="submit"
              disabled={!content.trim() || posting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-1.5 text-xs font-semibold text-accent-fg disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" /> {posting ? 'Posting...' : 'Post'}
            </button>
          </div>
          {feedback && <p className="text-xs text-accent">{feedback}</p>}
        </form>
      ) : null}

      {tab === 'following' && !user ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">
          Sign in to see posts from people you follow.
        </div>
      ) : isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-32 rounded-xl border border-border bg-surface animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-border p-6 text-sm text-red-400">{error.message}</div>
      ) : posts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">
          No posts here yet. Start the cricket banter!
        </div>
      ) : (
        <div className="space-y-3">
          {posts.map((post) => (
            <article key={post.id} className="rounded-xl border border-border bg-surface p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <Link href={`/profile/${post.author.username}`} className="flex items-center gap-2.5">
                  <span
                    className="h-3 w-3 rounded-full shrink-0"
                    style={{ backgroundColor: post.author.favouriteTeamColor || '#475569' }}
                  />
                  <div>
                    <p className="text-sm font-semibold leading-tight">{post.author.displayName}</p>
                    <p className="text-[11px] text-muted">
                      @{post.author.username} · {formatIST(post.createdAt)}
                      {post.room && ` · ${post.room.name}`}
                    </p>
                  </div>
                </Link>
                {post.match && (
                  <Link
                    href={`/matches/${post.match.id}`}
                    className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-muted hover:text-accent shrink-0"
                  >
                    Match #{post.match.matchNumber}
                  </Link>
                )}
              </div>

              <p className="text-sm leading-relaxed whitespace-pre-wrap">{post.content}</p>

              {post.poll && (
                <PollCard poll={post.poll} canVote={Boolean(user)} onVote={(optId) => votePoll(post.poll!.id, optId)} />
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {POST_EMOJIS.map((emoji) => {
                    const summary = post.reactions.find((r) => r.emoji === emoji);
                    return (
                      <button
                        key={emoji}
                        disabled={!user}
                        onClick={() => toggleReaction(post.id, emoji)}
                        className={cn(
                          'rounded-full border px-2.5 py-0.5 text-xs flex items-center gap-1 transition-colors disabled:opacity-60',
                          summary?.reactedByMe
                            ? 'border-accent/50 bg-accent/15'
                            : 'border-border bg-surface-muted/40 hover:border-accent/30',
                        )}
                      >
                        <span>{emoji}</span>
                        {summary && summary.count > 0 && <span>{summary.count}</span>}
                      </button>
                    );
                  })}
                  <button
                    onClick={() => setOpenCommentsId((cur) => (cur === post.id ? null : post.id))}
                    className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-xs text-muted hover:text-fg"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>{post.commentCount}</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {post.canDelete && (
                    <button onClick={() => deletePost(post.id)} className="text-muted hover:text-red-400" title="Delete post">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {user && !post.canDelete && (
                    <button onClick={() => reportPost(post.id)} className="text-muted hover:text-amber-400" title="Report post">
                      <Flag className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {openCommentsId === post.id && (
                <div className="space-y-3 pt-3 border-t border-border/60">
                  <div className="space-y-2">
                    {(commentsData?.items ?? []).map((c) => (
                      <div key={c.id} className="space-y-1.5">
                        <div className="rounded-lg bg-surface-muted/50 px-3 py-2 text-xs">
                          <span className="font-semibold">@{c.author.username}</span>{' '}
                          <span className="text-muted">{c.content}</span>
                        </div>
                        {c.replies.map((r) => (
                          <div key={r.id} className="ml-5 rounded-lg bg-surface-muted/30 border-l-2 border-accent/40 px-3 py-1.5 text-xs">
                            <span className="font-semibold">@{r.author.username}</span>{' '}
                            <span className="text-muted">{r.content}</span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                  {user && (
                    <form onSubmit={(e) => addComment(post.id, e)} className="flex items-center gap-2">
                      <input
                        value={commentDraft}
                        onChange={(e) => setCommentDraft(e.target.value)}
                        placeholder="Write a reply..."
                        className="flex-1 rounded-lg border border-border bg-bg px-3 py-1.5 text-xs"
                      />
                      <button type="submit" className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg">
                        Reply
                      </button>
                    </form>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function PollCard({
  poll,
  canVote,
  onVote,
}: {
  poll: PollDto;
  canVote: boolean;
  onVote: (optionId: string) => void;
}) {
  return (
    <div className="rounded-lg border border-border/80 bg-surface-muted/30 p-3.5 space-y-2">
      <p className="text-xs font-semibold">{poll.question}</p>
      <div className="space-y-1.5">
        {poll.options.map((opt) => {
          const picked = poll.myOptionId === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={!canVote}
              onClick={() => onVote(opt.id)}
              className={cn(
                'relative w-full overflow-hidden rounded-md border px-3 py-2 text-left text-xs flex items-center justify-between transition-colors disabled:opacity-75',
                picked ? 'border-accent' : 'border-border hover:border-accent/40',
              )}
            >
              <span
                className="absolute inset-y-0 left-0 bg-accent/15 pointer-events-none transition-all"
                style={{ width: `${opt.percentage}%` }}
              />
              <span className="relative z-10 font-medium">{opt.label}</span>
              <span className="relative z-10 text-muted">
                {opt.percentage}% ({opt.votes})
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-[10px] text-muted">{poll.totalVotes} total vote(s)</p>
    </div>
  );
}
