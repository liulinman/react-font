export const mobileJournalPath = "/mobile/tools/journal";

export function isMobileJournal(pathname: string) {
  return pathname.replace(/\/+$/, "").toLowerCase() === mobileJournalPath;
}
