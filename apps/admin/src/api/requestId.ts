export const requestId = (scope: "reading" | "schedule") =>
  `${scope}-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
