// Helper to compute and format the stable public URL for workers

export const PUBLIC_SHARED_URL_FALLBACK = "https://ais-pre-fcwgbb3enlny5mn4q7poqn-610187272909.europe-west2.run.app";

export function getPublicAppUrl(): string {
  if (typeof window === "undefined") {
    return PUBLIC_SHARED_URL_FALLBACK;
  }

  // 1. Check if user configured a custom URL in localStorage
  try {
    const custom = localStorage.getItem("agro_custom_public_url");
    if (custom && custom.trim().startsWith("http")) {
      return custom.trim().replace(/\/+$/, "");
    }
  } catch (e) {}

  const origin = window.location.origin;

  // 2. If running inside AI Studio development preview (ais-dev-...),
  // replace with the public pre-shared URL (ais-pre-...) to avoid Error 403 Forbidden on external devices
  if (origin.includes("ais-dev-")) {
    return origin.replace("ais-dev-", "ais-pre-");
  }

  if (origin.startsWith("http")) {
    return origin.replace(/\/+$/, "");
  }

  return PUBLIC_SHARED_URL_FALLBACK;
}

export function isDevUrl(url: string): boolean {
  return url.includes("ais-dev-");
}

export function getWorkerDirectUrl(usernameOrId: string, baseUrl?: string): string {
  const base = baseUrl || getPublicAppUrl();
  const cleanBase = base.replace(/\/+$/, "");
  return `${cleanBase}/?operario=${encodeURIComponent(usernameOrId)}`;
}
