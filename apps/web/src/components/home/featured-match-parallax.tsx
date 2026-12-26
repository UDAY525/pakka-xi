'use client';

import { useRef } from 'react';
import Link from 'next/link';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { ArrowRight, Calendar, MapPin, Radio } from 'lucide-react';
import { formatCountdown, formatISTTimeOnly, type MatchSummaryDto } from '@pakkaxi/shared';

interface Props {
  match: MatchSummaryDto | null;
  isSimulated: boolean;
}

/**
 * The ONLY parallax section across the entire PakkaXI interface.
 * Uses subtle scroll-linked transforms on layered pitch geometry and ambient floodlight glow.
 * Automatically flattens when prefers-reduced-motion is enabled.
 */
export function FeaturedMatchParallax({ match, isSimulated }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const prefersReduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start start', 'end start'],
  });

  const bgGlowY = useTransform(scrollYProgress, [0, 1], prefersReduced ? [0, 0] : [0, 56]);
  const pitchLinesY = useTransform(scrollYProgress, [0, 1], prefersReduced ? [0, 0] : [0, 32]);
  const contentY = useTransform(scrollYProgress, [0, 1], prefersReduced ? [0, 0] : [0, -14]);

  return (
    <section
      ref={containerRef}
      className="relative overflow-hidden rounded-2xl border border-border bg-surface px-6 py-10 md:px-10 md:py-14"
    >
      {/* Parallax Layer 1: subtle stadium floodlight glow */}
      <motion.div
        style={{ y: bgGlowY }}
        aria-hidden
        className="pointer-events-none absolute -top-24 left-1/2 h-72 w-[36rem] -translate-x-1/2 rounded-full opacity-25 blur-3xl"
      >
        <div
          className="h-full w-full rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(163,230,53,0.42) 0%, rgba(56,189,248,0.16) 50%, transparent 75%)',
          }}
        />
      </motion.div>

      {/* Parallax Layer 2: minimal geometric pitch lines */}
      <motion.svg
        style={{ y: pitchLinesY }}
        aria-hidden
        viewBox="0 0 800 320"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.07] dark:opacity-[0.09]"
        preserveAspectRatio="xMidYMid slice"
      >
        <ellipse cx="400" cy="180" rx="340" ry="130" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <ellipse cx="400" cy="180" rx="180" ry="70" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="6 6" />
        <rect x="372" y="138" width="56" height="84" rx="4" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <line x1="362" y1="150" x2="438" y2="150" stroke="currentColor" strokeWidth="1" />
        <line x1="362" y1="210" x2="438" y2="210" stroke="currentColor" strokeWidth="1" />
      </motion.svg>

      {/* Foreground Content */}
      <motion.div style={{ y: contentY }} className="relative z-10 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="space-y-4 max-w-xl">
          <div className="flex flex-wrap items-center gap-2">
            {match?.status === 'LIVE' ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-3 py-1 text-xs font-semibold text-red-400">
                <Radio className="h-3.5 w-3.5 animate-pulse" />
                LIVE NOW
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-accent/15 px-3 py-1 text-xs font-semibold text-accent">
                Featured Match
              </span>
            )}
            {isSimulated && (
              <span className="inline-flex items-center rounded-full border border-border bg-surface-muted px-2.5 py-1 text-[11px] font-medium text-muted">
                Mock Data · IPL 2027 (Simulated)
              </span>
            )}
          </div>

          <div className="space-y-1">
            <h1 className="font-display text-3xl font-bold tracking-tight md:text-4xl">
              {match ? `${match.homeTeam.shortName} vs ${match.awayTeam.shortName}` : 'PakkaXI'}
            </h1>
            <p className="text-sm text-muted md:text-base">
              Predict. Compete. Banter. Repeat. Call winners, compete in private rooms, and unlock holographic achievement cards.
            </p>
          </div>

          {match && (
            <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" />
                {match.venue.name}, {match.venue.city}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                {match.status === 'LIVE'
                  ? match.homeScoreText || 'In progress'
                  : `${formatISTTimeOnly(match.startTimeUtc)} · Locks in ${formatCountdown(match.lockAtUtc)}`}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Link
            href="/matches"
            className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-fg hover:opacity-90 transition-opacity"
          >
            <span>Open Match Centre</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/rooms"
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-muted/60 px-4 py-2.5 text-sm font-medium text-fg hover:bg-surface-muted transition-colors"
          >
            Explore Rooms
          </Link>
        </div>
      </motion.div>
    </section>
  );
}
