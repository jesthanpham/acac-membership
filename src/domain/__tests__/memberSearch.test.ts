import { filterMembers, matchesSearch } from '../memberSearch';

const p = (name: string, email = 'someone@x.ca') => ({ name, email });

test.each([
  ['Ann Lee', 'lee'],
  ['Ann Lee', 'le an'],
  ['Renée Müller', 'renee mul'],
  ['Renee Muller', 'RENÉE'],
  ['Đặng Thị Ánh', 'dang anh'],
  ['Jean-Luc Roy', 'luc'],
  ['Jean-Luc Roy', 'jean-luc'],
  ["Sean O'Brien", 'obrien'],
  ['Sean O’Brien', "o'br"],
  ['王 小明', '小'],
])('%s is found by "%s"', (name, q) => {
  expect(matchesSearch(p(name), q)).toBe(true);
});

test.each([
  ['Ann Lee', 'nn'],
  ['Ann Lee', 'ann wu'],
  ['Ann Lee', '-'],
])('%s is not found by "%s"', (name, q) => {
  expect(matchesSearch(p(name), q)).toBe(false);
});

test('any part of the email matches, also together with a name', () => {
  const ann = p('Ann Lee', 'al99@cmail.carleton.ca');
  expect(matchesSearch(ann, 'CMAIL')).toBe(true);
  expect(matchesSearch(ann, 'ann l99@')).toBe(true);
  expect(matchesSearch(ann, 'gmail')).toBe(false);
});

test('filterMembers keeps the order, and an empty query keeps everyone', () => {
  const rows = [p('Bo Lee'), p('Ann Wu'), p('Lee Ann')];
  expect(filterMembers(rows, ' ')).toEqual(rows);
  expect(filterMembers(rows, 'lee')).toEqual([rows[0], rows[2]]);
});
