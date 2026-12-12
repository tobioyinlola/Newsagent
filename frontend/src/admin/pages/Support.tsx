import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Pager } from "../../components/Pager";
import { Bubble, Composer } from "../../components/SupportThread";
import { CATEGORIES, adminCall, uploadPicture, when, type Page, type Thread, type Ticket } from "../../lib/support";
import { Button, ErrorBox } from "../components/ui";
import { getToken } from "../lib/auth";

const call = adminCall(getToken);
const SIZE = 15;
const STATUS: [string, string][] = [["open", "Needs reply"], ["pending", "Waiting on customer"], ["solved", "Solved"], ["", "All"]];
const label = (c: string) => CATEGORIES.find(([v]) => v === c)?.[1] ?? c;
const CANNED: [string, string][] = [
  ["Thanks, looking into it", "Hi,\n\nThanks for getting in touch. I’m looking into this now and will come back to you shortly.\n\nBest,\nCover Founder support"],
  ["Video is taking longer", "Hi,\n\nSorry for the wait. Videos usually take about 20 minutes, but a busy period can add to that. I’ve checked yours and it’s still in the queue; you’ll get an email the moment it’s ready. Nothing extra has been charged.\n\nBest,\nCover Founder support"],
  ["Need more details", "Hi,\n\nThanks for reaching out. To help us fix this, could you reply with a screenshot of what you’re seeing and the time it happened?\n\nBest,\nCover Founder support"],
  ["Credits added", "Hi,\n\nWe’ve added the credits to your account. You should see them in your balance now. Thanks for your patience.\n\nBest,\nCover Founder support"],
  ["Closing: solved", "Hi,\n\nI’m glad we could sort this out. I’m marking this request as solved; just reply if anything else comes up.\n\nBest,\nCover Founder support"],
];
const dot = (t: Ticket) => t.needs_reply ? <span role="img" aria-label="Needs a reply" className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-brand-red" /> : null;
const field = "min-h-10 rounded-lg border border-line bg-white px-3 py-1.5 text-sm focus:border-ink";

