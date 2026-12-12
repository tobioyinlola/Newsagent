import { useState, type FormEvent } from "react";

export const WHO: [string, string][] = [["founder", "Startup Founders"], ["smb", "Small and Medium-Sized Business Owners"], ["growing", "Growing Businesses"], ["established", "Established Companies"], ["executive", "Executives and Business Leaders"], ["accelerator", "Accelerators and Business Organisations"]];

// "Subscribe" on the public site: a name and an email. We email a link to confirm, so nobody can sign up someone else.
export function NewsletterForm({ className = "" }: { className?: string }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [who, setWho] = useState("");
  const [trap, setTrap] = useState(""); // a field people never see; a bot fills it in
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (state === "sending") return;
    setState("sending");
    try {
      const r = await fetch(`${import.meta.env.VITE_API_URL ?? ""}/v1/newsletter/subscribe`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, email, who, website: trap }) });
      const body = await r.json().catch(() => ({}));
      if (r.status === 429) throw new Error("Too many tries. Please wait a few minutes and try again.");
      if (!r.ok) throw new Error(typeof body.detail === "string" ? body.detail : "Something went wrong. Please try again.");
      setMessage(String(body.message ?? "Check your email to confirm your subscription."));
      setState("done");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setState("error");
    }
  }

  if (state === "done") return <div role="status" className={`rounded-lg border border-brand-green/40 bg-white/5 p-4 text-sm text-white ${className}`}><p className="font-bold text-brand-green">Check your inbox</p><p className="mt-1 text-white/80">{message}</p></div>;
  const input = "min-h-11 w-full rounded-lg border border-white/25 bg-white/10 px-3 text-sm text-white placeholder:text-white/50 focus:border-brand-green focus:outline-none";
  return (
    <form onSubmit={submit} aria-label="Subscribe to the newsletter" className={className}>
      <p className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-brand-peach">Newsletter</p>
      <p className="mt-2 text-sm text-white/80">News from the AI newsroom, founder stories and tips for getting your announcement noticed.</p>
      <div className="mt-3 grid gap-2">
        <label className="block text-xs text-white/70">Name<input className={`${input} mt-1`} name="name" autoComplete="name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" /></label>
        <label className="block text-xs text-white/70">Email<input className={`${input} mt-1`} type="email" name="email" autoComplete="email" required maxLength={320} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" /></label>
        <label className="block text-xs text-white/70">I am a…<select className={`${input} mt-1`} name="who" value={who} onChange={(e) => setWho(e.target.value)}><option value="" className="text-ink">Choose one (optional)</option>{WHO.map(([k, l]) => <option key={k} value={k} className="text-ink">{l}</option>)}</select></label>
      </div>
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><label>Website<input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label></div>
      <button type="submit" disabled={state === "sending"} className="mt-3 inline-flex min-h-11 items-center justify-center rounded-lg border border-ink bg-brand-green px-5 text-sm font-bold text-ink disabled:opacity-60">{state === "sending" ? "Subscribing…" : "Subscribe"}</button>
      {state === "error" && <p role="alert" className="mt-2 text-sm text-brand-peach">{message}</p>}
      <p className="mt-2 text-xs text-white/50">We’ll email you a link to confirm. Unsubscribe any time.</p>
    </form>
  );
}
