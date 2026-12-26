'use client';

import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { AuthUserDto } from '@pakkaxi/shared';
import { apiFetch } from '@/lib/api';
import { useUiStore } from '@/stores/ui-store';

export function useCurrentUser() {
  return useQuery<{ user: AuthUserDto | null }>({
    queryKey: ['auth', 'me'],
    queryFn: () => apiFetch<{ user: AuthUserDto | null }>('/auth/session'),
    staleTime: 60_000,
    retry: false,
  });
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            staleTime: 30_000,
          },
        },
      }),
  );
  const setTheme = useUiStore((s) => s.setTheme);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('pakkaxi-theme');
      if (saved === 'light' || saved === 'dark') {
        setTheme(saved);
      } else {
        setTheme('dark');
      }
    } catch {
      setTheme('dark');
    }
  }, [setTheme]);

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
