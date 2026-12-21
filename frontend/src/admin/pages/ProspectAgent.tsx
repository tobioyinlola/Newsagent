import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { adminCall } from "../../lib/support";
import { Button, ErrorBox } from "../components/ui";
import { getToken } from "../lib/auth";
import { useCan } from "../lib/can";

const call = adminCall(getToken);
const AGENT = "/v1/admin/prospect-outreach/agent";
const field = "min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm focus:border-ink";
const card = "rounded-2xl border border-line bg-white p-4 sm:p-5";

type Campaign = { id: string; personalise: boolean; name: string; subject: string; body: string; followup_subject: string; followup_body: string; followup_after_days: number; status: string; sent_today: number; waiting: number };
type Agent = {
  enabled: boolean; pitch: string; default_pitch: string; regions: string[]; extra_sites: string[]; daily_per_region: number;
  all_regions: { key: string; label: string }[]; places: number; watching: number; found: number; ready: number; contacted: number;
  campaigns: Campaign[]; blocker: string;
  own_copy: boolean; subject: string; body: string; followup_subject: string; followup_body: string; followup_after_days: number;
  merge_fields: { key: string; label: string; example: string }[];
  suggested: { subject: string; body: string; followup_subject: string; followup_body: string };
};

// The four steps it carries out by itself, as a row of numbers.
function Pipeline({ a }: { a: Agent }) {
  const steps: [string, number, string][] = [["Watching", a.watching, "outlets and sites"], ["Found", a.found, "startups"], ["Reachable", a.ready, "with a published email"], ["Emailed", a.contacted, "so far"]];
  return (
    <ol className="mt-5 grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="What it has done so far">
      {steps.map(([label, n, hint], i) => (
        <li key={label} className="relative rounded-xl bg-white/10 p-3 sm:p-4">
          <p className="text-[11px] font-bold uppercase tracking-widest text-brand-green">{i + 1} · {label}</p>
          <p className="mt-1 text-2xl font-bold sm:text-3xl">{n.toLocaleString()}</p>
          <p className="text-xs text-white/70">{hint}</p>
        </li>
      ))}
    </ol>
  );
}

