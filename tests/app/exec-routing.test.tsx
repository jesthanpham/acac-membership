// The repo's __mocks__/expo-router stubs the router for screen tests; this one needs the real one.
jest.unmock('expo-router');
import { act, fireEvent, screen } from '@testing-library/react-native';
import { Stack } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { renderRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';
import * as execLayout from '../../app/(exec)/_layout';

const page = (label: string) => {
  const P = () => <Text>{`page:${label}`}</Text>;
  return P;
};

const routes = () => ({
  _layout: () => (
    <Tabs screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="(member)" options={{ title: 'My card' }} />
      <Tabs.Screen name="(exec)" options={{ title: 'Members' }} />
    </Tabs>
  ),
  '(member)/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
  '(member)/index': page('card'),
  '(exec)/_layout': execLayout, // the module, so unstable_settings is read too
  '(exec)/events/[id]': page('event'),
  '(exec)/events/[id]/scan': page('door'),
  '(exec)/events/index': page('events'),
  '(exec)/import': page('import'),
  '(exec)/manage-partners': page('manage-partners'),
  '(exec)/members/[uid]': page('member'),
  '(exec)/members/index': page('members'),
  '(exec)/scan-member': page('scan-member'),
});

test('the Members tab lands on the members list', async () => {
  await renderRouter(routes(), { initialUrl: '/' });
  expect(screen.getByText('page:card')).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByLabelText(/^Members, tab/)));
  expect(screen.getByText('page:members')).toBeTruthy();
});
