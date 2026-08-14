// Typed client for the Flask REST API (spec §6). All calls are made from the
// browser; the base URL is read from NEXT_PUBLIC_API_URL.

import type {
  AllocationResponse,
  AttributionResponse,
  Currency,
  DateFile,
  Entry,
  FxRate,
  GroupBy,
  GroupedTrendResponse,
  GrowthResponse,
  SnapshotPayload,
  TrendResponse,
  XirrResponse,
} from "./types";

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

export class ApiError extends Error {
  status: number;
  fields?: Record<string, string>;

  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fields = fields;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers || {}),
      },
      cache: "no-store",
    });
  } catch (err) {
    throw new ApiError(0, `Network error: unable to reach ${API_URL}`);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { error: text };
    }
  }

  if (!res.ok) {
    const errBody = (body || {}) as { error?: string; fields?: Record<string, string> };
    throw new ApiError(
      res.status,
      errBody.error || `Request failed with status ${res.status}`,
      errBody.fields,
    );
  }

  return body as T;
}

function qs(params: Record<string, string | undefined>): string {
  const entries = Object.entries(params).filter(
    (e): e is [string, string] => e[1] !== undefined && e[1] !== "",
  );
  if (entries.length === 0) return "";
  const sp = new URLSearchParams(entries);
  return `?${sp.toString()}`;
}

// ---- Users ----

export function getUsers(): Promise<string[]> {
  return request<string[]>("/api/users");
}

export function createUser(username: string): Promise<{ username: string }> {
  return request<{ username: string }>("/api/users", {
    method: "POST",
    body: JSON.stringify({ username }),
  });
}

// ---- Snapshots ----

export function getSnapshotDates(
  user: string,
  opts: { from?: string; to?: string } = {},
): Promise<string[]> {
  return request<string[]>(
    `/api/users/${encodeURIComponent(user)}/snapshots${qs({
      from: opts.from,
      to: opts.to,
    })}`,
  );
}

export function getSnapshot(user: string, date: string): Promise<DateFile> {
  return request<DateFile>(
    `/api/users/${encodeURIComponent(user)}/snapshots/${date}`,
  );
}

export function createSnapshot(
  user: string,
  payload: SnapshotPayload,
): Promise<Entry> {
  return request<Entry>(`/api/users/${encodeURIComponent(user)}/snapshots`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateSnapshot(
  user: string,
  date: string,
  entryId: string,
  payload: Omit<SnapshotPayload, "date">,
): Promise<Entry> {
  return request<Entry>(
    `/api/users/${encodeURIComponent(user)}/snapshots/${date}/${entryId}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    },
  );
}

export function deleteSnapshot(
  user: string,
  date: string,
  entryId: string,
): Promise<void> {
  return request<void>(
    `/api/users/${encodeURIComponent(user)}/snapshots/${date}/${entryId}`,
    { method: "DELETE" },
  );
}

// ---- Analytics ----

export function getTrend(
  user: string,
  opts: { currency: Currency; from?: string; to?: string },
): Promise<TrendResponse> {
  return request<TrendResponse>(
    `/api/users/${encodeURIComponent(user)}/analytics/trend${qs({
      currency: opts.currency,
      from: opts.from,
      to: opts.to,
    })}`,
  );
}

export function getGroupedTrend(
  user: string,
  opts: { currency: Currency; group_by: GroupBy; from?: string; to?: string },
): Promise<GroupedTrendResponse> {
  return request<GroupedTrendResponse>(
    `/api/users/${encodeURIComponent(user)}/analytics/trend${qs({
      currency: opts.currency,
      group_by: opts.group_by,
      from: opts.from,
      to: opts.to,
    })}`,
  );
}

export function getXirr(
  user: string,
  opts: { currency: Currency },
): Promise<XirrResponse> {
  return request<XirrResponse>(
    `/api/users/${encodeURIComponent(user)}/analytics/xirr${qs({
      currency: opts.currency,
    })}`,
  );
}

export function getAttribution(
  user: string,
  opts: { currency: Currency },
): Promise<AttributionResponse> {
  return request<AttributionResponse>(
    `/api/users/${encodeURIComponent(user)}/analytics/attribution${qs({
      currency: opts.currency,
    })}`,
  );
}

export function getAllocation(
  user: string,
  opts: { currency: Currency; date?: string },
): Promise<AllocationResponse> {
  return request<AllocationResponse>(
    `/api/users/${encodeURIComponent(user)}/analytics/allocation${qs({
      currency: opts.currency,
      date: opts.date,
    })}`,
  );
}

export function getGrowth(
  user: string,
  opts: { currency: Currency },
): Promise<GrowthResponse> {
  return request<GrowthResponse>(
    `/api/users/${encodeURIComponent(user)}/analytics/growth${qs({
      currency: opts.currency,
    })}`,
  );
}

// ---- FX ----

export function getFxRate(): Promise<FxRate> {
  return request<FxRate>("/api/fx/rate");
}
