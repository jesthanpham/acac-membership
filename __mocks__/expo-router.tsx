import type { ReactNode } from 'react';
import { Text } from 'react-native';

export const Link = ({ children }: { children: ReactNode }) => <Text>{children}</Text>;
export const useRouter = () => ({ replace: jest.fn(), push: jest.fn() });
export const useIsFocused = () => true;