function RegionCard({ c, cap, canEdit }: { c: Campaign; cap: number; canEdit: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(false);
  const [tab, setTab] = useState<"first" | "follow">("first");
  const fresh = { subject: c.subject, body: c.body, followup_subject: c.followup_subject, followup_body: c.followup_body, followup_after_days: c.followup_after_days };
  const [f, setF] = useState(fresh);
  const save = useMutation({ mutationFn: () => call<Agent>(`${AGENT}/emails/${c.id}`, "PUT", f), onSuccess: (d) => { qc.setQueryData(["po-agent"], d); setEdit(false); } });
  const pct = Math.min(100, Math.round((c.sent_today / Math.max(cap, 1)) * 100));
  const name = c.name.replace("Autopilot · ", "");
  const running = c.status === "running";
  return (
    <li className={`${card} ${open ? "sm:col-span-2" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h4 className="truncate text-base font-bold">{name}</h4>
          <p className="text-sm text-muted">{c.waiting.toLocaleString()} waiting to be emailed</p></div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${running ? "bg-brand-green text-ink" : "border border-line bg-paper text-muted"}`}>{running ? "Sending" : "Paused"}</span>
      </div>
      <div className="mt-3" role="img" aria-label={`${c.sent_today} of ${cap} sent today`}>
        <div className="h-2 overflow-hidden rounded-full bg-paper"><div className="h-full rounded-full bg-brand-green" style={{ width: `${pct}%` }} /></div>
        <p className="mt-1 text-xs text-muted">{c.sent_today} of {cap} today</p>
      </div>
      <button type="button" aria-expanded={open} onClick={() => { setOpen(!open); setEdit(false); }} className="mt-3 inline-flex min-h-10 items-center gap-1 text-sm font-semibold underline">{open ? "Hide the emails" : "See the emails"}</button>
      {open && (
        <div className="mt-2 border-t border-line pt-3">
          <div role="tablist" aria-label={`${name} emails`} className="inline-flex rounded-full border border-line bg-paper p-1 text-sm font-semibold">
            {([["first", "First email"], ["follow", "Follow-up"]] as const).map(([k, label]) => <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-9 rounded-full px-4 ${tab === k ? "bg-ink text-white" : "text-muted"}`}>{label}</button>)}
          </div>
          {edit ? (
            <div className="mt-3 space-y-3">
              {tab === "first" ? (
                <>
                  <input aria-label="Subject" className={field} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} />
                  <textarea aria-label="Email" rows={9} className={`${field} font-sans`} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
                  {c.personalise ? <p className="text-xs text-muted">Keep {"{{personal_line}}"}: the agent writes one real line about each person there.</p> : <p className="text-xs text-muted">This is your own email: only the details you insert, like {"{{company}}"}, are filled in.</p>}
                </>
              ) : (
                <>
                  <label className="flex flex-wrap items-center gap-2 text-sm">Send after <input type="number" min={1} max={30} aria-label="Days before the follow-up" className={`${field} !w-20`} value={f.followup_after_days} onChange={(e) => setF({ ...f, followup_after_days: Number(e.target.value) || 1 })} /> days, if they have not replied</label>
                  <input aria-label="Follow-up subject" className={field} placeholder="Leave blank to reply in the same thread (Re: …)" value={f.followup_subject} onChange={(e) => setF({ ...f, followup_subject: e.target.value })} />
                  <textarea aria-label="Follow-up email" rows={7} className={`${field} font-sans`} placeholder="Leave empty for no follow-up" value={f.followup_body} onChange={(e) => setF({ ...f, followup_body: e.target.value })} />
                  {!f.followup_body.trim() && <p className="text-xs text-muted">No follow-up will be sent.</p>}
                </>
              )}
              <div className="flex flex-wrap gap-2"><Button disabled={save.isPending} onClick={() => save.mutate()}>Save emails</Button><Button variant="secondary" onClick={() => setEdit(false)}>Cancel</Button></div>
              <p className="text-xs text-muted">Emails already sent keep their words.</p>
              <ErrorBox error={save.error} />
            </div>
          ) : (
            <div className="mt-3 space-y-3 text-sm">
              {tab === "first" ? (
                <><p className="font-semibold">{c.subject}</p><pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-paper p-3 font-sans text-muted">{c.body}</pre></>
              ) : c.followup_body ? (
                <><p className="text-xs font-bold uppercase tracking-wide text-muted">After {c.followup_after_days} days, if no reply</p><p className="font-semibold">{c.followup_subject || "Re: (the first subject)"}</p><pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-paper p-3 font-sans text-muted">{c.followup_body}</pre></>
              ) : <p className="text-muted">No follow-up.</p>}
              {canEdit && <Button variant="secondary" onClick={() => { setF(fresh); setEdit(true); }}>Edit</Button>}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

// The prospecting agent: one switch and one line about what we offer. It finds startups on the platforms we publish to, gathers their published contact details and location, and writes to each region.
export function AgentTab() {
  const canEdit = useCan()("marketing.manage");
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["po-agent"], queryFn: () => call<Agent>(AGENT), refetchInterval: 30000 });
  const [pitch, setPitch] = useState("");
  const [regions, setRegions] = useState<string[]>([]);
  const [sites, setSites] = useState("");
  const [cap, setCap] = useState(25);
  const [own, setOwn] = useState({ own_copy: false, subject: "", body: "", followup_subject: "", followup_body: "", followup_after_days: 4 });
  const a = q.data;
  useEffect(() => { if (a) { setPitch(a.pitch); setRegions(a.regions); setSites(a.extra_sites.join("\n")); setCap(a.daily_per_region); setOwn({ own_copy: a.own_copy, subject: a.subject, body: a.body, followup_subject: a.followup_subject, followup_body: a.followup_body, followup_after_days: a.followup_after_days }); } }, [a?.pitch, a?.enabled, a?.own_copy]);
  const save = useMutation({
    mutationFn: (enabled: boolean) => call<Agent>(AGENT, "PUT", { enabled, pitch, regions, extra_sites: sites.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean), daily_per_region: cap, ...own }),
    onSuccess: (d) => qc.setQueryData(["po-agent"], d),
  });
  if (!a) return <ErrorBox error={q.error} />;
  const flip = (k: string) => setRegions((r) => (r.includes(k) ? r.filter((x) => x !== k) : [...r, k]));
  const writing = a.enabled && !a.blocker;
  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-ink p-4 text-white sm:p-6" aria-label="Autopilot status">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="flex flex-wrap items-center gap-2 text-xl font-bold text-white sm:text-2xl">Autopilot
              <span className={`rounded-full px-3 py-0.5 text-xs font-bold ${a.enabled ? "bg-brand-green text-ink" : "bg-white/15 text-white"}`}>{a.enabled ? "Working" : "Off"}</span></h2>
            <p className="mt-1 max-w-xl text-sm text-white/75">It finds startups on the outlets we publish to, reads their public pages for contact details and location, then emails them by region. You only say what we offer.</p>
          </div>
          {canEdit && (
            <button type="button" role="switch" aria-checked={a.enabled} aria-label={a.enabled ? "Switch off" : "Switch on"} disabled={save.isPending} onClick={() => save.mutate(!a.enabled)}
              className={`inline-flex min-h-12 items-center gap-3 rounded-full border-2 py-1 pl-1 pr-4 text-sm font-bold disabled:opacity-60 ${a.enabled ? "border-brand-green" : "border-white/40"}`}>
              <span className={`flex h-9 w-14 items-center rounded-full p-1 transition-colors ${a.enabled ? "bg-brand-green" : "bg-white/25"}`}><span className={`h-7 w-7 rounded-full bg-white shadow transition-transform ${a.enabled ? "translate-x-5" : ""}`} /></span>
              {a.enabled ? "On" : "Off"}
            </button>
          )}
        </div>
        <Pipeline a={a} />
        {a.enabled && (
          <p className={`mt-4 rounded-lg px-3 py-2 text-sm ${writing ? "bg-brand-green/15 text-brand-green" : "bg-brand-peach/20 text-brand-peach"}`} role="status">
            {writing ? "Working on its own. Nothing for you to do." : "Researching, but not writing yet. Fix the notice above and it starts."}
          </p>
        )}
      </section>

      <section className={`${card} space-y-4`} aria-label="Brief">
        <div><h3 className="text-base font-bold">Your brief</h3><p className="text-sm text-muted">Two things. Everything else is decided for you.</p></div>
        <label className="block text-sm font-semibold">What do we offer? <span className="font-normal text-muted">(one line)</span>
          <textarea rows={3} maxLength={600} disabled={!canEdit} className={`${field} mt-1`} placeholder={a.default_pitch} value={pitch} onChange={(e) => setPitch(e.target.value)} />
        </label>
        <fieldset><legend className="text-sm font-semibold">Where to write <span className="font-normal text-muted">(none picked = everywhere)</span></legend>
          <div className="mt-2 flex flex-wrap gap-2">{a.all_regions.map((r) => <button key={r.key} type="button" disabled={!canEdit} aria-pressed={regions.includes(r.key)} onClick={() => flip(r.key)} className={`min-h-10 rounded-full border px-4 py-1.5 text-sm font-semibold ${regions.includes(r.key) ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-ink"}`}>{r.label}</button>)}</div>
        </fieldset>
        <details className="text-sm"><summary className="inline-flex min-h-10 cursor-pointer items-center font-semibold text-muted">More options</summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold">Other sites to watch (one per line)<textarea rows={3} disabled={!canEdit} className={`${field} mt-1 font-mono`} placeholder="https://example.com" value={sites} onChange={(e) => setSites(e.target.value)} /></label>
            <label className="text-xs font-semibold">Emails a day, per region<input type="number" min={1} max={200} disabled={!canEdit} className={`${field} mt-1 !w-28`} value={cap} onChange={(e) => setCap(Number(e.target.value) || 1)} /></label>
          </div>
        </details>
        <fieldset className="space-y-3 rounded-xl border border-line p-3 sm:p-4">
          <legend className="px-1 text-sm font-semibold">Your own email</legend>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" disabled={!canEdit} className="mt-1" checked={own.own_copy} onChange={(e) => setOwn({ ...own, own_copy: e.target.checked })} /><span><b>Use my own email</b> (no AI writes anything). It is sent exactly as you write it, with each startup’s details filled in. It replaces the line above.</span></label>
          {own.own_copy && (
            <div className="space-y-3">
              <p className="text-xs text-muted">Put these in the subject or the email. Each is replaced with that startup’s details. Add a fallback after a bar, like {"{{first_name|there}}"}, for when we don’t have it.</p>
              <ul className="flex flex-wrap gap-1.5" aria-label="Details you can insert">{a.merge_fields.map((m) => <li key={m.key}><button type="button" title={`${m.label}, e.g. ${m.example}`} disabled={!canEdit} onClick={() => setOwn((o) => ({ ...o, body: `${o.body}{{${m.key}}}` }))} className="min-h-8 rounded-full border border-line bg-paper px-3 py-1 text-xs font-semibold">{`{{${m.key}}}`}</button></li>)}</ul>
              {canEdit && <Button type="button" variant="secondary" onClick={() => setOwn((o) => ({ ...o, subject: a.suggested.subject, body: a.suggested.body, followup_subject: a.suggested.followup_subject, followup_body: a.suggested.followup_body }))}>Fill in the suggested emails</Button>}
              <label className="block text-sm font-semibold">Subject<input className={`${field} mt-1`} disabled={!canEdit} maxLength={250} value={own.subject} onChange={(e) => setOwn({ ...own, subject: e.target.value })} placeholder="Getting {{company}} in front of more readers" /></label>
              <label className="block text-sm font-semibold">Email<textarea rows={9} className={`${field} mt-1 font-sans`} disabled={!canEdit} maxLength={8000} value={own.body} onChange={(e) => setOwn({ ...own, body: e.target.value })} placeholder={"Hi {{first_name|there}},\n\nI saw {{company}} …\n\n{{sender_name}}"} /></label>
              <label className="block text-sm font-semibold">Follow-up <span className="font-normal text-muted">(optional, sent if there is no reply)</span><textarea rows={4} className={`${field} mt-1 font-sans`} disabled={!canEdit} maxLength={8000} value={own.followup_body} onChange={(e) => setOwn({ ...own, followup_body: e.target.value })} placeholder="Leave empty for no follow-up" /></label>
              <label className="flex flex-wrap items-center gap-2 text-sm">Send the follow-up after <input type="number" min={1} max={30} className={`${field} !w-20`} disabled={!canEdit} value={own.followup_after_days} onChange={(e) => setOwn({ ...own, followup_after_days: Number(e.target.value) || 4 })} /> days</label>
              <p className="text-xs text-muted">Your name, title, the STOP line and the postal address are added automatically under every email.</p>
            </div>
          )}
        </fieldset>
        {canEdit && <Button className="w-full sm:w-auto" disabled={save.isPending} onClick={() => save.mutate(a.enabled)}>{save.isPending ? "Saving…" : "Save brief"}</Button>}
        <ErrorBox error={save.error} />
      </section>

      <section aria-label="Regions" className="space-y-3">
        <div><h3 className="text-base font-bold">Who it writes to</h3><p className="text-sm text-muted">One email and one follow-up per region. Open a region to read or change them.</p></div>
        {a.campaigns.length ? <ul className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">{a.campaigns.map((c) => <RegionCard key={c.id} c={c} cap={a.daily_per_region} canEdit={canEdit} />)}</ul>
          : <p className="rounded-2xl border border-dashed border-line bg-white p-6 text-center text-sm text-muted">{a.enabled ? "A region appears here as soon as it has found people to write to in it." : "Switch Autopilot on and regions appear here as it finds people."}</p>}
      </section>
    </div>
  );
}
