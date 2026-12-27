import { createContext, useContext, useLayoutEffect } from "react";

export const WritingFocusContext = createContext<(active: boolean) => void>(() => {});

export function useWritingFocus(active: boolean) {
  const setFocused = useContext(WritingFocusContext);
  useLayoutEffect(() => {
    setFocused(active);
    return () => setFocused(false);
  }, [active, setFocused]);
}
