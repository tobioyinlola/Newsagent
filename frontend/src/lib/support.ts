import { getToken as customerToken } from "./auth";

export type Attachment = { id: string; filename: string; url: string };
export type Msg = { id: string; kind: "customer" | "staff" | "system"; name: string; body: string; internal: boolean; created_at: string; attachments: Attachment[] };
export type Ticket = { id: string; number: number; code: string; subject: string; category: string; status: "open" | "pending" | "solved"; priority: "normal" | "high"; assignee: string | null; requester_email: string; requester_name: string; source: string; last_message_at: string; created_at: string; customer_unread: boolean; needs_reply: boolean };
export type Thread = { ticket: Ticket; messages: Msg[]; customer?: { workspace_id: string; name: string; credits: string; country: string | null; since: string } | null };
export type Page<T> = { items: T[]; total: number };

export const CATEGORIES: [string, string][] = [["video", "A video"], ["billing", "Credits and payments"], ["distribution", "Press distribution"], ["account", "My account"], ["other", "Something else"]];
export const STATUS_LABEL: Record<string, string> = { open: "Open", pending: "Waiting for you", solved: "Solved" };

export type Who = "customer" | "guest" | "admin";
async function call<T>(who: Who, path: string, method = "GET", data?: unknown, adminToken?: () => string | null): Promise<T> {
  const token = who === "customer" ? customerToken() : who === "admin" ? adminToken?.() : null;
  const r = await fetch(`${import.meta.env.VITE_API_URL ?? ""}${path}`, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status === 429 ? "You’re doing that a lot. Please wait a few minutes and try again." : typeof body.detail === "string" ? body.detail : "Something went wrong. Please try again.");
  return body as T;
}
export const customerCall = <T,>(path: string, method?: string, data?: unknown) => call<T>("customer", path, method, data);
export const guestCall = <T,>(path: string, method?: string, data?: unknown) => call<T>("guest", path, method, data);
export const adminCall = (token: () => string | null) => <T,>(path: string, method?: string, data?: unknown) => call<T>("admin", path, method, data, token);

/** Upload a screenshot the way every picture here goes up: ask for an address, send the file, have it checked. Returns the picture's id. */
export async function uploadPicture(file: File, base: string, send: <T>(path: string, method?: string, data?: unknown) => Promise<T>): Promise<string> {
  if (!["image/png", "image/jpeg"].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) throw new Error("Choose a PNG or JPEG up to 5 MB.");
  const s = await send<{ id: string; upload_url: string }>(base, "POST", { filename: file.name, content_type: file.type, size_bytes: file.size });
  if (!(await fetch(s.upload_url, { method: "PUT", body: file, headers: { "Content-Type": file.type } })).ok) throw new Error("The picture upload failed. Please try again.");
  await send(`${base}/confirm`, "POST", { id: s.id });
  return s.id;
}

export const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
