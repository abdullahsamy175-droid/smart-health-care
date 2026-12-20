import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

/** A message handed over by the page before (e.g. "Results saved"), read once and then dropped from history. */
export function useArrivalNotice() {
  const location = useLocation();
  const navigate = useNavigate();
  const [notice, setNotice] = useState<string | undefined>(() => (location.state as { notice?: string } | null)?.notice);
  useEffect(() => {
    if ((location.state as { notice?: string } | null)?.notice) navigate(location.pathname + location.search, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);
  return [notice, setNotice] as const;
}
