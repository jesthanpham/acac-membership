import { isExecRole } from '../roles';

test('execs and owners get the exec screens, members and unknown users do not', () => {
  expect([isExecRole('exec'), isExecRole('owner'), isExecRole('member'), isExecRole(undefined)]).toEqual([true, true, false, false]);
});
