import { act, renderHook } from '@testing-library/react-native';
import { launchCameraAsync } from 'expo-image-picker';
import { useSelfie } from '../useSelfie';

jest.mock('expo-image-picker', () => ({ launchCameraAsync: jest.fn(), launchImageLibraryAsync: jest.fn(), CameraType: { front: 'front' } }));
const revoke = jest.fn();
beforeEach(() => {
  revoke.mockClear();
  URL.revokeObjectURL = revoke;
});
const freed = () => revoke.mock.calls.flat();

test('a picked photo is freed when it is retaken, cleared or left behind', async () => {
  const hook = await renderHook(() => useSelfie());
  const take = async (uri: string) => {
    (launchCameraAsync as jest.Mock).mockResolvedValueOnce({ canceled: false, assets: [{ uri, width: 100 }] });
    await act(async () => void (await hook.result.current.take()));
  };
  await take('blob:1');
  expect(freed()).toEqual([]);
  await take('blob:2');
  expect(freed()).toEqual(['blob:1']);
  await act(async () => hook.result.current.clear());
  expect(freed()).toEqual(['blob:1', 'blob:2']);
  await take('blob:3');
  await hook.unmount();
  expect(freed()).toEqual(['blob:1', 'blob:2', 'blob:3']);
});
