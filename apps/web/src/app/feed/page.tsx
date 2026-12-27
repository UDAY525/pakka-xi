'use client';

import { useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { FeedSection } from '@/components/feed/feed-section';
import { cn } from '@/lib/utils';

export default function FeedPage() {
  const [tab, setTab] = useState<'community' | 'following'>('community');

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <MessageSquare className="h-6 w-6 text-accent" />
          Feed
        </h1>
        <p className="text-sm text-muted">
          Chronological cricket banter, polls, and match reactions. Private room posts stay strictly inside their rooms.
        </p>
      </div>

      <div className="flex items-center gap-1.5">
        {(['community', 'following'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              'px-4 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors',
              tab === t
                ? 'bg-accent text-accent-fg'
                : 'border border-border bg-surface text-muted hover:text-fg',
            )}
          >
            {t}
          </button>
        ))}
      </div>

      <FeedSection tab={tab} />
    </div>
  );
}
