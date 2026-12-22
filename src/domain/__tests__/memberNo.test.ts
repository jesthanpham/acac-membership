import { formatMemberNo } from '../memberNo';

test('pads a member number to four digits, and has nothing for no number', () => {
  expect([1, 142, 9999, 12345].map(formatMemberNo)).toEqual(['0001', '0142', '9999', '12345']);
  expect([null, undefined].map(formatMemberNo)).toEqual([null, null]);
});
