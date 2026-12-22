import { useRouter, type Href } from 'expo-router';
import { Button } from '@/ui/form';
import { FormScreen } from '@/ui/kit';

export default function Welcome() {
  const router = useRouter();
  return (
    <FormScreen title="Your membership card" intro="New here? Join and get your card. Already have an account? Sign in.">
      <Button label="Join ACAC" onPress={() => router.push('/sign-up' as Href)} />
      <Button secondary label="Sign in" onPress={() => router.push('/sign-in' as Href)} />
    </FormScreen>
  );
}
