import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { listMembers, type MemberListRow } from '@/data/memberships';
import { membershipYear } from '@/domain/membershipYear';
import { serverDate } from '@/domain/serverClock';
import { reportFailure } from '@/report/reportFailure';

/**
 * Everyone, with this year's paid status. Read again each time the screen gets focus, so it is right after a payment
 * on the detail screen. `rows` is null until the first answer and stays while a later read is running or has failed.
 */
export function useMemberList() {
  const [rows, setRows] = useState<MemberListRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const next = await listMembers(membershipYear(serverDate()));
      if (mine !== latest.current) return;
      setRows(next);
      setFailed(false);
    } catch (e) {
      reportFailure('memberList', e);
      if (mine === latest.current) setFailed(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        latest.current++;
      };
    }, [load]),
  );

  const retry = () => {
    setFailed(false);
    void load();
  };
  return { rows, failed, retry };
}
