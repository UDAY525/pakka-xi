'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Copy,
  Lock,
  MapPin,
  Radio,
  RefreshCw,
  Shield,
  Users,
  Zap,
} from 'lucide-react';
import {
  formatCountdown,
  formatISTDateOnly,
  formatISTTimeOnly,
  type MyPredictionDto,
  type PakkaChallengeStatusDto,
  type PredictionCategoryCode,
  type PredictionCategoryDto,
  type RevealCategoryDto,
  type RoomSummaryDto,
} from '@pakkaxi/shared';
import { ChatPane } from '@/components/chat/chat-pane';
import { useCurrentUser } from '@/components/providers';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';

type Tab = 'PREDICT' | 'REVEALS' | 'XI' | 'SCORECARD' | 'CHAT';

interface SquadPlayer {
  id: string;
  fullName: string;
  shortName: string;
  role: string;
  isCaptain?: boolean;
  isKeeper?: boolean;
}

interface MatchFullResponse {
  match: {
    id: string;
    seasonName: string;
    matchNumber: number;
    title: string;
    status: string;
    startTimeUtc: string;
    tossTimeUtc: string;
    lockAtUtc: string;
    venue: { name: string; city: string };
    homeTeam: { id: string; code: string; name: string; shortName: string; primaryColor: string };
    awayTeam: { id: string; code: string; name: string; shortName: string; primaryColor: string };
    tossWinnerCode: string | null;
    tossDecision: string | null;
    homeScoreText: string | null;
    awayScoreText: string | null;
    playingXiConfirmed: boolean;
    dataSource: string;
    lastSyncedAt: string | null;
    recommendedPollSeconds: number;
    resultRevision: number;
    result: {
      winnerTeamCode: string | null;
      summary: string;
      isSuperOver: boolean;
      isAbandoned: boolean;
      isNoResult: boolean;
      officialConfirmed: boolean;
      revision: number;
      playerOfMatch: { id: string; fullName: string } | null;
    } | null;
  };
  squads: { home: SquadPlayer[]; away: SquadPlayer[] };
  playingXI: Array<{ player: SquadPlayer; teamCode: string; isImpactPlayer: boolean }>;
  scorecard: {
    innings?: Array<{
      teamCode: string;
      scoreText: string;
      batting: Array<{ player: string; runs: number; balls: number; fours: number; sixes: number }>;
      bowling: Array<{ player: string; overs: string; runs: number; wickets: number }>;
    }>;
  } | null;
  simulatorEnabled: boolean;
}

