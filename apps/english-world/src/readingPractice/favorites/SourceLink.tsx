import { ExportOutlined } from "@ant-design/icons";

function containsCredentials(address: string) {
  if (/https?:\/\/[^/?#\s]*@/i.test(address) ||
      /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(address) ||
      /\/(?:access[_-]?token|token|password|secret|auth|session|jsessionid|phpsessid|asp\.?net[_-]?sessionid|sessid|api[_-]?key)[/:=]/i.test(address) ||
      /\bbearer[\s+]+[a-z0-9_-]+/i.test(address)) return true;

  for (const match of address.matchAll(/[?&#;!]([^?&#;=]+)=/g)) {
    const key = match[1].toLowerCase().replace(/[^a-z0-9]/g, "");
    if (/token|secret|password|passwd|credential|signature|apikey|accesskey|authorization|session(?:id|key)$|sessid$/.test(key) ||
        /^(?:session(?:id|key)?|jsessionid|phpsessid|aspnetsessionid|sessid|auth(?:code|key|user)?|code|sig|jwt|sid|key|ticket|xamz.*|xgoog.*)$/.test(key)) return true;
  }
  return false;
}

// Reject credentials even in old bookmarks with nested redirects or hash parameters.
function safeArticleUrl(address: string | null) {
  if (!address || !/^https?:\/\//i.test(address) || address.includes("\\") ||
      Array.from(address).some(char => char.charCodeAt(0) < 32)) return null;
  try {
    const source = new URL(address);
    if (source.username || source.password || source.href.length > 4096) return null;
    for (const [name, value] of source.searchParams) {
      if (/^(expires|exp)$/i.test(name) && /^\d{10,13}$/.test(value) &&
          Number(value) * (value.length < 13 ? 1000 : 1) <= Date.now()) return null;
    }
    let decoded = address;
    for (let depth = 0; depth < 4; depth++) {
      if (containsCredentials(decoded)) return null;
      if (!/%[a-f0-9]{2}/i.test(decoded)) break;
      if (depth === 3) return null;
      decoded = decodeURIComponent(decoded);
    }
    return source.href;
  } catch {
    return null;
  }
}

export function SourceLink({ url }: { url: string | null }) {
  const href = safeArticleUrl(url);
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" title="在新标签页打开原文章">
      阅读原文 <ExportOutlined aria-hidden="true" />
    </a>
  ) : <span className="rf-muted">仅存原段</span>;
}
