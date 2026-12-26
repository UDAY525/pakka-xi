import { MessageSquare } from 'lucide-react';
import Link from 'next/link';

export default function FeedPage() {
  return (
    <div className="max-w-xl mx-auto py-16 text-center space-y-4">
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-surface border border-border text-accent">
        <MessageSquare className="h-5 w-5" />
      </span>
      <h1 className="font-display text-2xl font-bold">Social Feed</h1>
      <p className="text-sm text-muted leading-relaxed">
        The chronological Following, Community, Room, and Match feeds — with polls, memes, comments, and real-time room chat — are scheduled for <strong>Phase 3</strong>.
      </p>
      <div className="pt-2">
        <Link
          href="/rooms"
          className="inline-flex items-center rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium hover:border-accent/50"
        >
          Explore Rooms in the meantime
        </Link>
      </div>
    </div>
  );
}
