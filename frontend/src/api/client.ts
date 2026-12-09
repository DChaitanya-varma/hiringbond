const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");
const API_ORIGIN = API_BASE.startsWith("http") ? new URL(API_BASE).origin : "";

export function resolveAssetUrl(path?: string | null): string {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  if (API_ORIGIN && (path.startsWith("/uploads/") || path.startsWith("/api/"))) {
    return `${API_ORIGIN}${path}`;
  }
  return path;
}

export function getToken(): string | null {
  return localStorage.getItem("jobbers_token");
}

export function setToken(token: string | null): void {
  if (token) {
    localStorage.setItem("jobbers_token", token);
  } else {
    localStorage.removeItem("jobbers_token");
  }
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit & { query?: Record<string, string | number | boolean | undefined | null> } = {}
): Promise<T> {
  const { query, headers, ...rest } = options;
  let url = `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;

  if (query) {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") {
        params.set(k, String(v));
      }
    });
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }

  const token = getToken();
  const finalHeaders: Record<string, string> = {
    ...(rest.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
    ...(headers as Record<string, string>),
  };
  if (token) {
    finalHeaders["Authorization"] = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...rest,
      headers: finalHeaders,
    });
  } catch (err: any) {
    throw new Error(
      err?.message === "Failed to fetch"
        ? "Cannot connect to backend API server (port 8000). Check that uvicorn is running."
        : err?.message || "Network request failed"
    );
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const errData = await response.json();
      if (typeof errData?.detail === "string") {
        message = errData.detail;
      } else if (Array.isArray(errData?.detail)) {
        message = errData.detail.map((e: any) => e.msg || JSON.stringify(e)).join(", ");
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatLPA(amount: number): string {
  const lpa = amount / 100000;
  return `₹${lpa % 1 === 0 ? lpa.toFixed(0) : lpa.toFixed(1)} LPA`;
}
