import { signal, unlockSound } from '../feedback';

const realWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
afterEach(() => {
  if (realWindow) Object.defineProperty(globalThis, 'window', realWindow);
});

test('is silent until a tap unlocks sound, then a member sounds higher than anything else', () => {
  const played: number[] = [];
  class FakeAudio {
    state = 'suspended';
    currentTime = 0;
    destination = {};
    resume = async () => void (this.state = 'running');
    createGain = () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (to: unknown) => to });
    createOscillator = () => {
      const tone = { type: '', frequency: { value: 0 }, connect: (to: unknown) => to, start: () => void played.push(tone.frequency.value), stop() {} };
      return tone;
    };
  }
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { AudioContext: FakeAudio } });
  signal('member');
  expect(played).toEqual([]);
  unlockSound();
  signal('member');
  signal('duplicate');
  signal('no-photo');
  const [ok, ...notOk] = played;
  expect(notOk).toHaveLength(2);
  notOk.forEach((f) => expect(f).toBeLessThan(ok));
});
