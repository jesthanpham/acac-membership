import { useRouter } from 'expo-router';
import { useSession } from '@/auth/useSession';
import { Button } from '@/ui/form';
import { ScreenHeader, ScrollPage } from '@/ui/kit';
import { width } from '@/ui/theme';

export default function NotFound() {
  const router = useRouter();
  const { uid } = useSession();
  return (
    <ScrollPage center max={width.form}>
      <ScreenHeader title="Page not found" sub="This link is wrong or the page has moved." />
      <Button label={uid ? 'Go to my card' : 'Go to the start page'} onPress={() => router.replace(uid ? '/' : '/welcome')} />
    </ScrollPage>
  );
}
