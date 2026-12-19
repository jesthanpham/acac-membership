import { Platform, Share } from 'react-native';
import { saveTextFile } from '../saveTextFile';

const original = Platform.OS;
afterEach(() => {
  Platform.OS = original;
  jest.restoreAllMocks();
  delete (globalThis as { document?: unknown }).document;
});

describe('saveTextFile', () => {
  it('downloads through a temporary link on the web, keeping the BOM in the blob', async () => {
    Platform.OS = 'web';
    const link = { href: '', download: '', click: jest.fn(), remove: jest.fn() };
    (globalThis as { document?: unknown }).document = { createElement: jest.fn(() => link), body: { appendChild: jest.fn() } };
    let blob: Blob | undefined;
    URL.createObjectURL = jest.fn((b: Blob) => ((blob = b), 'blob:x'));
    URL.revokeObjectURL = jest.fn();
    jest.useFakeTimers();
    await saveTextFile('p.csv', '\uFEFFa,b\r\n');
    expect(link).toMatchObject({ href: 'blob:x', download: 'p.csv' });
    expect(link.click).toHaveBeenCalledTimes(1);
    expect(link.remove).toHaveBeenCalledTimes(1);
    expect(blob!.type).toBe('text/csv;charset=utf-8');
    expect(new Uint8Array(await blob!.arrayBuffer()).slice(0, 3)).toEqual(new Uint8Array([0xef, 0xbb, 0xbf]));
    jest.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
    jest.useRealTimers();
  });

  it('opens the share sheet off the web', async () => {
    Platform.OS = 'ios';
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await saveTextFile('p.csv', 'a,b');
    expect(share).toHaveBeenCalledWith({ title: 'p.csv', message: 'a,b' });
  });
});
