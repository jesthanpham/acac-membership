import { useRouter } from 'expo-router';
import { Button } from '@/ui/form';
import { ScreenHeader, ScrollPage } from '@/ui/kit';
import { width } from '@/ui/theme';

export default function NotFound() {
  const router = useRouter();
  return (
    <ScrollPage center max={width.form}>
      <ScreenHeader title="Page not found" sub="This link is wrong or the page has moved." />
      <Button label="Go to my card" onPress={() => router.replace('/')} />
    </ScrollPage>
  );
}