function Detail({ id, onChanged }: { id: string; onChanged: () => void }) {
  const qc = useQueryClient();
  const bottom = useRef<HTMLLIElement>(null);
  const [prefill, setPrefill] = useState<{ text: string; key: number } | undefined>();
  const q = useQuery({ queryKey: ["admin-support", id], queryFn: () => call<Thread>(`/v1/admin/support/tickets/${id}`), refetchInterval: 20000 });
  const agents = useQuery({ queryKey: ["support-agents"], queryFn: () => call<{ items: string[] }>("/v1/admin/support/agents"), staleTime: 300000 });
  const done = (t: Thread) => { qc.setQueryData(["admin-support", id], t); onChanged(); };
  const reply = useMutation({ mutationFn: (b: { message: string; attachments: string[]; internal: boolean }) => call<Thread>(`/v1/admin/support/tickets/${id}/messages`, "POST", b), onSuccess: done });
  const patch = useMutation({ mutationFn: (b: Record<string, unknown>) => call<Thread>(`/v1/admin/support/tickets/${id}`, "PATCH", b), onSuccess: done });
  useEffect(() => { bottom.current?.scrollIntoView({ block: "nearest" }); }, [q.data?.messages.length]);
  if (q.isLoading) return <p aria-busy="true" className="rounded-xl border border-line bg-white p-6 text-sm text-muted">Loading…</p>;
  if (q.isError || !q.data) return <p role="alert" className="rounded-xl border border-line bg-white p-6 text-sm">We couldn’t open this request.</p>;
  const { ticket: t, customer } = q.data;
  return (
    <section aria-label={`Request ${t.code}`} className="min-w-0 space-y-4">
      <div className="rounded-xl border border-line bg-white p-4 sm:p-5">
        <p className="text-xs font-bold text-muted">{t.code} · {t.source === "website" ? "From the website" : "From the app"} · Opened {when(t.created_at)}</p>
        <h2 className="mt-1 text-xl font-bold">{t.subject}</h2>
        <p className="mt-1 text-sm text-muted">{t.requester_name || "Customer"} · <a className="underline" href={`mailto:${t.requester_email}`}>{t.requester_email}</a>{customer && <> · <Link className="underline" to={`/customers/${customer.workspace_id}`}>{customer.name}</Link> · {customer.credits} credits</>}</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <label className="text-xs font-semibold">Status <select aria-label="Status" className={`${field} ml-1`} value={t.status} onChange={(e) => patch.mutate({ status: e.target.value })}><option value="open">Open</option><option value="pending">Waiting on customer</option><option value="solved">Solved</option></select></label>
          <label className="text-xs font-semibold">Assigned to <select aria-label="Assigned to" className={`${field} ml-1`} value={t.assignee ?? ""} onChange={(e) => patch.mutate({ assignee: e.target.value })}><option value="">Nobody</option>{(agents.data?.items ?? []).map((a) => <option key={a} value={a}>{a}</option>)}</select></label>
          <label className="text-xs font-semibold">Topic <select aria-label="Topic" className={`${field} ml-1`} value={t.category} onChange={(e) => patch.mutate({ category: e.target.value })}>{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <button type="button" aria-pressed={t.priority === "high"} onClick={() => patch.mutate({ priority: t.priority === "high" ? "normal" : "high" })} className={`min-h-10 rounded-full border px-3 text-xs font-bold ${t.priority === "high" ? "border-brand-red bg-red-tint" : "border-line text-muted hover:border-ink"}`}>{t.priority === "high" ? "⚑ High priority" : "Mark high priority"}</button>
          {!t.assignee && <Button variant="secondary" disabled={patch.isPending} onClick={() => patch.mutate({ assign_to_me: true })}>Assign to me</Button>}
        </div>
      </div>
      <ErrorBox error={patch.error ?? reply.error} />
      <ul className="space-y-3" aria-live="polite">{q.data.messages.map((m) => <Bubble key={m.id} m={m} mine="staff" />)}<li ref={bottom} aria-hidden="true" /></ul>
      <div className="flex flex-wrap items-center gap-2 text-sm"><label className="font-semibold">Saved replies <select aria-label="Saved replies" className={`${field} ml-1`} value="" onChange={(e) => { const c = CANNED[Number(e.target.value)]; if (c) setPrefill({ text: c[1], key: Date.now() }); }}><option value="">Insert…</option>{CANNED.map(([n], i) => <option key={n} value={i}>{n}</option>)}</select></label></div>
      <Composer label="Send reply" placeholder="Write a reply to the customer…" internalToggle busy={reply.isPending} prefill={prefill} upload={(f) => uploadPicture(f, "/v1/admin/support/attachments", call)} onSend={async (message, attachments, internal) => { await reply.mutateAsync({ message, attachments, internal }); }} />
      <p className="text-xs text-muted">A reply is emailed to {t.requester_email} and shown in their support inbox. Internal notes stay with the team.</p>
    </section>
  );
}

function NotifyBox() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["support-notify"], queryFn: () => call<{ emails: string[]; owners: string[] }>("/v1/admin/support/notify") });
  const [text, setText] = useState<string | null>(null);
  const save = useMutation({ mutationFn: (emails: string[]) => call("/v1/admin/support/notify", "PUT", { emails }), onSuccess: () => { setText(null); void qc.invalidateQueries({ queryKey: ["support-notify"] }); } });
  const value = text ?? (q.data?.emails ?? []).join("\n");
  return (
    <details className="rounded-xl border border-line bg-white p-4 text-sm">
      <summary className="cursor-pointer font-semibold">Who is emailed about new requests</summary>
      <p className="mt-2 text-muted">These addresses get an email for every new request and customer reply, on top of the owners ({(q.data?.owners ?? []).join(", ") || "…"}) and whoever the request is assigned to.</p>
      <label className="mt-3 block font-semibold">Email addresses, one per line<textarea className={`${field} mt-1 block w-full`} rows={4} value={value} onChange={(e) => setText(e.target.value)} /></label>
      <div className="mt-2 flex items-center gap-3"><Button disabled={save.isPending || text === null} onClick={() => save.mutate(value.split(/[\s,;]+/).filter(Boolean))}>{save.isPending ? "Saving…" : "Save"}</Button>{save.isSuccess && text === null && <span role="status" className="text-sm">Saved.</span>}</div>
      <ErrorBox error={save.error} />
    </details>
  );
}

