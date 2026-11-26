import type { Href } from 'expo-router';
import { goBack } from '../goBack';

const router = (canGoBack: boolean) => ({ canGoBack: jest.fn(() => canGoBack), back: jest.fn(), replace: jest.fn() });

test('goes back when there is history', () => {
  const r = router(true);
  goBack(r);
  expect(r.back).toHaveBeenCalled();
  expect(r.replace).not.toHaveBeenCalled();
});

test('with no history (opened straight on this screen) replaces with the members list', () => {
  const r = router(false);
  goBack(r);
  expect(r.back).not.toHaveBeenCalled();
  expect(r.replace).toHaveBeenCalledWith('/members');
});

test('takes another fallback', () => {
  const r = router(false);
  goBack(r, '/events' as Href);
  expect(r.replace).toHaveBeenCalledWith('/events');
});
