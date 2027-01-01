import type { ReactNode } from 'react';
import { useRole } from '@/auth/useRole';
import { mayDo, type OwnerJob } from '@/domain/roles';
import { EmptyState, ScreenHeader, ScrollPage } from '@/ui/kit';

/** A page for owners. An exec who opens its address is told so. While the role isn't known yet, the page shows. */
export function OwnerOnly({ job, title, children }: { job: OwnerJob; title: string; children: ReactNode }) {
  const role = useRole();
  if (!role || mayDo(role, job)) return children;
  return (
    <ScrollPage>
      <ScreenHeader title={title} />
      <EmptyState icon="people" title="Only an owner can use this page" hint="Ask one of the club's owners to do it." />
    </ScrollPage>
  );
}
