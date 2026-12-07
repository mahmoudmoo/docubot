import { Suspense } from 'react';

import { ConversationsView } from '@/components/conversations/conversations-view';

export default function Page() {
  // `useSearchParams` needs a Suspense boundary above it.
  return (
    <Suspense>
      <ConversationsView />
    </Suspense>
  );
}
