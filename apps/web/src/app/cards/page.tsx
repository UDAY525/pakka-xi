'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import type { AchievementCollectionItemDto, AchievementRarity } from '@pakkaxi/shared';
import { HoloCard } from '@/components/cards/holo-card';
import { useCurrentUser } from '@/components/providers';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';

export default function CardsPage() {
  const queryClient = useQueryClient();
  const { data: authData } = useCurrentUser();
  const user = authData?.user ?? null;

  const [filter, setFilter] = useState<'ALL' | AchievementRarity>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNLOCKED' | 'LOCKED'>('ALL');
  const [evaluating, setEvaluating] = useState(false);

  const { data: meData, isLoading: loadingMe } = useQuery<{ items: AchievementCollectionItemDto[] }>({
    queryKey: ['achievements', 'me'],
    queryFn: () => apiFetch('/achievements/me'),
    enabled: Boolean(user),
  });

  const { data: catalogData, isLoading: loadingCatalog } = useQuery<{
    items: Array<{
      id: string;
      code: string;
      name: string;
      description: string;
      rarity: AchievementRarity;
      artworkKey: string;
      targetValue: number;
    }>;
  }>({
    queryKey: ['achievements', 'catalog'],
    queryFn: () => apiFetch('/achievements'),
    enabled: !user,
  });

  const isLoadingCards = user ? loadingMe : loadingCatalog;

  const allCards: AchievementCollectionItemDto[] = user
    ? (meData?.items ?? [])
    : (catalogData?.items ?? []).map((c) => ({
        ...c,
        currentValue: 0,
        unlocked: false,
        unlockedAt: null,
        isShowcased: false,
      }));

  const unlockedCount = allCards.filter((c) => c.unlocked).length;
  const filtered = allCards.filter((c) => {
    const matchRarity = filter === 'ALL' || c.rarity === filter;
    const matchStatus =
      statusFilter === 'ALL' ||
      (statusFilter === 'UNLOCKED' && c.unlocked) ||
      (statusFilter === 'LOCKED' && !c.unlocked);
    return matchRarity && matchStatus;
  });

  async function refreshProgress() {
    if (!user) return;
    setEvaluating(true);
    try {
      await apiFetch('/achievements/me/evaluate', { method: 'POST' });
      await queryClient.invalidateQueries({ queryKey: ['achievements', 'me'] });
    } finally {
      setEvaluating(false);
    }
  }

  async function toggleShowcase(card: AchievementCollectionItemDto) {
    if (!user) return;
    const current = allCards.filter((c) => c.isShowcased).map((c) => c.id);
    const next = card.isShowcased
      ? current.filter((id) => id !== card.id)
      : [...current, card.id].slice(-4);
    await apiFetch('/achievements/me/showcase', {
      method: 'PATCH',
      body: JSON.stringify({ achievementIds: next }),
    });
    await queryClient.invalidateQueries({ queryKey: ['achievements', 'me'] });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold">Card Collection</h1>
          <p className="text-sm text-muted">
            {user
              ? `${unlockedCount} of ${allCards.length} cards unlocked · Tilt to inspect foil, tap to flip, or export as PNG.`
              : 'Original collectible cricket milestones. Sign in to track progress and unlock cards.'}
          </p>
        </div>
        {user && (
          <button
            onClick={refreshProgress}
            disabled={evaluating}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium hover:border-accent/40 disabled:opacity-50"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', evaluating && 'animate-spin')} />
            Refresh Progress
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['ALL', 'COMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'] as const).map((r) => (
            <button
              key={r}
              onClick={() => setFilter(r)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors',
                filter === r
                  ? 'bg-accent text-accent-fg'
                  : 'border border-border bg-surface text-muted hover:text-fg',
              )}
            >
              {r}
            </button>
          ))}
        </div>

        {user && (
          <div className="flex items-center gap-1 rounded-lg border border-border bg-surface p-1 text-xs">
            {(['ALL', 'UNLOCKED', 'LOCKED'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={cn(
                  'px-2.5 py-1 rounded-md font-medium',
                  statusFilter === s ? 'bg-surface-muted text-fg' : 'text-muted',
                )}
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      {isLoadingCards ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-[244px] rounded-2xl border border-border bg-surface animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((card) => (
              <HoloCard
                key={card.id}
                card={card}
                showActions={Boolean(user)}
                onToggleShowcase={() => toggleShowcase(card)}
              />
            ))}
          </div>
          {filtered.length === 0 && (
            <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted">
              No achievement cards match this filter.
            </div>
          )}
        </>
      )}
    </div>
  );
}
