'use client';

import { useMemo } from 'react';

import { useRouter } from '@/i18n/navigation';

import { type ApiClient, createApiClient } from './client';

/**
 * The API client for client components: an unrecoverable session sends the user to log in.
 * Memoised on the (stable) router, so effects that depend on the client run once and every
 * request of a component shares one single-flight refresh.
 */
export function useApiClient(): ApiClient {
  const router = useRouter();
  return useMemo(
    () =>
      createApiClient({
        onSessionExpired: () => {
          router.replace('/login');
        },
      }),
    [router],
  );
}
