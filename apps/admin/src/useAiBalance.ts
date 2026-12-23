import { useState, useEffect } from "react";
import { aiFetch, type Provider } from "./api/aiServices";
export type AccountBalance = {
  status: "ok" | "unconfigured" | "unavailable";
  balances?: { currency: "CNY" | "USD"; total: string; granted?: string; toppedUp?: string }[];
  checkedAt?: string;
  available?: boolean;
  source?: "environment" | "saved";
  message?: string;
};

export function useBalance(provider: Provider, revision: number) {
  const [state, setState] = useState<{ revision: number; data: AccountBalance }>();
  useEffect(() => {
    let current = true;
    void aiFetch<AccountBalance>(`/${provider}/balance`)
      .then((data) => {
        if (current) setState({ revision, data });
      })
      .catch(() => {
        if (current)
          setState({
            revision,
            data: { status: "unavailable", message: "余额查询失败，请稍后刷新。" },
          });
      });
    return () => {
      current = false;
    };
  }, [provider, revision]);
  return state?.revision === revision ? state.data : undefined;
}
