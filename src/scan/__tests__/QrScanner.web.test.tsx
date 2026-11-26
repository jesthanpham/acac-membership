import { act, create } from 'react-test-renderer';
import { QrScanner } from '../QrScanner.web';

const mockInstances: { pause: jest.Mock; stop: jest.Mock; destroy: jest.Mock; start: jest.Mock }[] = [];
jest.mock('qr-scanner', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => {
    const inst = {
      pause: jest.fn(async () => true),
      stop: jest.fn(),
      destroy: jest.fn(),
      start: jest.fn(async () => {}),
    };
    mockInstances.push(inst);
    return inst;
  }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

test('unmount stops the stream immediately and destroys the scanner', async () => {
  let tree!: ReturnType<typeof create>;
  await act(async () => {
    tree = create(<QrScanner onScan={() => {}} />, { createNodeMock: () => ({}) });
  });
  const inst = mockInstances[0];
  expect(inst.start).toHaveBeenCalled();
  await act(async () => tree.unmount());
  expect(inst.pause).toHaveBeenCalledWith(true);
  expect(inst.destroy).toHaveBeenCalledTimes(1);
});
