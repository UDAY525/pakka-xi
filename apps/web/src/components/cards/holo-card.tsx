'use client';

import { useState } from 'react';
import { Award, Download, Lock, RotateCcw, Sparkles, Star } from 'lucide-react';
import type { AchievementCollectionItemDto, AchievementRarity } from '@pakkaxi/shared';
import { cn } from '@/lib/utils';

const RARITY_META: Record<
  AchievementRarity,
  { badge: string; glow: string; border: string; accentHex: string; bgHex: string }
> = {
  COMMON: {
    badge: 'text-slate-200 bg-slate-500/20',
    glow: 'rgba(148,163,184,0.22)',
    border: 'rgba(148,163,184,0.45)',
    accentHex: '#cbd5e1',
    bgHex: '#1e293b',
  },
  RARE: {
    badge: 'text-sky-200 bg-sky-500/20',
    glow: 'rgba(56,189,248,0.3)',
    border: 'rgba(56,189,248,0.55)',
    accentHex: '#38bdf8',
    bgHex: '#0c2740',
  },
  EPIC: {
    badge: 'text-purple-200 bg-purple-500/20',
    glow: 'rgba(168,85,247,0.35)',
    border: 'rgba(192,132,252,0.6)',
    accentHex: '#c084fc',
    bgHex: '#281542',
  },
  LEGENDARY: {
    badge: 'text-amber-200 bg-amber-500/20',
    glow: 'rgba(245,158,11,0.42)',
    border: 'rgba(251,191,36,0.72)',
    accentHex: '#fbbf24',
    bgHex: '#3a2208',
  },
  MYTHIC: {
    badge: 'text-lime-200 bg-lime-500/20',
    glow: 'rgba(163,230,53,0.48)',
    border: 'rgba(163,230,53,0.85)',
    accentHex: '#a3e635',
    bgHex: '#172909',
  },
};