export default function MatchDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: authData } = useCurrentUser();
  const user = authData?.user ?? null;

  const [tab, setTab] = useState<Tab>('PREDICT');
  const [scope, setScope] = useState<'GLOBAL' | 'ROOM'>('GLOBAL');
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [drafts, setDrafts] = useState<Record<string, { selectedTeamId?: string; selectedPlayerId?: string }>>({});
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err' | 'warn'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  const [simBusy, setSimBusy] = useState(false);

  const { data: matchData, isLoading } = useQuery<MatchFullResponse>({
    queryKey: ['match-full', id],
    queryFn: () => apiFetch(`/matches/${id}`),
  });

  const { data: categoriesData } = useQuery<{ items: PredictionCategoryDto[] }>({
    queryKey: ['prediction-categories'],
    queryFn: () => apiFetch('/predictions/categories'),
  });

  const { data: myRoomsData } = useQuery<{ items: RoomSummaryDto[] }>({
    queryKey: ['rooms', 'me'],
    queryFn: () => apiFetch('/rooms/me'),
    enabled: Boolean(user),
  });

  const myRooms = myRoomsData?.items ?? [];

  useEffect(() => {
    if (scope === 'ROOM' && !selectedRoomId && myRooms.length > 0) {
      setSelectedRoomId(myRooms[0]!.id);
    }
  }, [scope, selectedRoomId, myRooms]);

  const activeRoomId = scope === 'ROOM' ? selectedRoomId || undefined : undefined;

  const { data: myPicksData } = useQuery<{ items: MyPredictionDto[] }>({
    queryKey: ['my-picks', id, scope, activeRoomId ?? 'global'],
    queryFn: () =>
      apiFetch(
        `/matches/${id}/predictions/me?scope=${scope}${activeRoomId ? `&roomId=${activeRoomId}` : ''}`,
      ),
    enabled: Boolean(user) && (scope === 'GLOBAL' || Boolean(activeRoomId)),
  });

  const { data: revealData } = useQuery<{ categories: RevealCategoryDto[] }>({
    queryKey: ['reveal', id, scope, activeRoomId ?? 'global'],
    queryFn: () =>
      apiFetch(
        `/matches/${id}/predictions/reveal?scope=${scope}${activeRoomId ? `&roomId=${activeRoomId}` : ''}`,
      ),
    enabled: tab === 'REVEALS' && (scope === 'GLOBAL' || Boolean(activeRoomId)),
  });

  const { data: matchChannelData } = useQuery<{ channel: { id: string; name: string } }>({
    queryKey: ['match-channel', id],
    queryFn: () => apiFetch(`/matches/${id}/channel`),
    enabled: tab === 'CHAT',
  });

  const { data: pakkaStatus } = useQuery<PakkaChallengeStatusDto>({
    queryKey: ['pakka-status'],
    queryFn: () => apiFetch('/challenges/me/status'),
    enabled: Boolean(user),
  });

  useEffect(() => {
    const next: Record<string, { selectedTeamId?: string; selectedPlayerId?: string }> = {};
    for (const p of myPicksData?.items ?? []) {
      next[p.categoryCode] = {
        selectedTeamId: p.selectedTeamId ?? undefined,
        selectedPlayerId: p.selectedPlayerId ?? undefined,
      };
    }
    setDrafts(next);
  }, [myPicksData]);

  async function handleSavePicks() {
    if (!user) {
      router.push('/login');
      return;
    }
    setFeedback(null);
    const categories = categoriesData?.items ?? [];
    const nowMs = Date.now();
    const match = matchData!.match;
    const picksToSend: Array<{ categoryCode: PredictionCategoryCode; selectedTeamId?: string; selectedPlayerId?: string }> = [];

    for (const cat of categories) {
      const lockAtMs = new Date(cat.lockRule === 'PRE_TOSS' ? match.tossTimeUtc : match.lockAtUtc).getTime();
      const closed = nowMs >= lockAtMs || ['LIVE', 'COMPLETED', 'ABANDONED', 'CANCELLED', 'NO_RESULT'].includes(match.status);
      if (closed) continue;
      const d = drafts[cat.code];
      if (!d) continue;
      if (cat.targetType === 'TEAM' && d.selectedTeamId) {
        picksToSend.push({ categoryCode: cat.code, selectedTeamId: d.selectedTeamId });
      } else if (cat.targetType === 'PLAYER' && d.selectedPlayerId) {
        picksToSend.push({ categoryCode: cat.code, selectedPlayerId: d.selectedPlayerId });
      }
    }

    if (picksToSend.length === 0) {
      setFeedback({ type: 'warn', text: 'Select at least one open category before saving.' });
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<{ savedCount: number; warnings: string[] }>(`/matches/${id}/predictions`, {
        method: 'PUT',
        body: JSON.stringify({
          scope,
          roomId: activeRoomId ?? null,
          picks: picksToSend,
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ['my-picks', id] });
      await queryClient.invalidateQueries({ queryKey: ['reveal', id] });
      setFeedback({
        type: res.warnings.length ? 'warn' : 'ok',
        text: res.warnings.length
          ? `Saved ${res.savedCount} pick(s). ${res.warnings.join(' ')}`
          : `Saved ${res.savedCount} ${scope === 'GLOBAL' ? 'global' : 'room'} pick(s).`,
      });
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Failed to save picks' });
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyGlobalToRooms() {
    if (!user || myRooms.length === 0) return;
    setCopying(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ copiedRooms: string[]; copiedCategories: string[] }>(
        `/matches/${id}/predictions/copy-global`,
        {
          method: 'POST',
          body: JSON.stringify({ roomIds: myRooms.map((r) => r.id) }),
        },
      );
      await queryClient.invalidateQueries({ queryKey: ['my-picks', id] });
      setFeedback({
        type: 'ok',
        text: `Copied ${res.copiedCategories.length} global pick(s) into ${res.copiedRooms.length} joined room(s).`,
      });
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Copy failed' });
    } finally {
      setCopying(false);
    }
  }

  async function handleTogglePakka(predictionId: string, currentlyActive: boolean) {
    setFeedback(null);
    try {
      await apiFetch(`/predictions/${predictionId}/pakka`, {
        method: currentlyActive ? 'DELETE' : 'POST',
      });
      await queryClient.invalidateQueries({ queryKey: ['my-picks', id] });
      await queryClient.invalidateQueries({ queryKey: ['pakka-status'] });
      await queryClient.invalidateQueries({ queryKey: ['reveal', id] });
      setFeedback({
        type: 'ok',
        text: currentlyActive
          ? 'Pakka Challenge deactivated — weekly allowance restored.'
          : 'Pakka Challenge activated! 2x points on win, -1x on loss, refunded if void.',
      });
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Pakka Challenge failed' });
    }
  }

  async function handleSimulate(action: 'TOSS' | 'PLAYING_XI' | 'START_LIVE' | 'COMPLETE_AND_SETTLE' | 'CORRECT_RESULT' | 'ABANDON') {
    if (!user) {
      router.push('/login');
      return;
    }
    setSimBusy(true);
    setFeedback(null);
    try {
      await apiFetch(`/matches/${id}/simulate`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await queryClient.invalidateQueries({ queryKey: ['match-full', id] });
      await queryClient.invalidateQueries({ queryKey: ['my-picks', id] });
      await queryClient.invalidateQueries({ queryKey: ['reveal', id] });
      await queryClient.invalidateQueries({ queryKey: ['leaderboards'] });
      await queryClient.invalidateQueries({ queryKey: ['leaderboard-preview'] });
      setFeedback({ type: 'ok', text: `Simulated stage: ${action}` });
    } catch (e) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Simulation failed' });
    } finally {
      setSimBusy(false);
    }
  }

  if (isLoading || !matchData) {
    return <div className="h-64 rounded-2xl border border-border bg-surface animate-pulse" />;
  }

  const m = matchData.match;
  const allPlayers = [
    ...matchData.squads.home.map((p) => ({ ...p, teamCode: m.homeTeam.code })),
    ...matchData.squads.away.map((p) => ({ ...p, teamCode: m.awayTeam.code })),
  ];
  const pickMap = new Map((myPicksData?.items ?? []).map((p) => [p.categoryCode, p]));
  const categories = categoriesData?.items ?? [];

  return (
    <div className="space-y-6">
      <Link href="/matches" className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-fg">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Match Centre
      </Link>

      {/* Clean Match Header */}
      <section className="rounded-2xl border border-border bg-surface p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-muted">
            {m.seasonName} · Match #{m.matchNumber}
          </span>
          <div className="flex items-center gap-2">
            {m.status === 'LIVE' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2.5 py-0.5 font-semibold text-red-400">
                <Radio className="h-3 w-3 animate-pulse" /> LIVE
              </span>
            ) : (
              <span className="rounded-full bg-surface-muted px-2.5 py-0.5 font-medium text-muted">
                {m.status}
              </span>
            )}
            <span className="rounded-full border border-border px-2.5 py-0.5 text-[11px] text-muted">
              {m.dataSource} · poll {m.recommendedPollSeconds}s
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
          <div className="flex items-center gap-3">
            <span
              className="h-10 w-10 rounded-xl flex items-center justify-center font-display font-bold text-xs text-white shrink-0"
              style={{ backgroundColor: m.homeTeam.primaryColor }}
            >
              {m.homeTeam.shortName}
            </span>
            <div>
              <p className="font-display font-bold text-lg leading-tight">{m.homeTeam.name}</p>
              {m.homeScoreText && <p className="text-sm font-semibold text-accent">{m.homeScoreText}</p>}
            </div>
          </div>

          <div className="text-left sm:text-center space-y-1">
            {m.result?.summary ? (
              <p className="text-sm font-semibold text-accent">{m.result.summary}</p>
            ) : (
              <p className="text-xs font-semibold text-muted uppercase tracking-wider">
                Locks in {formatCountdown(m.lockAtUtc)}
              </p>
            )}
            {m.tossWinnerCode && (
              <p className="text-[11px] text-muted">
                Toss: {m.tossWinnerCode} elected to {m.tossDecision?.toLowerCase()}
              </p>
            )}
          </div>

          <div className="flex items-center sm:justify-end gap-3">
            <div className="sm:text-right">
              <p className="font-display font-bold text-lg leading-tight">{m.awayTeam.name}</p>
              {m.awayScoreText && <p className="text-sm font-semibold text-accent">{m.awayScoreText}</p>}
            </div>
            <span
              className="h-10 w-10 rounded-xl flex items-center justify-center font-display font-bold text-xs text-white shrink-0"
              style={{ backgroundColor: m.awayTeam.primaryColor }}
            >
              {m.awayTeam.shortName}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted border-t border-border/60 pt-3">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5" /> {m.venue.name}, {m.venue.city}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5" /> {formatISTDateOnly(m.startTimeUtc)} · {formatISTTimeOnly(m.startTimeUtc)}
          </span>
          <span>
            Playing XI:{' '}
            <strong className={m.playingXiConfirmed ? 'text-accent' : 'text-fg'}>
              {m.playingXiConfirmed ? 'Confirmed' : 'Pending'}
            </strong>
          </span>
        </div>
      </section>

      {/* Dev-only Lifecycle Simulator */}
      {matchData.simulatorEnabled && user && (
        <section className="rounded-xl border border-dashed border-border bg-surface-muted/40 p-3.5 flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 font-semibold text-muted mr-1">
            <RefreshCw className={cn('h-3.5 w-3.5', simBusy && 'animate-spin')} /> Dev Lifecycle:
          </span>
          {(
            [
              ['TOSS', 'Toss'],
              ['PLAYING_XI', 'Playing XI'],
              ['START_LIVE', 'Go Live'],
              ['COMPLETE_AND_SETTLE', 'Complete & Settle'],
              ['CORRECT_RESULT', 'Correct Result'],
              ['ABANDON', 'Abandon (Void)'],
            ] as const
          ).map(([action, label]) => (
            <button
              key={action}
              disabled={simBusy}
              onClick={() => handleSimulate(action)}
              className="rounded-md border border-border bg-surface px-2.5 py-1 font-medium hover:border-accent/50 disabled:opacity-50"
            >
              {label}
            </button>
          ))}
        </section>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            ['PREDICT', 'Predict'],
            ['REVEALS', 'Reveals'],
            ['XI', 'Playing XI & Squads'],
            ['SCORECARD', 'Scorecard'],
            ['CHAT', 'Live Thread'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={cn(
              'px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors',
              tab === key
                ? 'bg-accent text-accent-fg'
                : 'border border-border bg-surface text-muted hover:text-fg',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Scope Selector (shared across Predict & Reveals) */}
      {(tab === 'PREDICT' || tab === 'REVEALS') && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setScope('GLOBAL')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-semibold',
                scope === 'GLOBAL' ? 'bg-accent/15 text-accent' : 'text-muted hover:text-fg',
              )}
            >
              Official Global Pick
            </button>
            {user && myRooms.length > 0 && (
              <button
                onClick={() => setScope('ROOM')}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold',
                  scope === 'ROOM' ? 'bg-accent/15 text-accent' : 'text-muted hover:text-fg',
                )}
              >
                <Users className="h-3.5 w-3.5" /> Room Pick
              </button>
            )}
            {scope === 'ROOM' && myRooms.length > 0 && (
              <select
                value={selectedRoomId}
                onChange={(e) => setSelectedRoomId(e.target.value)}
                className="rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs"
              >
                {myRooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {tab === 'PREDICT' && user && scope === 'GLOBAL' && myRooms.length > 0 && (
            <button
              disabled={copying}
              onClick={handleCopyGlobalToRooms}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-muted px-3 py-1.5 text-xs font-medium hover:border-accent/50 disabled:opacity-50"
            >
              <Copy className="h-3.5 w-3.5" />
              {copying ? 'Copying...' : 'Copy Global → All Rooms'}
            </button>
          )}
        </div>
      )}

      {feedback && (
        <div
          className={cn(
            'rounded-lg border px-4 py-2.5 text-xs font-medium flex items-center gap-2',
            feedback.type === 'ok' && 'border-accent/40 bg-accent/10 text-accent',
            feedback.type === 'warn' && 'border-amber-400/40 bg-amber-400/10 text-amber-300',
            feedback.type === 'err' && 'border-red-400/40 bg-red-400/10 text-red-400',
          )}
        >
          {feedback.type === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* TAB: PREDICT */}
      {tab === 'PREDICT' && (
        <div className="space-y-4">
          {!user && (
            <div className="rounded-xl border border-dashed border-border p-5 flex items-center justify-between gap-4">
              <p className="text-sm text-muted">Sign in to lock your official global and room predictions.</p>
              <Link href="/login" className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-accent-fg shrink-0">
                Sign in
              </Link>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {categories.map((cat) => {
              const lockIso = cat.lockRule === 'PRE_TOSS' ? m.tossTimeUtc : m.lockAtUtc;
              const isLocked =
                Date.now() >= new Date(lockIso).getTime() ||
                ['LIVE', 'COMPLETED', 'ABANDONED', 'CANCELLED', 'NO_RESULT'].includes(m.status);
              const existing = pickMap.get(cat.code);
              const draft = drafts[cat.code] ?? {};

              return (
                <div key={cat.code} className="rounded-xl border border-border bg-surface p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display font-semibold text-base">{cat.label}</h3>
                      <p className="text-xs text-muted">
                        +{cat.defaultPoints} pts · Locks {cat.lockRule === 'PRE_TOSS' ? 'pre-toss' : 'pre-match'}
                      </p>
                    </div>
                    {isLocked ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-muted">
                        <Lock className="h-3 w-3" /> Locked
                      </span>
                    ) : existing?.status === 'INELIGIBLE' ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                        <AlertTriangle className="h-3 w-3" /> Swap needed
                      </span>
                    ) : null}
                  </div>

                  {cat.targetType === 'TEAM' ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      {[m.homeTeam, m.awayTeam].map((team) => {
                        const selected = draft.selectedTeamId === team.id;
                        return (
                          <button
                            key={team.id}
                            disabled={isLocked || !user}
                            onClick={() =>
                              setDrafts((prev) => ({
                                ...prev,
                                [cat.code]: { selectedTeamId: team.id },
                              }))
                            }
                            className={cn(
                              'rounded-lg border px-3 py-3 text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60',
                              selected
                                ? 'border-accent bg-accent/15 text-accent'
                                : 'border-border bg-bg hover:border-accent/40',
                            )}
                          >
                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: team.primaryColor }} />
                            <span>{team.shortName}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <select
                      disabled={isLocked || !user}
                      value={draft.selectedPlayerId ?? ''}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [cat.code]: { selectedPlayerId: e.target.value || undefined },
                        }))
                      }
                      className="w-full rounded-lg border border-border bg-bg px-3 py-2.5 text-sm disabled:opacity-60"
                    >
                      <option value="">Select player from either squad...</option>
                      {allPlayers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.fullName} ({p.teamCode} · {p.role})
                        </option>
                      ))}
                    </select>
                  )}

                  {cat.code === 'MATCH_WINNER' && user && existing && !isLocked && (
                    <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                        <Zap className={cn('h-3.5 w-3.5', existing.isPakkaChallenge ? 'text-amber-400 fill-amber-400' : 'text-muted')} />
                        {existing.isPakkaChallenge
                          ? 'Pakka Active (2x / -1x)'
                          : `Pakka Challenge (${pakkaStatus?.remainingThisWeek ?? 1} left)`}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleTogglePakka(existing.id, existing.isPakkaChallenge)}
                        className={cn(
                          'rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors',
                          existing.isPakkaChallenge
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-400/50'
                            : 'border border-border bg-surface-muted hover:border-amber-400/50',
                        )}
                      >
                        {existing.isPakkaChallenge ? 'Remove' : 'Activate 2x'}
                      </button>
                    </div>
                  )}

                  {cat.code === 'MATCH_WINNER' && isLocked && existing?.isPakkaChallenge && (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-400/50 px-2.5 py-0.5 text-[10px] font-bold text-amber-300 animate-pulse">
                      <Zap className="h-3 w-3 fill-amber-300" /> PAKKA CHALLENGE LOCKED
                    </div>
                  )}

                  {existing?.settlement && (
                    <div className="flex items-center justify-between text-xs border-t border-border/60 pt-2">
                      <span className="text-muted">Outcome: {existing.settlement.outcome}</span>
                      <span className={existing.settlement.awardedPoints > 0 ? 'font-semibold text-accent' : 'text-muted'}>
                        {existing.settlement.awardedPoints > 0 ? `+${existing.settlement.awardedPoints} pts` : `${existing.settlement.awardedPoints} pts`}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {user && (
            <div className="flex items-center justify-between">
              <p className="inline-flex items-center gap-1.5 text-xs text-muted">
                <Shield className="h-3.5 w-3.5 text-accent" />
                {scope === 'ROOM'
                  ? 'Room predictions never inflate global leaderboard scores.'
                  : 'Official global picks count toward the Global leaderboard.'}
              </p>
              <button
                disabled={saving}
                onClick={handleSavePicks}
                className="rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Picks'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB: REVEALS */}
      {tab === 'REVEALS' && (
        <div className="space-y-4">
          {(revealData?.categories ?? []).map((cat) => (
            <section key={cat.categoryCode} className="rounded-xl border border-border bg-surface p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-semibold text-base">{cat.categoryLabel}</h3>
                {cat.hidden ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-surface-muted px-2.5 py-0.5 text-xs text-muted">
                    <Lock className="h-3 w-3" /> Hidden until lock
                  </span>
                ) : (
                  <span className="text-xs text-muted">{cat.totalPicks} picks revealed</span>
                )}
              </div>

              {cat.hidden ? (
                <p className="text-xs text-muted py-2">
                  Individual predictions and community percentages remain hidden until{' '}
                  {formatISTTimeOnly(cat.lockAtUtc)} to keep competition fair.
                </p>
              ) : cat.totalPicks === 0 ? (
                <p className="text-xs text-muted">No predictions submitted for this category.</p>
              ) : (
                <>
                  {/* Distribution Bars */}
                  <div className="space-y-2">
                    {cat.distribution.map((opt) => (
                      <div key={opt.optionId} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium">{opt.label}</span>
                          <span className="text-muted">
                            {opt.percentage}% ({opt.count})
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${opt.percentage}%`,
                              backgroundColor: opt.color || '#a3e635',
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Individual Picks */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-border/60">
                    {cat.picks.map((p) => (
                      <div
                        key={p.userId}
                        className="rounded-lg border border-border/70 bg-surface-muted/40 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium truncate flex items-center gap-1">
                            <span>{p.displayName}</span>
                            {p.isFriend && <span className="text-[10px] text-accent">Friend</span>}
                            {p.isPakkaChallenge && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold text-amber-300">
                                <Zap className="h-2.5 w-2.5 fill-amber-300" /> 2x
                              </span>
                            )}
                          </p>
                          <p className="text-muted truncate">{p.selectionLabel}</p>
                        </div>
                        {p.outcome && (
                          <span
                            className={cn(
                              'font-semibold shrink-0',
                              p.outcome === 'CORRECT' ? 'text-accent' : 'text-muted',
                            )}
                          >
                            {p.outcome === 'CORRECT' ? `+${p.awardedPoints}` : p.outcome}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          ))}
        </div>
      )}

      {/* TAB: PLAYING XI & SQUADS */}
      {tab === 'XI' && (
        <div className="space-y-4">
          {!m.playingXiConfirmed && (
            <div className="rounded-xl border border-dashed border-border p-4 text-xs text-muted">
              Confirmed Playing XI is <strong>pending</strong> announcement at the toss. Showing provisional full squads below.
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { team: m.homeTeam, squad: matchData.squads.home },
              { team: m.awayTeam, squad: matchData.squads.away },
            ].map(({ team, squad }) => {
              const confirmedForTeam = matchData.playingXI.filter((x) => x.teamCode === team.code);
              const list = m.playingXiConfirmed && confirmedForTeam.length > 0
                ? confirmedForTeam.map((x) => ({ ...x.player, isImpactPlayer: x.isImpactPlayer }))
                : squad.map((s) => ({ ...s, isImpactPlayer: false }));

              return (
                <section key={team.id} className="rounded-xl border border-border bg-surface p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: team.primaryColor }} />
                    <h3 className="font-display font-semibold">{team.name}</h3>
                  </div>
                  <div className="divide-y divide-border/60">
                    {list.map((p) => (
                      <div key={p.id} className="py-2 flex items-center justify-between text-xs">
                        <span className="font-medium">{p.fullName}</span>
                        <div className="flex items-center gap-1.5">
                          {p.isImpactPlayer && (
                            <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                              Impact
                            </span>
                          )}
                          <span className="text-muted">{p.role}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB: SCORECARD */}
      {tab === 'SCORECARD' && (
        <div className="space-y-4">
          {!matchData.scorecard?.innings?.length ? (
            <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">
              Scorecard pending — live updates appear once play begins.
            </div>
          ) : (
            matchData.scorecard.innings.map((inn) => (
              <section key={inn.teamCode} className="rounded-xl border border-border bg-surface overflow-hidden">
                <div className="px-5 py-3 border-b border-border flex items-center justify-between">
                  <h3 className="font-display font-semibold">{inn.teamCode} Innings</h3>
                  <span className="text-sm font-semibold text-accent">{inn.scoreText}</span>
                </div>
                <div className="p-4 space-y-4 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-muted border-b border-border/60">
                        <th className="py-2">Batter</th>
                        <th className="py-2 text-right">R</th>
                        <th className="py-2 text-right">B</th>
                        <th className="py-2 text-right">4s</th>
                        <th className="py-2 text-right">6s</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {inn.batting.map((b) => (
                        <tr key={b.player}>
                          <td className="py-2 font-medium">{b.player}</td>
                          <td className="py-2 text-right font-semibold">{b.runs}</td>
                          <td className="py-2 text-right text-muted">{b.balls}</td>
                          <td className="py-2 text-right text-muted">{b.fours}</td>
                          <td className="py-2 text-right text-muted">{b.sixes}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-muted border-b border-border/60">
                        <th className="py-2">Bowler</th>
                        <th className="py-2 text-right">O</th>
                        <th className="py-2 text-right">R</th>
                        <th className="py-2 text-right">W</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {inn.bowling.map((bw) => (
                        <tr key={bw.player}>
                          <td className="py-2 font-medium">{bw.player}</td>
                          <td className="py-2 text-right text-muted">{bw.overs}</td>
                          <td className="py-2 text-right text-muted">{bw.runs}</td>
                          <td className="py-2 text-right font-semibold text-accent">{bw.wickets}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))
          )}
        </div>
      )}

      {/* TAB: LIVE THREAD */}
      {tab === 'CHAT' && matchChannelData?.channel && (
        <ChatPane channelId={matchChannelData.channel.id} title={`${m.title} Live Thread`} />
      )}
    </div>
  );
}
