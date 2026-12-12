import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Bubble, Composer } from "../components/SupportThread";
import { Button, Card, ErrorBox } from "../components/ui";
import { CATEGORIES, STATUS_LABEL, customerCall, uploadPicture, when, type Page, type Thread, type Ticket } from "../lib/support";

const pill = (t: Ticket) => <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${t.status === "solved" ? "bg-paper text-muted border border-line" : t.status === "pending" ? "bg-brand-peach" : "bg-brand-green"}`}>{STATUS_LABEL[t.status]}</span>;
const field = "mt-1.5 min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm focus:border-ink";

function NewRequest() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("video");
  const create = useMutation({
    mutationFn: ({ message, attachments }: { message: string; attachments: string[] }) => customerCall<Thread>("/v1/support/tickets", "POST", { subject, category, message, attachments }),
    onSuccess: async (t) => { await qc.invalidateQueries({ queryKey: ["support-list"] }); nav(`/support/${t.ticket.id}`); },
  });
  return (
    <Card title="Contact support">
      <p className="text-sm text-muted">Tell us what’s wrong or what you need. Our team reads every request and replies here and by email, usually within one working day.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-[2fr_1fr]">
        <label className="block text-sm font-semibold">What’s it about?<input className={field} maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="For example: my video is taking too long" /></label>
        <label className="block text-sm font-semibold">Topic<select className={field} value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </div>
      <div className="mt-4">
        <ErrorBox error={create.error} />
        <Composer label="Send to support" placeholder="Describe the problem. Include what you expected to happen." busy={create.isPending} upload={(f) => uploadPicture(f, "/v1/support/attachments", customerCall)} onSend={async (message, attachments) => { if (subject.trim().length < 3) throw new Error("Add a short subject first."); await create.mutateAsync({ message, attachments }); }} />
      </div>
    </Card>
  );
}

function ThreadView({ id }: { id: string }) {
  const qc = useQueryClient();
  const bottom = useRef<HTMLLIElement>(null);
  const q = useQuery({ queryKey: ["support-ticket", id], queryFn: () => customerCall<Thread>(`/v1/support/tickets/${id}`), refetchInterval: 30000 });
  const send = useMutation({
    mutationFn: ({ message, attachments }: { message: string; attachments: string[] }) => customerCall<Thread>(`/v1/support/tickets/${id}/messages`, "POST", { message, attachments }),
    onSuccess: (t) => { qc.setQueryData(["support-ticket", id], t); void qc.invalidateQueries({ queryKey: ["support-list"] }); },
  });
  const solve = useMutation({ mutationFn: () => customerCall<Thread>(`/v1/support/tickets/${id}/solve`, "POST"), onSuccess: (t) => { qc.setQueryData(["support-ticket", id], t); void qc.invalidateQueries({ queryKey: ["support-list"] }); } });
  useEffect(() => { void qc.invalidateQueries({ queryKey: ["support-unread"] }); }, [q.data?.ticket.id, qc]);
  useEffect(() => { bottom.current?.scrollIntoView({ block: "nearest" }); }, [q.data?.messages.length]);
  if (q.isLoading) return <Card><p aria-busy="true" className="text-sm text-muted">Loading…</p></Card>;
  if (q.isError || !q.data) return <Card><p role="alert" className="text-sm">We couldn’t open this request. <Link className="underline" to="/support">Back to support</Link></p></Card>;
  const t = q.data.ticket;
  return (
    <section aria-label={`Request ${t.code}`} className="space-y-4">
      <div className="rounded-xl border border-line bg-white p-5">
        <p className="text-xs font-bold text-muted">{t.code} · {CATEGORIES.find(([v]) => v === t.category)?.[1]} · Opened {when(t.created_at)}</p>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">{t.subject}</h2><div className="flex items-center gap-3">{pill(t)}{t.status !== "solved" && <Button variant="secondary" disabled={solve.isPending} onClick={() => solve.mutate()}>Mark as solved</Button>}</div></div>
      </div>
      <ul className="space-y-3" aria-live="polite">{q.data.messages.map((m) => <Bubble key={m.id} m={m} mine="customer" />)}<li ref={bottom} aria-hidden="true" /></ul>
      <ErrorBox error={send.error ?? solve.error} />
      <Composer label="Send reply" placeholder="Write a reply…" busy={send.isPending} upload={(f) => uploadPicture(f, "/v1/support/attachments", customerCall)} onSend={async (message, attachments) => { await send.mutateAsync({ message, attachments }); }} />
      {t.status === "solved" && <p className="text-sm text-muted">This request is marked solved. Sending a reply reopens it.</p>}
    </section>
  );
}

export function Support() {
  const { id } = useParams();
  const [status, setStatus] = useState("");
  const list = useQuery({ queryKey: ["support-list", status], queryFn: () => customerCall<Page<Ticket>>(`/v1/support/tickets?limit=50${status ? `&status=${status}` : ""}`), refetchInterval: 60000 });
  const items = list.data?.items ?? [];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-3xl font-bold">Support</h1><p className="mt-2 text-sm text-muted">Your requests to the Cover Founder team, and their replies.</p></div>{id && <Link to="/support" className="inline-flex min-h-11 items-center rounded-sm border-2 border-ink bg-brand-green px-4 text-sm font-bold">New request</Link>}</div>
      <div className="grid items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className={`space-y-3 ${id ? "max-lg:hidden" : ""}`}>
          <div role="group" aria-label="Filter requests" className="flex gap-1.5">{[["", "All"], ["open", "Open"], ["pending", "Needs you"], ["solved", "Solved"]].map(([v, l]) => <button key={v} type="button" aria-pressed={status === v} onClick={() => setStatus(v)} className={`min-h-9 flex-1 rounded-full border px-3 text-xs font-bold ${status === v ? "border-ink bg-ink text-white" : "border-line text-muted hover:border-ink"}`}>{l}</button>)}</div>
          <ErrorBox error={list.error} />
          <ul className="space-y-2">{items.map((t) => <li key={t.id}><Link to={`/support/${t.id}`} aria-current={t.id === id ? "page" : undefined} className={`block rounded-xl border p-3 ${t.id === id ? "border-brand-purple bg-lilac" : "border-line bg-white hover:border-ink"}`}><span className="flex items-start justify-between gap-2"><span className="line-clamp-2 text-sm font-semibold">{t.subject}</span>{t.customer_unread && <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-brand-red" role="img" aria-label="New reply" />}</span><span className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">{pill(t)}<span>{t.code} · {when(t.last_message_at)}</span></span></Link></li>)}
            {!items.length && !list.isLoading && <li className="rounded-xl border border-dashed border-line bg-white p-5 text-center text-sm text-muted">{status ? "Nothing here." : "You haven’t contacted support yet."}</li>}</ul>
        </aside>
        <div className="min-w-0">{id ? <ThreadView id={id} /> : <NewRequest />}</div>
      </div>
    </div>
  );
}
