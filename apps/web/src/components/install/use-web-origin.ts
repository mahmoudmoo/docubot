import { useSyncExternalStore } from 'react';

const subscribe = () => () => undefined;

/**
 * The origin this app is served from (where `/widget.js` lives), read from the browser so the
 * snippet is right on production, previews and localhost without a configured host. Empty during
 * server rendering and hydration, then the real origin.
 */
export function useWebOrigin(): string {
  return useSyncExternalStore(
    subscribe,
    () => window.location.origin,
    () => '',
  );
}
