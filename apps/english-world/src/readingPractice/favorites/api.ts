import request from "@font/api";

type Favorite = {
  id: string;
  type: "single" | "tfng";
  stem: string;
  sentences: string[];
  url: string | null;
  savedAt: string;
  mastered: boolean;
};

export type Summary = Favorite & { attemptCount: number };
export type Question = Favorite & { options: string[] };
export type Review = Question & {
  key: number;
  refs: number[];
  why: string;
  attempts: { choice: number; at: string }[];
};

const root = "/browser-reading/favorites";

function get<T>(path: string, signal: AbortSignal) {
  return request<T>({ url: root + path, method: "GET", config: { signal, suppressErrorMessage: true } });
}

function post<T>(path: string, data: object, signal: AbortSignal) {
  return request<T>({ url: root + path, method: "POST", data, config: { signal, suppressErrorMessage: true } });
}

export const listFavorites = (signal: AbortSignal) => get<{ items: Summary[] }>("", signal);
export const getQuestion = (id: string, signal: AbortSignal) => get<Question>(`/${id}`, signal);
export const getReview = (id: string, signal: AbortSignal) => get<Review>(`/${id}/review`, signal);

export const submitAttempt = (id: string, choice: number, requestId: string, signal: AbortSignal) =>
  post<Review>(`/${id}/attempt`, { choice, requestId }, signal);

export const changeFavorite = (id: string, data: { saved: boolean } | { mastered: boolean }, signal: AbortSignal) =>
  post<{ saved: boolean; mastered: boolean }>(`/${id}/state`, data, signal);
