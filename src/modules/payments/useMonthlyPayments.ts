import { useEffect, useState } from "react";
import type { MonthlyPayment } from "../../../backend/accounts/recurring-payments";
import { paymentError } from "./format";

export type PaymentsList = { rows: MonthlyPayment[] } | { error: string };

export function useMonthlyPayments(month: string | undefined, refresh: number) {
  const [version, setVersion] = useState(0);
  const [list, setList] = useState<{
    month: string;
    refresh: number;
    version: number;
    result: PaymentsList;
  }>();

  useEffect(() => {
    if (!month) return;
    let active = true;
    void window.ipcRenderer
      .invoke<MonthlyPayment[]>("payments:list", month)
      .then(
        (rows) => {
          if (active) setList({ month, refresh, version, result: { rows } });
        },
        (error: unknown) => {
          if (active)
            setList({
              month,
              refresh,
              version,
              result: { error: paymentError(error) },
            });
        },
      );
    return () => {
      active = false;
    };
  }, [month, refresh, version]);

  const selectedList = list?.month === month ? list : undefined;
  return {
    rows:
      selectedList && "rows" in selectedList.result
        ? selectedList.result.rows
        : undefined,
    currentList:
      selectedList?.version === version && selectedList.refresh === refresh
        ? selectedList.result
        : undefined,
    reload: () => setVersion((value) => value + 1),
  };
}
