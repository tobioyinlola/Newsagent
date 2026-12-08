import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pager } from "../../components/Pager";
import { Button, Card, ErrorBox, Notice } from "../components/ui";
import { PageIntro, useToast } from "../components/marketingUi";
import { useCan } from "../lib/can";
import { getToken } from "../lib/auth";
import { useNavigate, useSearchParams } from "react-router-dom";
import { MARKETING } from "../components/marketingUi";

type Summary = { subscribed: number; pending: number; unsubscribed: number; sources: Record<string, number>; contact_limit: number; who: { key: string; label: string; count: number }[] };
type Sub = { id: string; email: string; name: string; source: string; status: string; who: string; who_label: string; joined_at: string; synced: boolean };
type Issue = { id: string; subject: string; preheader: string; body: string; button_label: string; button_url: string; status: string; audience: number; error: string; sent_at: string | null; created_at: string; sent_by: string };
type Page<T> = { items: T[]; total: number };

async function call<T>(path: string, method = "GET", data?: unknown): Promise<T> {
  const r = await fetch(`${import.meta.env.VITE_API_URL ?? ""}/v1/admin/newsletter${path}`, { method, headers: { Authorization: `Bearer ${getToken() ?? ""}`, "Content-Type": "application/json" }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof body.detail === "string" ? body.detail : "Something went wrong. Please try again.");
  return body as T;
}

const SOURCE: Record<string, string> = { signup: "Signed up", website: "Website form", customers: "Added from customers", admin: "Added by team" };
const BLANK = { subject: "", preheader: "", body: "", button_label: "", button_url: "" };
const field = "mt-1.5 min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm focus:border-ink";
const badge = (status: string) => <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${status === "sent" || status === "subscribed" ? "bg-brand-green" : status === "failed" || status === "unsubscribed" ? "bg-red-tint" : "border border-line bg-paper text-muted"}`}>{status}</span>;

export function NewsletterTab() {
  const qc = useQueryClient();
  const toast = useToast();
  const manage = useCan()("marketing.manage");
  const [form, setForm] = useState(BLANK);
  const [editing, setEditing] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [who, setWho] = useState("");
  const [page, setPage] = useState(0);
  const SIZE = 10;
  const summary = useQuery({ queryKey: ["nl-summary"], queryFn: () => call<Summary>("/summary") });
  const subs = useQuery({ queryKey: ["nl-subs", q, status, who, page], queryFn: () => call<Page<Sub>>(`/subscribers?limit=${SIZE}&offset=${page * SIZE}&q=${encodeURIComponent(q)}&status=${status}&who=${who}`) });
  const issues = useQuery({ queryKey: ["nl-issues"], queryFn: () => call<Page<Issue>>("/issues?limit=25&offset=0") });
  const refresh = () => Promise.all(["nl-summary", "nl-subs", "nl-issues"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
  const save = useMutation({
    mutationFn: () => editing ? call<Issue>(`/issues/${editing}`, "PUT", form) : call<Issue>("/issues", "POST", form),
    onSuccess: async (i) => { setEditing(i.id); await refresh(); toast("Draft saved."); },
  });
  const test = useMutation({ mutationFn: (id: string) => call<{ sent_to: string }>(`/issues/${id}/test`, "POST"), onSuccess: (r) => toast(`Test sent to ${r.sent_to}.`) });
  const send = useMutation({
    mutationFn: (id: string) => call<Issue>(`/issues/${id}/send`, "POST"),
    onSuccess: async (i) => { await refresh(); setForm(BLANK); setEditing(null); toast(`Sent to ${i.audience.toLocaleString()} subscribers.`); },
    onError: () => void refresh(),
  });
  const remove = useMutation({ mutationFn: (id: string) => call(`/issues/${id}`, "DELETE"), onSuccess: async () => { await refresh(); setForm(BLANK); setEditing(null); toast("Draft deleted."); } });
  const addCustomers = useMutation({ mutationFn: () => call<{ added: number }>("/add-customers", "POST"), onSuccess: async (r) => { await refresh(); toast(r.added ? `Added ${r.added} customers to the newsletter.` : "Every customer is already on the list."); } });
  const nav = useNavigate();
  const toSegment = useMutation({ mutationFn: () => call<{ id: string }>("/segment", "POST"), onSuccess: (s) => nav(`${MARKETING}/workflows?new=1&segment=${s.id}`) });
  const [params, setParams] = useSearchParams();
  const sum = summary.data;
  const current = issues.data?.items.find((i) => i.id === editing);
  const locked = !!current && ["sending", "sent"].includes(current.status);
  const ready = form.subject.trim() && form.body.trim();
  const set = (k: keyof typeof BLANK) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const wanted = params.get("issue");
  const found = issues.data?.items.find((i) => i.id === wanted);
  if (found && editing !== found.id) { queueMicrotask(() => { open(found); setParams({}, { replace: true }); }); }
  const open = (i: Issue) => { setEditing(i.id); setForm({ subject: i.subject, preheader: i.preheader, body: i.body, button_label: i.button_label, button_url: i.button_url }); window.scrollTo({ top: 0, behavior: "smooth" }); };
  return (
    <div className="space-y-6">
      <PageIntro title="Newsletter" how={["Sign-ups and website visitors join the list.", "Write an issue, test it, send it.", "Everyone can unsubscribe."]} actions={manage && <><Button variant="secondary" onClick={() => nav(`${MARKETING}/campaigns?new=1&audience=newsletter`)}>Send an email to them</Button><Button variant="secondary" disabled={toSegment.isPending} onClick={() => toSegment.mutate()}>Start a workflow for them</Button></>}>Subscribers and issues.</PageIntro>
      <ErrorBox error={toSegment.error} />
      <ErrorBox error={summary.error ?? subs.error ?? issues.error} />
      {sum && (
        <section aria-label="Newsletter list">
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[["Subscribed", sum.subscribed.toLocaleString(), `of ${sum.contact_limit.toLocaleString()} allowed`], ["Waiting to confirm", String(sum.pending), "not confirmed yet"], ["Unsubscribed", String(sum.unsubscribed), "won’t be emailed"], ["From", "", Object.entries(sum.sources).map(([k, v]) => `${SOURCE[k] ?? k}: ${v}`).join(" · ") || "no one yet"]].map(([k, v, sub]) => (
              <div key={k} className="rounded-xl border border-line bg-white p-4 shadow-sm"><dt className="text-xs font-semibold uppercase tracking-wide text-muted">{k}</dt>{v !== "" && <dd className="mt-1 text-3xl font-bold tabular-nums">{v}</dd>}<dd className="mt-1 text-xs text-muted">{sub}</dd></div>
            ))}
          </dl>
          <div className="mt-3 rounded-xl border border-line bg-white p-4 shadow-sm"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Who they are · subscribed</p>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{sum.who.map((w) => <li key={w.key}><button type="button" aria-pressed={who === w.key} onClick={() => { setWho(who === w.key ? "" : w.key); setPage(0); }} className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm ${who === w.key ? "border-ink bg-brand-green" : "border-line hover:border-ink"}`}><span>{w.label}</span><b className="tabular-nums">{w.count.toLocaleString()}</b></button></li>)}</ul>
          </div>
          {sum.subscribed > sum.contact_limit * 0.9 && <div className="mt-3"><Notice tone="warn">The list is close to what your Resend plan holds ({sum.contact_limit.toLocaleString()} contacts). Upgrade the plan before it passes that, or sending will stop.</Notice></div>}
        </section>
      )}
      <Card title={editing ? "Edit issue" : "New issue"}>
        <ErrorBox error={save.error ?? test.error ?? send.error ?? remove.error} />
        {locked && <Notice tone="ok">Sent. Start a new issue to write another.</Notice>}
        <div className="mt-2 grid gap-4 lg:grid-cols-2">
          <label className="block text-sm font-semibold">Subject<input className={field} maxLength={200} value={form.subject} onChange={set("subject")} disabled={locked} /></label>
          <label className="block text-sm font-semibold">Preview <input className={field} maxLength={200} value={form.preheader} onChange={set("preheader")} disabled={locked} /></label>
        </div>
        <label className="mt-4 block text-sm font-semibold">Message <textarea className={field} rows={10} maxLength={20000} value={form.body} onChange={set("body")} disabled={locked} /></label>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <label className="block text-sm font-semibold">Button text <span className="font-normal text-muted">(optional)</span><input className={field} maxLength={60} value={form.button_label} onChange={set("button_label")} disabled={locked} /></label>
          <label className="block text-sm font-semibold">Button link <input className={field} maxLength={500} value={form.button_url} onChange={set("button_url")} disabled={locked} /></label>
        </div>
        {manage && <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button disabled={!ready || locked || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save draft"}</Button>
          <Button variant="secondary" disabled={!editing || locked || test.isPending} onClick={() => editing && test.mutate(editing)}>{test.isPending ? "Sending…" : "Send a test to me"}</Button>
          <Button disabled={!editing || locked || !ready || send.isPending || !sum?.subscribed} onClick={() => { if (editing && window.confirm(`Send “${form.subject}” to ${sum?.subscribed.toLocaleString()} subscribers now? This can’t be undone.`)) send.mutate(editing); }}>{send.isPending ? "Sending…" : `Send to ${sum?.subscribed.toLocaleString() ?? "…"} subscribers`}</Button>
          {editing && <><button type="button" className="text-sm underline" onClick={() => { setEditing(null); setForm(BLANK); }}>Start a new issue</button>{!locked && <button type="button" className="text-sm text-brand-red underline" onClick={() => editing && window.confirm("Delete this draft?") && remove.mutate(editing)}>Delete draft</button>}</>}
          {!editing && <p className="text-xs text-muted">Save first.</p>}
        </div>}
      </Card>
      <Card title="Subscribers" actions={manage ? <Button variant="secondary" disabled={addCustomers.isPending} onClick={() => { if (window.confirm("Add every customer who hasn’t opted out of marketing email to the newsletter?")) addCustomers.mutate(); }}>{addCustomers.isPending ? "Adding…" : "Add existing customers"}</Button> : undefined}>
        <ErrorBox error={addCustomers.error} />
        <div className="flex flex-wrap items-center gap-3">
          <input aria-label="Search subscribers" type="search" placeholder="Search name or email…" className="min-h-10 w-full max-w-xs rounded-lg border border-line bg-white px-3 text-sm" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
          <div role="group" aria-label="Filter subscribers" className="flex gap-1.5">{[["", "All"], ["subscribed", "Subscribed"], ["pending", "Waiting"], ["unsubscribed", "Left"]].map(([v, l]) => <button type="button" key={v} aria-pressed={status === v} onClick={() => { setStatus(v); setPage(0); }} className={`min-h-9 rounded-full border px-3 text-xs font-bold ${status === v ? "border-ink bg-ink text-white" : "border-line text-muted hover:border-ink"}`}>{l}</button>)}</div>
        </div>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[32rem] text-left text-sm"><thead className="text-xs uppercase tracking-wide text-muted"><tr><th className="py-2 pr-3">Email</th><th className="pr-3">Name</th><th className="pr-3">Who</th><th className="pr-3">Source</th><th className="pr-3">Status</th><th>Joined</th></tr></thead><tbody className="divide-y divide-line">{subs.data?.items.map((s) => <tr key={s.id}><td className="py-2.5 pr-3 font-medium">{s.email}</td><td className="pr-3">{s.name || "—"}</td><td className="pr-3">{s.who_label || <span className="text-muted">—</span>}</td><td className="pr-3 text-muted">{SOURCE[s.source] ?? s.source}</td><td className="pr-3">{badge(s.status)}</td><td className="text-muted">{new Date(s.joined_at).toLocaleDateString()}</td></tr>)}{!subs.data?.items.length && <tr><td colSpan={6} className="py-6 text-center text-muted">{subs.isLoading ? "Loading…" : "No subscribers match."}</td></tr>}</tbody></table></div>
        {who && <p className="mt-2 text-xs text-muted">Showing {sum?.who.find((w) => w.key === who)?.label}. <button type="button" className="underline" onClick={() => { setWho(""); setPage(0); }}>Show everyone</button></p>}
        <Pager total={subs.data?.total ?? 0} page={page} size={SIZE} onPage={setPage} noun="subscribers" />
      </Card>
    </div>
  );
}
