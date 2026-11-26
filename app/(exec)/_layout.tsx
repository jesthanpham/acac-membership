import { Stack } from 'expo-router';

// Without this the group has no index, so the Members tab opened on whichever route sorts first (`import`).
export const unstable_settings = { initialRouteName: 'members/index' };

export default function ExecLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
