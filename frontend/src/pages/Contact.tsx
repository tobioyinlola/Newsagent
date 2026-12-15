import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { guestCall, when, type Thread } from "../lib/support";
import { SiteShell } from "./Landing";

const input = "mt-1.5 min-h-12 w-full rounded-xl border-[1.5px] border-[#222] bg-[#fff] px-4 text-[#222] placeholder:text-[#222]/45 focus:outline-2 focus:outline-offset-2 focus:outline-[#222]";
const pill = "inline-flex min-h-12 items-center justify-center rounded-full border-2 border-[#222] bg-[#c0fe73] px-8 text-sm font-bold text-[#222] transition hover:shadow-[3px_3px_0_#222] disabled:opacity-60";

export function Contact() {
  const [f, setF] = useState({ name: "", email: "", subject: "", message: "", website: "" });
  const send = useMutation({ mutationFn: () => guestCall<{ message: string }>("/v1/public/support", "POST", f) });
  const submit = (e: FormEvent) => { e.preventDefault(); if (!send.isPending) send.mutate(); };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <SiteShell>
      <main className="mx-auto grid max-w-6xl gap-12 px-4 pb-24 pt-12 md:px-8 md:pt-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          <h1 className="text-5xl font-extrabold leading-[1.05] tracking-tight text-white md:text-6xl">How can we <span className="cf-mark">help?</span></h1>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-white/75">Questions about Cover Founder, your video or press distribution? Send us a message. A real person on our team will reply by email.</p>
          <ul className="mt-8 space-y-3 text-white/80"><li className="flex gap-3"><span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#222] bg-[#c0fe73] text-xs text-[#222]">✓</span><span>We usually reply within one working day.</span></li><li className="flex gap-3"><span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[#222] bg-[#c0fe73] text-xs text-[#222]">✓</span><span>Already a customer? <Link to="/support" className="font-bold underline">Open your support inbox</Link> to see replies and add screenshots.</span></li></ul>
        </div>
        <div className="rounded-3xl border-[1.5px] border-[#222] bg-[#fff] p-6 text-[#222] md:p-8 md:shadow-[8px_8px_0_#222]">
          {send.isSuccess ? <div role="status" className="py-10 text-center"><p className="text-2xl font-extrabold text-[#222]">Message sent</p><p className="mx-auto mt-3 max-w-sm text-[#222]/75">{send.data.message}</p><div className="mt-6"><Link to="/" className={pill}>Back to the home page</Link></div></div> : (
            <form onSubmit={submit} aria-label="Contact support" className="space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <label className="block text-sm font-bold text-[#222]">Your name<input className={input} name="name" autoComplete="name" maxLength={200} value={f.name} onChange={set("name")} /></label>
                <label className="block text-sm font-bold text-[#222]">Email<input className={input} type="email" name="email" autoComplete="email" required maxLength={320} value={f.email} onChange={set("email")} /></label>
              </div>
              <label className="block text-sm font-bold text-[#222]">Subject<input className={input} required minLength={3} maxLength={200} value={f.subject} onChange={set("subject")} /></label>
              <label className="block text-sm font-bold text-[#222]">Message<textarea className={`${input} min-h-40 py-3`} required minLength={3} maxLength={5000} value={f.message} onChange={set("message")} /></label>
              <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set("website")} /></label></div>
              {send.isError && <p role="alert" className="rounded-xl border-[1.5px] border-[#222] bg-[#fff] p-3 text-sm font-bold text-[#222]">{send.error.message}</p>}
              <button type="submit" disabled={send.isPending} className={pill}>{send.isPending ? "Sending…" : "Send message"}</button>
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
  if (q.isLoading) return <SiteShell><main className="mx-auto max-w-3xl px-4 py-16"><div className="h-64 animate-pulse rounded-2xl bg-[#222]/10" aria-busy="true" /></main></SiteShell>;
  if (q.isError || !q.data) return <SiteShell><main className="mx-auto max-w-2xl px-4 py-24 text-center"><h1 className="text-3xl font-extrabold text-white">We couldn’t find this request.</h1><p className="mt-3 text-white/75">The link may be incomplete. Open it again from your email.</p><div className="mt-6"><Link to="/contact" className={pill}>Send a new message</Link></div></main></SiteShell>;
  const t = q.data.ticket;
  return (
    <SiteShell>
      <main className="mx-auto max-w-3xl px-4 pb-24 pt-12 md:pt-20">
        <p className="w-fit rounded-full bg-[#c0fe73] px-3 py-1 text-xs font-bold text-[#222]">{t.code}</p>
        <h1 className="mt-5 text-3xl font-extrabold text-white md:text-5xl">{t.subject}</h1>
        <p className="mt-2 text-sm text-white/65">{t.status === "solved" ? "Solved" : t.status === "pending" ? "We’ve replied. Waiting to hear from you" : "Open: our team will reply by email"}</p>
        <ul className="mt-8 space-y-4" aria-live="polite">{q.data.messages.map((m) => <li key={m.id} className={`flex ${m.kind === "customer" ? "justify-end" : ""}`}><div className={`max-w-[88%] rounded-2xl border-[1.5px] border-[#222] px-5 py-4 text-sm sm:max-w-[80%] ${m.kind === "customer" ? "bg-[#c0fe73] text-[#222]" : "bg-[#fff] text-[#222]"}`}><p className="mb-1 text-xs font-bold opacity-70">{m.kind === "staff" ? m.name || "Cover Founder support" : "You"} · <span className="font-normal">{when(m.created_at)}</span></p><p className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</p></div></li>)}</ul>
        <form className="mt-8" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !send.isPending) send.mutate(); }} aria-label="Reply">
          <textarea aria-label="Your reply" className="min-h-28 w-full rounded-xl border-[1.5px] border-[#222] bg-[#fff] p-4 text-[#222] placeholder:text-[#222]/45 focus:outline-2 focus:outline-offset-2 focus:outline-[#222]" placeholder="Write a reply…" maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} />
          {send.isError && <p role="alert" className="mt-2 text-sm font-bold text-white">{send.error.message}</p>}
          <button type="submit" disabled={send.isPending || !text.trim()} className={`mt-3 ${pill}`}>{send.isPending ? "Sending…" : "Send reply"}</button>
        </form>
      </main>
    </SiteShell>
  );
}
