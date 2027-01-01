import { isExecRole, mayDo } from '../roles';

test('execs and owners get the exec screens, members and unknown users do not', () => {
  expect([isExecRole('exec'), isExecRole('owner'), isExecRole('member'), isExecRole(undefined)]).toEqual([true, true, false, false]);
});

test('owner jobs are for owners only', () => {
  const roles = ['owner', 'exec', 'member', undefined] as const;
  for (const job of ['importList', 'exportPayments', 'editEvents', 'editPartners', 'undoAnyPayment'] as const) {
    expect(roles.map((r) => mayDo(r, job))).toEqual([true, false, false, false]);
  }
});
