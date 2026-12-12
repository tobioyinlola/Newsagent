import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { adminCall } from "../../lib/support";
import { Button, ErrorBox, Notice } from "../components/ui";
import { getToken } from "../lib/auth";
import { useCan } from "../lib/can";

const call = adminCall(getToken);
const AGENT = "/v1/admin/prospect-outreach/agent";
const field = "min-h-10 rounded-lg border border-line bg-white px-3 py-1.5 text-sm focus:border-ink";

type Agent = {
  enabled: boolean; pitch: string; default_pitch: string; regions: string[]; extra_sites: string[]; daily_per_region: number;
  all_regions: { key: string; label: string }[]; places: number; watching: number; found: number; ready: number; contacted: number;
  campaigns: { id: string; name: string; subject: string; body: string; status: string; sent_today: number; waiting: number }[]; blocker: string;
};

const Stat = ({ n, label }: { n: number; label: string }) => (
  <div className="rounded-xl border border-line bg-white p-3"><p className="text-2xl font-bold">{n.toLocaleString()}</p><p className="text-xs text-muted">{label}</p></div>
);

function EmailCard({ c, canEdit }: { c: Agent["campaigns"][number]; canEdit: boolean }) {
  const qc = useQueryClient();
  const [edit, setEdit] = useState(false);
  const [subject, setSubject] = useState(c.subject);
  const [body, setBody] = useState(c.body);
  const save = useMutation({ mutationFn: () => call<Agent>(`${AGENT}/emails/${c.id}`, "PUT", { subject, body }), onSuccess: (d) => { qc.setQueryData(["po-agent"], d); setEdit(false); } });
  return (
    <li className="rounded-xl border border-line bg-white p-3 text-sm">
      <strong>{c.name.replace("Autopilot · ", "")}</strong> <span className="text-muted">· {c.status}</span>
      <p className="text-muted">{c.sent_today} sent today · {c.waiting} waiting</p>
      <details className="mt-1" onToggle={(e) => { if (!(e.target as HTMLDetailsElement).open) setEdit(false); }}><summary className="cursor-pointer font-semibold text-muted">The email</summary>
        {edit ? (
          <div className="mt-2 space-y-2">
            <input aria-label="Subject" className={`${field} w-full`} value={subject} onChange={(e) => setSubject(e.target.value)} />
            <textarea aria-label="Email" rows={9} className={`${field} w-full font-sans`} value={body} onChange={(e) => setBody(e.target.value)} />
            <p className="text-xs text-muted">Keep {"{{personal_line}}"}: the agent writes one real line about each person there. Emails already sent keep their words.</p>
            <div className="flex gap-2"><Button disabled={save.isPending} onClick={() => save.mutate()}>Save email</Button><Button variant="secondary" onClick={() => setEdit(false)}>Cancel</Button></div>
            <ErrorBox error={save.error} />
          </div>
        ) : (
          <div className="mt-2"><p className="font-semibold">{c.subject}</p><pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap font-sans text-muted">{c.body}</pre>
            {canEdit && <Button variant="secondary" onClick={() => { setSubject(c.subject); setBody(c.body); setEdit(true); }}>Edit</Button>}</div>
        )}
      </details>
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
  const a = q.data;
  useEffect(() => { if (a) { setPitch(a.pitch); setRegions(a.regions); setSites(a.extra_sites.join("\n")); setCap(a.daily_per_region); } }, [a?.pitch, a?.enabled]);
  const save = useMutation({
    mutationFn: (enabled: boolean) => call<Agent>(AGENT, "PUT", { enabled, pitch, regions, extra_sites: sites.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean), daily_per_region: cap }),
    onSuccess: (d) => qc.setQueryData(["po-agent"], d),
  });
  if (!a) return <ErrorBox error={q.error} />;
  const flip = (k: string) => setRegions((r) => (r.includes(k) ? r.filter((x) => x !== k) : [...r, k]));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Autopilot <span className={`ml-1 rounded-full px-2.5 py-0.5 align-middle text-xs font-bold ${a.enabled ? "bg-brand-green text-ink" : "border border-line bg-paper text-muted"}`}>{a.enabled ? "Working" : "Off"}</span></h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">It finds startups on the outlets we publish to, reads their public pages for contact details and location, keeps the source of each, then emails them by region. You only say what we offer.</p>
        </div>
        {canEdit && <Button variant={a.enabled ? "secondary" : "primary"} disabled={save.isPending} onClick={() => save.mutate(!a.enabled)}>{a.enabled ? "Switch off" : "Switch on"}</Button>}
      </div>
      {a.enabled && a.blocker && <Notice tone="warn">Researching, but not writing yet: {a.blocker}</Notice>}
      {a.enabled && !a.blocker && <Notice tone="ok">Working on its own. Nothing for you to do.</Notice>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><Stat n={a.watching} label="Places it watches" /><Stat n={a.found} label="Startups found" /><Stat n={a.ready} label="With an email" /><Stat n={a.contacted} label="Emailed" /></div>
      <section className="space-y-3 rounded-xl border border-line bg-white p-4">
        <label className="block text-sm font-semibold">What do we offer? <span className="font-normal text-muted">(one line)</span>
          <textarea rows={2} maxLength={600} disabled={!canEdit} className={`${field} mt-1 block w-full`} placeholder={a.default_pitch} value={pitch} onChange={(e) => setPitch(e.target.value)} />
        </label>
        <fieldset><legend className="text-sm font-semibold">Where to write <span className="font-normal text-muted">(none picked = everywhere)</span></legend>
          <div className="mt-1 flex flex-wrap gap-2">{a.all_regions.map((r) => <button key={r.key} type="button" disabled={!canEdit} aria-pressed={regions.includes(r.key)} onClick={() => flip(r.key)} className={`rounded-full border px-3 py-1 text-sm font-semibold ${regions.includes(r.key) ? "border-ink bg-ink text-white" : "border-line bg-white"}`}>{r.label}</button>)}</div>
        </fieldset>
        <details className="text-sm"><summary className="cursor-pointer font-semibold text-muted">More options</summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold">Other sites to watch (one per line)<textarea rows={3} disabled={!canEdit} className={`${field} mt-1 block w-full font-mono`} placeholder="https://example.com" value={sites} onChange={(e) => setSites(e.target.value)} /></label>
            <label className="text-xs font-semibold">Emails a day, per region<input type="number" min={1} max={200} disabled={!canEdit} className={`${field} mt-1 block w-28`} value={cap} onChange={(e) => setCap(Number(e.target.value) || 1)} /></label>
          </div>
        </details>
        {canEdit && <Button disabled={save.isPending} onClick={() => save.mutate(a.enabled)}>{save.isPending ? "Saving…" : "Save"}</Button>}
        <ErrorBox error={save.error} />
      </section>
      {a.campaigns.length > 0 && (
        <section className="space-y-2"><h3 className="text-sm font-bold">Writing to</h3>
          <ul className="grid items-start gap-2 sm:grid-cols-2">{a.campaigns.map((c) => <EmailCard key={c.id} c={c} canEdit={canEdit} />)}</ul>
        </section>
      )}
    </div>
  );
}
