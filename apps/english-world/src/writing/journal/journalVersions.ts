import type { Draft, Entry } from "./journalApi";

// A JSON column may return object fields in a different order. Keep the order
// of blocks, marks and attachments, including each asset ID, caption and size.
function serialized(format: Draft["format"]) {
  return JSON.stringify(format ?? null, (_, value) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      return value;
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, value[key]]),
    );
  });
}

export function sameDraft(a: Draft, b: Draft) {
  return (
    a.title === b.title &&
    a.body === b.body &&
    (a.format === b.format || serialized(a.format) === serialized(b.format))
  );
}

export function sameVersion(base: Entry, candidate: Entry) {
  return (
    candidate.date === base.date &&
    candidate.version === base.version &&
    candidate.exists === base.exists &&
    sameDraft(base, candidate)
  );
}

export function confirmsSave(base: Entry, sent: Draft, candidate: Entry) {
  return (
    candidate.date === base.date &&
    candidate.version === base.version + 1 &&
    candidate.exists &&
    sameDraft(sent, candidate)
  );
}

export function confirmsRemoval(base: Entry, candidate: Entry) {
  return (
    candidate.date === base.date &&
    candidate.version === base.version + 1 &&
    !candidate.exists &&
    !candidate.title &&
    !candidate.body &&
    !candidate.format &&
    !candidate.assets?.length
  );
}
