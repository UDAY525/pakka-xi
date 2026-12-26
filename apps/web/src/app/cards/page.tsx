'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Award } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';

interface Achievement {
  id: string;
  code: string;
  name: string;
  description: string;
  rarity: 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC';
  targetValue: number;
}

const RARITY_STYLE: Record<Achievement['rarity'], string> = {
  COMMON: 'text-slate-300 bg-slate-500/15',
  RARE: 'text-sky-300 bg-sky-500/15',
  EPIC: 'text-purple-300 bg-purple-500/15',
  LEGENDARY: 'text-amber-300 bg-amber-500/15',
  MYTHIC: 'text-lime-300 bg-lime-500/15',
};

export default function CardsPage() {
  const [filter, setFilter] = useState<'ALL' | Achievement['rarity']>('ALL');

  const { data } = useQuery<{ items: Achievement[] }>({
    queryKey: ['achievements'],
    queryFn: () => apiFetch('/cricket/achievements'),
  });

  const items = (data?.items ?? []).filter((a) => filter === 'ALL' || a.rarity === filter);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-bold">Achievement Cards</h1>
        <p className="text-sm text-muted">
          Collectible cricket milestones — original designs with subtle foil treatment. Interactive 3D tilt & unlock animations ship in Phase 4.
        </p>
      </div>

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

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.map((card) => (
          <div
            key={card.id}
            className="holo-card-border rounded-2xl border border-border bg-surface p-5 flex flex-col justify-between gap-5"
          >
            <div className="flex items-center justify-between">
              <span className={cn('rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-wider', RARITY_STYLE[card.rarity])}>
                {card.rarity}
              </span>
              <Award className="h-5 w-5 text-accent" />
            </div>

            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold">{card.name}</h2>
              <p className="text-xs text-muted leading-relaxed">{card.description}</p>
            </div>

            <div className="flex items-center justify-between text-[11px] text-muted border-t border-border/60 pt-3">
              <span>Target: {card.targetValue}</span>
              <span>IPL 2027</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