export function exportHoloCardPng(card: AchievementCollectionItemDto) {
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 840;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const meta = RARITY_META[card.rarity];
  const grad = ctx.createLinearGradient(0, 0, 600, 840);
  grad.addColorStop(0, '#0b1020');
  grad.addColorStop(0.5, meta.bgHex);
  grad.addColorStop(1, '#090d16');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 600, 840);

  ctx.strokeStyle = meta.accentHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(26, 26, 548, 788);

  // Subtle geometric cricket pitch emblem
  ctx.strokeStyle = `${meta.accentHex}44`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(300, 320, 140, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeRect(268, 220, 64, 200);

  ctx.fillStyle = meta.accentHex;
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`PAKKAXI · ${card.rarity}`, 300, 108);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 46px system-ui, sans-serif';
  ctx.fillText(card.name, 300, 565);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '24px system-ui, sans-serif';
  const words = card.description.split(' ');
  let line = '';
  let y = 625;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > 460) {
      ctx.fillText(line, 300, y);
      line = w;
      y += 34;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, 300, y);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(
    card.unlocked && card.unlockedAt
      ? `Unlocked ${new Date(card.unlockedAt).toLocaleDateString('en-IN')}`
      : `Progress: ${card.currentValue}/${card.targetValue}`,
    300,
    760,
  );

  const link = document.createElement('a');
  link.download = `pakkaxi-${card.code.toLowerCase()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

interface Props {
  card: AchievementCollectionItemDto;
  interactive?: boolean;
  onToggleShowcase?: () => void;
  showActions?: boolean;
}

export function HoloCard({ card, interactive = true, onToggleShowcase, showActions = false }: Props) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50 });
  const [flipped, setFlipped] = useState(false);

  const meta = RARITY_META[card.rarity];
  const pct = card.targetValue > 0 ? Math.min(100, Math.round((card.currentValue / card.targetValue) * 100)) : 0;

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!interactive) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 12,
      ry: (px - 0.5) * 12,
      gx: px * 100,
      gy: py * 100,
    });
  }

  function onPointerLeave() {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50 });
  }

  return (
    <div className="space-y-2.5">
      <div
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        onClick={() => interactive && setFlipped((v) => !v)}
        className={cn(
          'relative rounded-2xl p-[1.5px] transition-transform duration-150 cursor-pointer select-none',
          !card.unlocked && 'opacity-75 saturate-50',
        )}
        style={{
          transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          background: `linear-gradient(135deg, ${meta.border}, rgba(255,255,255,0.12), ${meta.border})`,
          boxShadow: card.unlocked ? `0 10px 30px -12px ${meta.glow}` : undefined,
        }}
      >
        {/* Foil Reflection Overlay */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-2xl opacity-40 mix-blend-screen transition-opacity"
          style={{
            background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, ${meta.accentHex}55 0%, transparent 55%)`,
          }}
        />

        <div className="relative rounded-[14px] bg-surface p-5 min-h-[240px] flex flex-col justify-between gap-4 overflow-hidden">
          {!flipped ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className={cn('rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-wider', meta.badge)}>
                  {card.rarity}
                </span>
                <div className="flex items-center gap-1.5">
                  {card.isShowcased && <Star className="h-3.5 w-3.5 text-amber-400 fill-amber-400" />}
                  {card.unlocked ? (
                    <Sparkles className="h-4 w-4" style={{ color: meta.accentHex }} />
                  ) : (
                    <Lock className="h-4 w-4 text-muted" />
                  )}
                </div>
              </div>

              {/* Original geometric cricket emblem */}
              <div className="flex items-center justify-center py-2">
                <div
                  className="h-16 w-16 rounded-2xl flex items-center justify-center border"
                  style={{
                    borderColor: `${meta.accentHex}55`,
                    background: `radial-gradient(circle, ${meta.glow} 0%, transparent 72%)`,
                  }}
                >
                  <Award className="h-8 w-8" style={{ color: meta.accentHex }} />
                </div>
              </div>

              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-bold leading-tight">{card.name}</h3>
                <p className="text-xs text-muted leading-relaxed line-clamp-2">{card.description}</p>
              </div>

              <div className="space-y-1.5">
                <div className="h-1.5 rounded-full bg-surface-muted overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${pct}%`, backgroundColor: meta.accentHex }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-muted">
                  <span>{card.unlocked ? 'Unlocked' : `${card.currentValue}/${card.targetValue}`}</span>
                  <span>Tap to flip</span>
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-col justify-between h-full min-h-[200px] gap-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Card Details</span>
                <RotateCcw className="h-3.5 w-3.5 text-muted" />
              </div>
              <div className="space-y-2 text-xs">
                <p className="font-display text-base font-bold">{card.name}</p>
                <p className="text-muted"><strong>Unlock criteria:</strong> {card.description}</p>
                <p className="text-muted">
                  <strong>Status:</strong>{' '}
                  {card.unlocked && card.unlockedAt
                    ? `Earned on ${new Date(card.unlockedAt).toLocaleDateString('en-IN')}`
                    : `In progress (${card.currentValue}/${card.targetValue})`}
                </p>
                <p className="text-muted"><strong>Season:</strong> IPL 2027 · Original Collectible</p>
              </div>
              <div className="text-[10px] text-muted">PakkaXI · Predict. Compete. Banter. Repeat.</div>
            </div>
          )}
        </div>
      </div>

      {showActions && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportHoloCardPng(card)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-muted px-2.5 py-1.5 text-[11px] font-medium hover:border-accent/40"
          >
            <Download className="h-3 w-3" /> Save PNG
          </button>
          {card.unlocked && onToggleShowcase && (
            <button
              type="button"
              onClick={onToggleShowcase}
              className={cn(
                'flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium',
                card.isShowcased
                  ? 'border-accent bg-accent/15 text-accent'
                  : 'border-border bg-surface hover:border-accent/40',
              )}
            >
              <Star className="h-3 w-3" /> {card.isShowcased ? 'Showcased' : 'Showcase'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
