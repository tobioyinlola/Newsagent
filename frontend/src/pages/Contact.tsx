import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { guestCall, when, type Thread } from "../lib/support";
import { Cta, Eyebrow, SiteShell } from "./Landing";

const input = "mt-1.5 min-h-12 w-full rounded-lg border border-white/25 bg-white/10 px-4 text-white placeholder:text-white/45 focus:border-brand-green focus:outline-none";

export function Contact() {
  const [f, setF] = useState({ name: "", email: "", subject: "", message: "", website: "" });
  const send = useMutation({ mutationFn: () => guestCall<{ message: string }>("/v1/public/support", "POST", f) });
  const submit = (e: FormEvent) => { e.preventDefault(); if (!send.isPending) send.mutate(); };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <SiteShell>
      <main className="mx-auto grid max-w-6xl gap-12 px-4 py-14 md:px-8 md:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          <Eyebrow>Contact support</Eyebrow>
          <h1 className="mt-6 text-4xl font-extrabold leading-tight text-white md:text-5xl">How can we help?</h1>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-white/80">Questions about Cover Founder, your video or press distribution? Send us a message. A real person on our team will reply by email.</p>
          <ul className="mt-8 space-y-3 text-white/80"><li className="flex gap-3"><span aria-hidden="true" className="text-brand-green">●</span>We usually reply within one working day.</li><li className="flex gap-3"><span aria-hidden="true" className="text-brand-green">●</span>Already a customer? <Link to="/support" className="font-semibold text-brand-green underline">Open your support inbox</Link> to see replies and add screenshots.</li></ul>
        </div>
        <div className="rounded-2xl bg-[#101526] p-6 ring-1 ring-white/10 md:p-8">
          {send.isSuccess ? <div role="status" className="py-10 text-center"><p className="text-2xl font-extrabold text-white">Message sent</p><p className="mx-auto mt-3 max-w-sm text-white/75">{send.data.message}</p><div className="mt-6"><Cta to="/" primary>Back to the home page</Cta></div></div> : (
            <form onSubmit={submit} aria-label="Contact support" className="space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <label className="block text-sm font-semibold text-white/80">Your name<input className={input} name="name" autoComplete="name" maxLength={200} value={f.name} onChange={set("name")} /></label>
                <label className="block text-sm font-semibold text-white/80">Email<input className={input} type="email" name="email" autoComplete="email" required maxLength={320} value={f.email} onChange={set("email")} /></label>
              </div>
              <label className="block text-sm font-semibold text-white/80">Subject<input className={input} required minLength={3} maxLength={200} value={f.subject} onChange={set("subject")} /></label>
              <label className="block text-sm font-semibold text-white/80">Message<textarea className={`${input} min-h-40 py-3`} required minLength={3} maxLength={5000} value={f.message} onChange={set("message")} /></label>
              <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set("website")} /></label></div>
              {send.isError && <p role="alert" className="rounded-lg bg-brand-red/20 p-3 text-sm text-white">{send.error.message}</p>}
              <button type="submit" disabled={send.isPending} className="inline-flex min-h-12 items-center justify-center rounded-full bg-brand-green px-8 text-sm font-extrabold text-ink disabled:opacity-60">{send.isPending ? "Sending…" : "Send message"}</button>
            </form>
          )}
        </div>
      </main>
    </SiteShell>
  );
}

export function ContactThread() {
  const { token = "" } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["guest-thread", token], queryFn: () => guestCall<Thread>(`/v1/public/support/t/${encodeURIComponent(token)}`), retry: false, refetchInterval: 30000 });
  const [text, setText] = useState("");
  const send = useMutation({ mutationFn: () => guestCall<Thread>(`/v1/public/support/t/${encodeURIComponent(token)}/messages`, "POST", { message: text }), onSuccess: (t) => { qc.setQueryData(["guest-thread", token], t); setText(""); } });
  if (q.isLoading) return <SiteShell><main className="mx-auto max-w-3xl px-4 py-16"><div className="h-64 animate-pulse rounded-2xl bg-white/5" aria-busy="true" /></main></SiteShell>;
  if (q.isError || !q.data) return <SiteShell><main className="mx-auto max-w-2xl px-4 py-24 text-center"><h1 className="text-3xl font-extrabold text-white">We couldn’t find this request.</h1><p className="mt-3 text-white/75">The link may be incomplete. Open it again from your email.</p><div className="mt-6"><Cta to="/contact" primary>Send a new message</Cta></div></main></SiteShell>;
  const t = q.data.ticket;
  return (
    <SiteShell>
      <main className="mx-auto max-w-3xl px-4 py-14 md:py-20">
        <Eyebrow>{t.code}</Eyebrow>
        <h1 className="mt-5 text-3xl font-extrabold text-white md:text-4xl">{t.subject}</h1>
        <p className="mt-2 text-sm text-white/60">{t.status === "solved" ? "Solved" : t.status === "pending" ? "We’ve replied. Waiting to hear from you" : "Open: our team will reply by email"}</p>
        <ul className="mt-8 space-y-4" aria-live="polite">{q.data.messages.map((m) => <li key={m.id} className={`flex ${m.kind === "customer" ? "justify-end" : ""}`}><div className={`max-w-[88%] rounded-2xl px-5 py-4 text-sm sm:max-w-[80%] ${m.kind === "customer" ? "bg-brand-green text-ink" : "bg-white/10 text-white"}`}><p className="mb-1 text-xs font-bold opacity-70">{m.kind === "staff" ? m.name || "Cover Founder support" : "You"} · <span className="font-normal">{when(m.created_at)}</span></p><p className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</p></div></li>)}</ul>
        <form className="mt-8" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !send.isPending) send.mutate(); }} aria-label="Reply">
          <textarea aria-label="Your reply" className="min-h-28 w-full rounded-xl border border-white/25 bg-white/10 p-4 text-white placeholder:text-white/45 focus:border-brand-green focus:outline-none" placeholder="Write a reply…" maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} />
          {send.isError && <p role="alert" className="mt-2 text-sm text-brand-peach">{send.error.message}</p>}
          <button type="submit" disabled={send.isPending || !text.trim()} className="mt-3 inline-flex min-h-12 items-center rounded-full bg-brand-green px-8 text-sm font-extrabold text-ink disabled:opacity-50">{send.isPending ? "Sending…" : "Send reply"}</button>
        </form>
      </main>
    </SiteShell>
  );
}