export function SupportInbox() {
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const [status, setStatus] = useState("open");
  const [who, setWho] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const open = params.get("open");
  const list = useQuery({ queryKey: ["admin-support-list", status, who, q, page], queryFn: () => call<Page<Ticket>>(`/v1/admin/support/tickets?limit=${SIZE}&offset=${page * SIZE}&status=${status}&who=${who}&q=${encodeURIComponent(q)}`), refetchInterval: 30000 });
  const summary = useQuery({ queryKey: ["support-summary"], queryFn: () => call<Record<string, number>>("/v1/admin/support/summary"), refetchInterval: 30000 });
  const changed = () => { void qc.invalidateQueries({ queryKey: ["admin-support-list"] }); void qc.invalidateQueries({ queryKey: ["support-summary"] }); };
  const s = summary.data;
  const counts: Record<string, number | undefined> = { open: s?.open, pending: s?.pending, solved: s?.solved };
  return (
    <div className="space-y-5">
      <div><h1 className="text-3xl font-bold">Support</h1><p className="mt-2 text-sm text-muted">Requests from customers and website visitors. Reply here and they’re emailed and shown in the customer’s support inbox.</p></div>
      <NotifyBox />
      {s && <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[["Need a reply", s.open], ["Unassigned", s.unassigned], ["Assigned to me", s.mine], ["Waiting on customers", s.pending]].map(([k, v]) => <div key={k} className="rounded-xl border border-line bg-white p-4 shadow-sm"><dt className="text-xs font-semibold uppercase tracking-wide text-muted">{k}</dt><dd className="mt-1 text-3xl font-bold tabular-nums">{v}</dd></div>)}</dl>}
      <div className="grid items-start gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
        <aside className={`rounded-xl border border-line bg-white p-4 ${open ? "max-xl:hidden" : ""} xl:sticky xl:top-4`}>
          <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1.5">{STATUS.map(([v, l]) => <button key={v} type="button" aria-pressed={status === v} onClick={() => { setStatus(v); setPage(0); }} className={`min-h-9 rounded-full border px-3 text-xs font-bold ${status === v ? "border-ink bg-ink text-white" : "border-line text-muted hover:border-ink"}`}>{l}{counts[v] !== undefined && <span className="ml-1 opacity-70">{counts[v]}</span>}</button>)}</div>
          <div className="mt-3 flex gap-2"><input aria-label="Search requests" type="search" placeholder="Search subject, name, email or CF-1001" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} className="min-h-10 min-w-0 flex-1 rounded-lg border border-line bg-paper px-3 text-sm" /><select aria-label="Show" className="min-h-10 rounded-lg border border-line bg-white px-2 text-sm" value={who} onChange={(e) => { setWho(e.target.value); setPage(0); }}><option value="">Everyone’s</option><option value="mine">Mine</option><option value="unassigned">Unassigned</option></select></div>
          <ErrorBox error={list.error} />
          <ul className="mt-3 max-h-[36rem] space-y-2 overflow-y-auto pr-1">{(list.data?.items ?? []).map((t) => <li key={t.id}><button type="button" aria-pressed={t.id === open} onClick={() => setParams({ open: t.id })} className={`w-full rounded-lg border p-3 text-left ${t.id === open ? "border-brand-purple bg-lilac" : "border-line hover:border-ink"}`}><span className="flex items-start gap-2">{dot(t)}<span className="line-clamp-2 flex-1 text-sm font-semibold">{t.priority === "high" && <span className="mr-1 text-brand-red" title="High priority">⚑</span>}{t.subject}</span></span><span className="mt-1 block truncate text-xs text-muted">{t.requester_name || t.requester_email}</span><span className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted"><span className="rounded-full bg-paper px-2 py-0.5 font-bold">{label(t.category)}</span><span>{t.code} · {when(t.last_message_at)}</span></span>{t.assignee && <span className="mt-1 block truncate text-[11px] text-muted">→ {t.assignee}</span>}</button></li>)}
            {!(list.data?.items.length) && !list.isLoading && <li className="rounded-lg bg-paper p-4 text-center text-sm text-muted">{q ? "No requests match." : status === "open" ? "Inbox zero. Nothing needs a reply." : "Nothing here."}</li>}</ul>
          <Pager total={list.data?.total ?? 0} page={page} size={SIZE} onPage={setPage} noun="requests" />
        </aside>
        {open ? <div className="min-w-0"><button type="button" className="mb-3 text-sm font-semibold underline xl:hidden" onClick={() => setParams({})}>← Back to the list</button><Detail id={open} onChanged={changed} /></div> : <section className="rounded-xl border border-dashed border-line bg-white p-10 text-center max-xl:hidden"><h2 className="text-xl font-bold">Pick a request.</h2><p className="mx-auto mt-3 max-w-md text-sm text-muted">Choose one from the list to read the conversation and reply. Requests waiting for a reply are marked with a red dot.</p></section>}
      </div>
    </div>
  );
}
