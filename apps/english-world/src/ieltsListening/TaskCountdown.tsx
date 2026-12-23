import { useEffect, useState } from "react";

function secondsLeft(until: number) {
  return Math.max(0, Math.ceil((until - Date.now()) / 1000));
}

export function TaskCountdown({ until }: { until: number }) {
  const [seconds, setSeconds] = useState(() => secondsLeft(until));
  useEffect(() => {
    const timer = window.setInterval(() => {
      const remaining = secondsLeft(until);
      setSeconds(remaining);
      if (!remaining) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [until]);
  return seconds > 0 ? <>，约 {seconds} 秒后自动继续</> : null;
}
