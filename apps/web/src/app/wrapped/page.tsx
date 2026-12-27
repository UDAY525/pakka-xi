'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Download, Sparkles } from 'lucide-react';
import type { SeasonWrappedDto } from '@pakkaxi/shared';
import { useCurrentUser } from '@/components/providers';
import { apiFetch } from '@/lib/api';

function exportWrappedPng(w: SeasonWrappedDto, displayName: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 960;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const grad = ctx.createLinearGradient(0, 0, 720, 960);
  grad.addColorStop(0, '#0a0f1f');
  grad.addColorStop(0.55, '#132018');
  grad.addColorStop(1, '#090d16');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 720, 960);

  ctx.strokeStyle = '#a3e635';
  ctx.lineWidth = 8;
  ctx.strokeRect(28, 28, 664, 904);

  ctx.fillStyle = '#a3e635';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('PAKKAXI · SEASON WRAPPED', 64, 102);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 52px system-ui, sans-serif';
  ctx.fillText(w.seasonName, 64, 178);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '28px system-ui, sans-serif';
  ctx.fillText(`${displayName} · "${w.funTitle}"`, 64, 228);

  const lines = [
    ['Global Rank', `#${w.stats.globalRank} of ${w.stats.totalPlayers}`],
    ['Total Points', `${w.stats.totalPoints} pts`],
    ['Accuracy', `${w.stats.accuracyPct}% (${w.stats.correctPredictions}/${w.stats.totalPredictions})`],
    ['Best Streak', `${w.stats.bestStreak}W`],
    ['Pakka Record', `${w.stats.pakka.won}W / ${w.stats.pakka.lost}L (${w.stats.pakka.refunded} refunded)`],
    ['Cards Earned', `${w.earnedCards.length}`],
  ];

  let y = 330;
  for (const [label, val] of lines) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillText(label, 64, y);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 38px system-ui, sans-serif';
    ctx.fillText(val, 64, y + 44);
    y += 92;
  }

  ctx.fillStyle = '#a3e635';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('Predict. Compete. Banter. Repeat.', 64, 890);

  const link = document.createElement('a');
  link.download = `pakkaxi-wrapped-${w.year}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export default function WrappedPage() {
  const { data: authData } = useCurrentUser();
  const user = authData?.user ?? null;
  const [slide, setSlide] = useState(0);

  const { data: wrapped, isLoading } = useQuery<SeasonWrappedDto>({
    queryKey: ['season-wrapped'],
    queryFn: () => apiFetch('/seasons/active/wrapped/me'),
    enabled: Boolean(user),
  });

  if (!user) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <Sparkles className="h-8 w-8 text-accent mx-auto" />
        <h1 className="font-display text-2xl font-bold">Season Wrapped</h1>
        <p className="text-sm text-muted">Sign in to view your animated season recap and exportable summary card.</p>
        <Link href="/login" className="inline-block rounded-lg bg-accent px-5 py-2 text-sm font-semibold text-accent-fg">
          Sign in
        </Link>
      </div>
    );
  }

  if (isLoading || !wrapped) {
    return <div className="h-80 rounded-2xl border border-border bg-surface animate-pulse" />;
  }

  const slides = [
    {
      eyebrow: wrapped.seasonName,
      title: wrapped.funTitle,
      stat: `#${wrapped.stats.globalRank}`,
      subtitle: `Out of ${wrapped.stats.totalPlayers} predictors with ${wrapped.stats.totalPoints} global points.`,
    },
    {
      eyebrow: 'Prediction Accuracy',
      title: `${wrapped.stats.accuracyPct}% Sharp`,
      stat: `${wrapped.stats.correctPredictions}/${wrapped.stats.totalPredictions}`,
      subtitle: `Best winning streak: ${wrapped.stats.bestStreak} consecutive Match Winner calls.${wrapped.stats.bestCategory ? ` Strongest category: ${wrapped.stats.bestCategory.label} (${wrapped.stats.bestCategory.accuracyPct}%).` : ''}`,
    },
    {
      eyebrow: 'Loyalty & Pakka Challenge',
      title: wrapped.stats.favouriteTeamName ?? 'Neutral Strategist',
      stat: `${wrapped.stats.pakka.won}W · ${wrapped.stats.pakka.lost}L`,
      subtitle: `${wrapped.stats.favouriteTeamCode ? `Backed ${wrapped.stats.favouriteTeamCode} ${wrapped.stats.favouriteTeamPicks}x (${wrapped.stats.favouriteTeamWinRate}% hit rate). ` : ''}Pakka Challenges used: ${wrapped.stats.pakka.used} (${wrapped.stats.pakka.refunded} refunded).`,
    },
    {
      eyebrow: 'Rivalry & Collectibles',
      title: wrapped.stats.biggestRivalry ? `vs @${wrapped.stats.biggestRivalry.username}` : 'Collectible Vault',
      stat: `${wrapped.earnedCards.length} Cards`,
      subtitle: wrapped.stats.biggestRivalry
        ? `Biggest rivalry: ${wrapped.stats.biggestRivalry.title} (${wrapped.stats.biggestRivalry.matchesTogether} matches together).`
        : 'Head to /cards to showcase your favourite holographic milestones.',
    },
  ];

  const current = slides[slide]!;

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Season Wrapped</h1>
          <p className="text-xs text-muted">{wrapped.seasonName}</p>
        </div>
        <button
          onClick={() => exportWrappedPng(wrapped, user.displayName)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg"
        >
          <Download className="h-3.5 w-3.5" /> Export PNG
        </button>
      </div>

      {/* Story Card */}
      <div className="rounded-3xl border border-accent/40 bg-surface p-8 md:p-12 min-h-[380px] flex flex-col justify-between gap-8 relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full blur-3xl opacity-20"
          style={{ background: 'radial-gradient(circle, #a3e635 0%, transparent 70%)' }}
        />

        {/* Progress bars */}
        <div className="relative z-10 flex gap-1.5">
          {slides.map((_, idx) => (
            <button
              key={idx}
              onClick={() => setSlide(idx)}
              className="flex-1 h-1.5 rounded-full overflow-hidden bg-surface-muted"
              aria-label={`Slide ${idx + 1}`}
            >
              <span
                className="block h-full bg-accent transition-all"
                style={{ width: idx <= slide ? '100%' : '0%' }}
              />
            </button>
          ))}
        </div>

        <div className="relative z-10 space-y-3 text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-accent">{current.eyebrow}</p>
          <h2 className="font-display text-3xl md:text-4xl font-bold tracking-tight">{current.title}</h2>
          <p className="font-display text-5xl font-bold py-2">{current.stat}</p>
          <p className="text-sm text-muted max-w-md mx-auto leading-relaxed">{current.subtitle}</p>
        </div>

        <div className="relative z-10 flex items-center justify-between">
          <button
            disabled={slide === 0}
            onClick={() => setSlide((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4" /> Prev
          </button>
          <span className="text-xs text-muted">
            {slide + 1} / {slides.length}
          </span>
          <button
            disabled={slide === slides.length - 1}
            onClick={() => setSlide((s) => Math.min(slides.length - 1, s + 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium disabled:opacity-30"
          >
            Next <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
