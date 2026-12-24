/** What the native preset gives every mocked component as its methods. */
const { focus } = jest.requireActual('@react-native/jest-preset/jest/MockNativeMethods').default as { focus: jest.Mock };

/** The accessibility labels of everything that was given focus, in order. The native test renderer keeps no active element. */
export const focused = (): string[] => focus.mock.contexts.map((el) => (el as { props: { accessibilityLabel: string } }).props.accessibilityLabel);
export const clearFocused = () => void focus.mockClear();
