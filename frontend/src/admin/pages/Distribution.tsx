import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { distributionApi, distributionPage, distributionStatus, type Distribution, type Outlet, type Placement } from "../../lib/distribution";
import { getToken } from "../lib/auth";
import { Pager } from "../../components/Pager";
import { usePaged } from "../../lib/usePaged";
import { useCan } from "../lib/can";
import { PlannerStats } from "../components/PlannerStats";
import { PackagesAdmin } from "../components/PackagesAdmin";

const request = <T,>(path: string, method = "GET", body?: unknown) => distributionApi<T>(path, getToken(), method, body);
const input = "mt-1.5 block min-h-11 w-full min-w-0 rounded-lg border border-line bg-white px-3 py-2 text-sm focus:border-ink";
const button = "min-h-11 rounded-lg border-2 border-ink bg-white px-4 py-2 text-sm font-bold hover:bg-ink hover:text-white disabled:cursor-not-allowed disabled:opacity-50";
const primary = "min-h-11 rounded-lg border-2 border-ink bg-brand-green px-4 py-2 text-sm font-bold hover:bg-ink hover:text-brand-green disabled:cursor-not-allowed disabled:opacity-50";
const chip = "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold";
type ConfigOutlet = Outlet & { direct_access: boolean; contact_name: string; contact_email: string | null; cc_emails?: string[]; skip_outreach?: boolean; email_subject: string; email_body: string };
type Config = { team_emails: string[]; outlets: ConfigOutlet[]; template_variables: string[]; filters: { topics: string[]; locations: { region: string; countries: string[] }[] } };

const when = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
const statusTone = (s: string) => s === "completed" || s === "published" ? "bg-brand-green" : s === "in_progress" ? "bg-lilac" : s === "draft" ? "border border-line bg-paper text-muted" : "bg-brand-peach";

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return <section className="min-w-0 rounded-xl border border-line bg-white p-4 sm:p-5"><h3 className="text-base font-bold">{title}</h3>{hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}<div className="mt-3 space-y-3">{children}</div></section>;
}
const Fact = ({ label, children }: { label: string; children: ReactNode }) => <div className="min-w-0"><dt className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</dt><dd className="mt-0.5 break-words text-sm font-medium">{children}</dd></div>;

function DistributionSettings() {
  const canManage = useCan()("operations.manage");
  const q = useQuery({ queryKey: ["distribution-config"], queryFn: () => request<Config>("admin/distribution/config"), refetchOnWindowFocus: false });
  const [emails, setEmails] = useState("");
  const [outletId, setOutletId] = useState("1");
  const [outlet, setOutlet] = useState<ConfigOutlet | null>(null);
  const [others, setOthers] = useState(""); // the outlet's other contact emails, as typed
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [country, setCountry] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const typedEmails = useRef(false); // once someone is typing, a late reply from the server must not wipe what they typed
  useEffect(() => { if (q.data && !typedEmails.current) setEmails(q.data.team_emails.join("\n")); }, [q.data]);
  useEffect(() => { const o = q.data?.outlets.find(x => x.id === outletId) ?? null; setOutlet(o); setOthers((o?.cc_emails ?? []).join(", ")); }, [outletId, q.data]);
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); setError(""); setMessage(""); try { await fn(); typedEmails.current = false; await q.refetch(); setMessage("Distribution settings saved."); } catch (e) { setError(String(e)); } finally { setBusy(false); } };
  const all = q.data?.outlets ?? [];
  const missing = all.filter(o => !o.contact_email);
  const countries = useMemo(() => [...new Set(all.map(o => o.country).filter((c): c is string => !!c))].sort(), [all]);
  const shown = all.filter(o => (!search.trim() || o.name.toLowerCase().includes(search.trim().toLowerCase())) && (!country || o.country === country) && (!onlyMissing || !o.contact_email) || o.id === outletId);
  return <div className="space-y-5">
    <div><h2 className="text-xl font-bold">Notification and outlet settings</h2><p className="mt-1 text-sm text-muted">Recipients, publisher contacts and email templates apply to new submissions. Existing payment breakdowns and sent emails are kept unchanged.</p></div>
    {(error || q.error) && <p role="alert" className="rounded-lg border-2 border-brand-red bg-red-tint p-3 text-sm">{error || String(q.error)}</p>}{message && <p role="status" className="rounded-lg bg-lime-tint p-3 text-sm">{message}</p>}
    <Section title="Team notifications" hint="Who is told about every paid submission.">
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); void run(() => request("admin/distribution/config", "PUT", { team_emails: emails.split(/[\n,;]+/).map(x => x.trim()).filter(Boolean) })); }}>
        <label className="block text-sm font-semibold">Team sale notification emails<textarea className={input} rows={3} placeholder="sales@example.com&#10;operations@example.com" value={emails} disabled={!canManage || busy} onChange={e => { typedEmails.current = true; setEmails(e.target.value); }} /></label>
        <p className="text-sm text-muted">One address per line, or separated by commas. Each recipient receives the payment breakdown, customer contact details and announcement. Leave empty to disable team alerts.</p>
        <button className={primary} disabled={!canManage || busy}>Save team recipients</button>
      </form>
    </Section>
    <Section title="Outlets" hint={`${all.length} outlets. Pick one to set its price, pictures policy, contact and outreach email.`}>
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <input aria-label="Search outlets" type="search" placeholder="Search outlets by name…" value={search} onChange={e => setSearch(e.target.value)} className="min-h-11 rounded-lg border border-line bg-paper px-3 text-sm" />
        <select aria-label="Filter outlets by country" className="min-h-11 rounded-lg border border-line bg-white px-3 text-sm" value={country} onChange={e => setCountry(e.target.value)}><option value="">All countries</option>{countries.map(c => <option key={c} value={c}>{c}</option>)}</select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={onlyMissing} onClick={() => setOnlyMissing(!onlyMissing)} className={`min-h-9 rounded-full border px-3 text-xs font-bold ${onlyMissing ? "border-ink bg-ink text-white" : "border-line text-muted hover:border-ink"}`}>Needs a contact · {missing.length}</button>
        <span className="text-xs text-muted">Showing {shown.length} of {all.length}</span>
      </div>
      <label className="block text-sm font-semibold">Configure outlet<select className={input} value={outletId} onChange={e => { setOutletId(e.target.value); setMessage(""); }}>{shown.map(o => <option key={o.id} value={o.id}>{o.name}{o.country ? ` (${o.country})` : ""}{o.contact_email ? "" : " – no contact"}</option>)}</select></label>
    </Section>
    {outlet && <form className="space-y-5" onSubmit={e => { e.preventDefault(); void run(() => request(`admin/distribution/outlets/${outlet.id}`, "PUT", { ...outlet, contact_email: outlet.contact_email || null, cc_emails: outlet.contact_email ? [...new Set(others.toLowerCase().split(/[\s,;]+/).filter(Boolean))] : [] })); }}>
      <fieldset disabled={!canManage || busy} className="space-y-5 border-0 p-0"><legend className="mb-3 flex flex-wrap items-center gap-2 text-lg font-bold">{outlet.name}: pricing and image policy {outlet.contact_email ? <span className={`${chip} bg-lime-tint`}>Has a contact</span> : <span className={`${chip} bg-brand-peach`}>No contact yet</span>}{outlet.direct_access && <span className={`${chip} bg-lilac`}>Automatic outreach on</span>}</legend>
        <Section title="Price and where it is listed">
          <div className="grid gap-4 sm:grid-cols-3">{([['credits', 'Placement credits'], ['logo_credits', 'Logo add-on credits'], ['picture_credits', 'Credits per additional picture']] as const).map(([key, label]) => <label key={key} className="block text-sm font-semibold">{label}<input className={input} type="number" min="0" max="1000000" step="0.0001" value={outlet[key] ?? "0"} onChange={e => setOutlet({ ...outlet, [key]: e.target.value })} /></label>)}</div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold">Topic (how visitors filter outlets)<select className={input} value={outlet.topic ?? ""} onChange={e => setOutlet({ ...outlet, topic: e.target.value })}>{q.data?.filters.topics.map(t => <option key={t} value={t}>{t}</option>)}</select></label>
            <label className="block text-sm font-semibold">Country<select className={input} value={outlet.country ?? ""} onChange={e => setOutlet({ ...outlet, country: e.target.value })}><option value="">No single country (Africa)</option>{q.data?.filters.locations.map(l => <optgroup key={l.region} label={l.region}>{l.countries.map(c => <option key={c} value={c}>{c}</option>)}</optgroup>)}</select></label>
          </div>
          <div className="flex flex-wrap gap-5 text-sm"><label><input type="checkbox" checked={outlet.accepts_logo !== false} onChange={e => setOutlet({ ...outlet, accepts_logo: e.target.checked })} /> Accepts logos</label><label><input type="checkbox" checked={outlet.accepts_images !== false} onChange={e => setOutlet({ ...outlet, accepts_images: e.target.checked })} /> Accepts additional pictures</label></div>
        </Section>
        <Section title="Publisher contact and automatic outreach" hint="The main contact gets the email; the other contacts are copied on it and on every reply.">
          <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-semibold">Publisher contact name<input className={input} value={outlet.contact_name} onChange={e => setOutlet({ ...outlet, contact_name: e.target.value })} /></label><label className="block text-sm font-semibold">Publisher contact email<input className={input} type="email" required={outlet.direct_access} value={outlet.contact_email ?? ""} onChange={e => setOutlet({ ...outlet, contact_email: e.target.value })} /></label></div>
          <label className="block text-sm font-semibold">Other contact emails (optional)<input className={input} value={others} onChange={e => setOthers(e.target.value)} placeholder="news@outlet.com, editor@outlet.com" aria-describedby="others-help" /></label>
          <p id="others-help" className="text-xs text-muted">Separate them with commas. You need a main contact first.</p>
          <label className="block text-sm"><input type="checkbox" checked={outlet.direct_access} onChange={e => setOutlet({ ...outlet, direct_access: e.target.checked })} /> Automatically email this publisher after a paid submission</label>
          <label className="block text-sm"><input type="checkbox" checked={!!outlet.skip_outreach} onChange={e => setOutlet({ ...outlet, skip_outreach: e.target.checked })} /> Never contact this outlet automatically (even though automatic outreach is on for the others)</label>
        </Section>
        <Section title="Outreach email" hint="Used when the team sends this outlet an email by hand.">
          <label className="block text-sm font-semibold">Outreach email subject<input className={input} required maxLength={250} value={outlet.email_subject} onChange={e => setOutlet({ ...outlet, email_subject: e.target.value })} /></label>
          <label className="block text-sm font-semibold">Outreach email body<textarea className={input} required rows={12} value={outlet.email_body} onChange={e => setOutlet({ ...outlet, email_body: e.target.value })} /></label>
          <p className="break-words text-xs text-muted">Supported placeholders: {q.data?.template_variables.map(v => `{${v}}`).join(", ")}. Publisher replies and bank details are handled manually by email. No publisher payment is initiated by this system.</p>
        </Section>
        <button className={primary} type="submit">Save outlet settings</button>
      </fieldset>
    </form>}
  </div>;
}

function PlacementEditor({ placement, requestId, refresh }: { placement: Placement; requestId: string; refresh: () => Promise<unknown> }) {
  const canManage = useCan()("operations.manage");
  const [form, setForm] = useState(placement);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const nonce = useRef(crypto.randomUUID());
  const change = (patch: Partial<Placement>) => { setForm(f => ({ ...f, ...patch })); setDirty(true); setMessage(""); };
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(""); try { await fn(); await refresh(); } catch (e) { setError(String(e)); } finally { setBusy(false); } };
  return <section className="min-w-0 space-y-4 rounded-xl border-2 border-line bg-white p-4 sm:p-5" aria-label={`Placement for ${placement.name}`}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-base font-bold">{placement.name} · {placement.credits} credits</h3><span className={`${chip} ${statusTone(form.status)}`}>{distributionStatus(form.status)}</span></div>
    <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-semibold">Customer-visible status<select className={input} disabled={!canManage || busy} value={form.status} onChange={e => change({ status: e.target.value as Placement["status"] })}><option value="pending">Pending</option><option value="in_progress">In progress</option><option value="published">Published</option></select></label><label className="block text-sm font-semibold">Internal progress (admin only)<select className={input} disabled={!canManage || busy} value={form.internal_status} onChange={e => change({ internal_status: e.target.value })}><option value="not_started">Not started</option><option value="follow_up">Follow-up done</option><option value="payment_made">Publisher payment made</option></select></label></div>
    <label className="block text-sm font-semibold">Published post URL<input className={input} type="url" disabled={!canManage || busy} placeholder="https://publication.com/your-announcement" value={form.published_url} onChange={e => change({ published_url: e.target.value })} /></label><p className="text-xs text-muted">Saving a new URL marks this outlet Published and queues a customer email with the link.</p>
    <label className="block text-sm font-semibold">Internal notes (admin only)<textarea className={input} disabled={!canManage || busy} value={form.internal_notes} onChange={e => change({ internal_notes: e.target.value })} /></label>
    <details className="rounded-lg border border-line p-3"><summary className="cursor-pointer font-semibold">Publisher outreach — edit and preview</summary><div className="mt-3 space-y-3"><label className="block text-sm font-semibold">Recipient email<input className={input} disabled={!canManage || busy} type="email" value={form.contact_email} onChange={e => change({ contact_email: e.target.value })} /></label><label className="block text-sm font-semibold">Message subject<input className={input} disabled={!canManage || busy} value={form.outreach_subject} onChange={e => change({ outreach_subject: e.target.value })} /></label><label className="block text-sm font-semibold">Message body<textarea className={input} rows={10} disabled={!canManage || busy} value={form.outreach_body} onChange={e => change({ outreach_body: e.target.value })} /></label><p className="text-xs text-muted">This is the actual message content. Save edits before sending. Replies are handled outside the platform.</p><button className={button} disabled={!canManage || busy || dirty || !form.contact_email} onClick={() => void run(async () => { await request(`admin/distribution/${requestId}/placements/${placement.id}/outreach`, "POST", { idempotency_key: nonce.current }); nonce.current = crypto.randomUUID(); setMessage("Publisher email queued."); })}>Send publisher email / follow-up</button></div></details>
    <button className={primary} disabled={!canManage || busy} onClick={() => void run(async () => { const response = await request<Distribution>(`admin/distribution/${requestId}/placements/${placement.id}`, "PATCH", { status: form.status, internal_status: form.internal_status, internal_notes: form.internal_notes, published_url: form.published_url, contact_email: form.contact_email, outreach_subject: form.outreach_subject, outreach_body: form.outreach_body }); setForm(response.placements!.find(p => p.id === placement.id)!); setDirty(false); setMessage("Outlet progress saved."); })}>Save outlet progress</button>
    {error && <p role="alert" className="text-sm text-brand-red">{error}</p>}{message && <p role="status" className="rounded-lg bg-lime-tint p-2 text-sm">{message}</p>}
  </section>;
}

function DistributionRecord({ summary }: { summary: Distribution }) {
  const canManage = useCan()("operations.manage");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [assets, setAssets] = useState<{ video_url: string | null; images: { key: string; url: string }[] } | null>(null);
  const q = useQuery({ queryKey: ["admin-distribution", summary.id], queryFn: () => request<Distribution>(`admin/distribution/${summary.id}`), enabled: open, refetchInterval: open ? 15000 : false });
  const r = q.data ?? summary;
  return <details className="group min-w-0 rounded-xl border border-line bg-white shadow-sm open:border-ink" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4 hover:bg-paper sm:p-5">
      <span className="min-w-0 flex-1"><strong className="block truncate text-base">{r.data.headline || "Untitled distribution"}</strong><span className="mt-0.5 block truncate text-sm text-muted">{r.created_by}</span></span>
      <span className="flex flex-wrap items-center gap-2"><span className={`${chip} ${statusTone(r.status)}`}>{distributionStatus(r.status)}</span><span className={`${chip} ${r.paid ? "bg-lime-tint" : "border border-line bg-paper text-muted"}`}>{r.paid ? `Paid ${r.total_credits} credits` : "Unpaid"}</span><span className={`${chip} border border-line bg-white`}>Step: {r.stage}</span><span className="text-xs text-muted">{when(r.updated_at)}</span><span aria-hidden="true" className="text-muted transition group-open:rotate-90">▸</span></span>
    </summary>
    {open && <div className="min-w-0 space-y-4 border-t border-line bg-paper/50 p-4 sm:p-5">
      {(error || q.error) && <p role="alert" className="rounded-lg border-2 border-brand-red bg-red-tint p-3 text-sm">{error || String(q.error)}</p>}
      <Section title="Overview">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Fact label="Request"><span className="break-all">{r.id}</span></Fact><Fact label="Workspace"><span className="break-all">{r.workspace_id}</span></Fact>
          <Fact label="Started">{when(r.created_at)}</Fact><Fact label="Last activity">{when(r.updated_at)}</Fact>
          <Fact label="Primary contact">{r.data.contact_name || "Not provided"} · {r.data.contact_email}<br />Phone {r.data.phone}</Fact><Fact label="Video">{r.data.project_id || "Not selected"}</Fact>
          <Fact label="Confirmation email">{r.email_sent ? "Sent" : "Queued / not sent"}</Fact>
          {r.invoice && <Fact label="Receipt / credit invoice"><strong className="break-all">{r.invoice.number}</strong> · {r.invoice.total_credits} credits · {r.invoice.payment_method}</Fact>}
        </dl>
        {r.paid && !r.email_sent && canManage && <button className={button} onClick={() => { void request(`admin/distribution/${r.id}/confirmation`, "POST").then(() => q.refetch()).catch(e => setError(String(e))); }}>Retry confirmation email</button>}
        {r.paid && canManage && <label className="block text-sm font-semibold sm:max-w-sm">Overall status<select aria-label="Distribution status" className={input} value={r.status} onChange={e => { void request(`admin/distribution/${r.id}`, "PATCH", { status: e.target.value }).then(() => q.refetch()).catch(e => setError(String(e))); }}><option value="submitted">Pending</option><option value="in_progress">In progress</option><option value="completed">Published (requires every outlet link)</option></select></label>}
      </Section>
      <Section title="Announcement"><p className="max-h-80 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-paper p-3 text-sm">{r.data.announcement || "Announcement not provided"}</p></Section>
      <Section title="Outlets and charges" hint={!r.paid ? `${r.data.outlet_ids.length} outlets selected. Estimated total: ${r.total_credits} credits.` : undefined}>
        <ul className="divide-y divide-line text-sm">{r.data.outlets?.map(o => <li key={o.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2"><span className="font-semibold">{o.name}</span><span className="text-muted">{o.credits} credits (placement {o.base_credits ?? o.credits}; logo {o.logo_fee ?? 0}; pictures {o.picture_fee ?? 0})</span></li>)}</ul>
        <button className={button} onClick={() => { void request<{ video_url: string | null; images: { key: string; url: string }[] }>(`admin/distribution/${r.id}/assets`).then(setAssets).catch(e => setError(String(e))); }}>Load video, logo and pictures</button>{assets && <div className="text-sm">{assets.video_url && <a className="block underline" href={assets.video_url} target="_blank" rel="noreferrer">Download selected video</a>}{assets.images.map((a, i) => <a className="mr-3 inline-block underline" href={a.url} key={a.key} target="_blank" rel="noreferrer">{i === 0 && r.data.logo_key ? "Company logo" : `Picture ${i}`}</a>)}</div>}
      </Section>
      {!!r.placements?.length && <div className="space-y-3"><h3 className="text-base font-bold">Outlets: progress and outreach</h3>{r.placements.map(p => <PlacementEditor key={p.id} placement={p} requestId={r.id} refresh={() => q.refetch()} />)}</div>}
      {r.paid && <Section title="Email delivery log" hint="Every email this request sent or is waiting to send.">{!r.emails?.length && <p className="text-sm text-muted">No email records yet.</p>}{r.emails?.map(m => <details key={m.id} className="rounded-lg border border-line bg-white p-3"><summary className="cursor-pointer break-words text-sm"><span className={`${chip} mr-2 ${m.status === "sent" ? "bg-lime-tint" : m.status === "failed" ? "bg-red-tint" : "bg-brand-peach"}`}>{m.status.replaceAll("_", " ")}</span>{m.kind.replaceAll("_", " ")} · {m.recipient} · {m.attempts} attempts</summary><p className="mt-3 font-semibold">{m.subject}</p><p className="text-xs text-muted">Created {when(m.created_at)}{m.sent_at ? ` · Sent ${when(m.sent_at)}` : ""}</p><pre className="my-3 max-h-80 overflow-y-auto whitespace-pre-wrap break-words text-sm">{m.body}</pre>{m.error && <p role="alert" className="text-sm text-brand-red">{m.error}</p>}{canManage && ["failed", "pending"].includes(m.status) && <button className={button} onClick={() => { void request(`admin/distribution/${r.id}/emails/${m.id}/retry`, "POST").then(() => q.refetch()).catch(e => setError(String(e))); }}>Retry this email</button>}</details>)}</Section>}
      {!!r.activity?.length && <details className="rounded-xl border border-line bg-white p-4"><summary className="cursor-pointer font-bold">Activity history</summary><ol className="mt-3 max-h-80 space-y-3 overflow-y-auto text-sm">{r.activity.map(a => <li key={a.id} className="border-l-2 border-line pl-3"><p className="font-semibold">{a.kind.replaceAll("_", " ")} <span className="font-normal text-muted">· {a.actor} · {when(a.created_at)}</span></p><pre className="whitespace-pre-wrap break-words text-xs text-muted">{JSON.stringify(a.detail)}</pre></li>)}</ol></details>}
    </div>}
  </details>;
}

const TABS: [string, string][] = [["requests", "Requests"], ["settings", "Notification and outlet settings"], ["plans", "Suggested plans"], ["packages", "Packages"]];

export function DistributionAdmin() {
  const [filter, setFilter] = useState("all");
  const [tab, setTab] = useState("requests");
  const [search, setSearch] = useState("");
  const paged = usePaged(["admin-distribution", filter], (limit, offset) => distributionPage<Distribution>(`admin/distribution${filter === "all" ? "" : `?paid=${filter === "paid"}`}`, getToken(), limit, offset), { size: 10, refetchInterval: 15000 });
  const totals = (key: string, path: string) => ({ queryKey: ["admin-distribution-count", key], queryFn: async () => (await distributionPage<Distribution>(path, getToken(), 1, 0)).total, refetchInterval: 30000, staleTime: 15000 });
  const nAll = useQuery(totals("all", "admin/distribution")).data, nPaid = useQuery(totals("paid", "admin/distribution?paid=true")).data, nDraft = useQuery(totals("draft", "admin/distribution?paid=false")).data;
  const q = { error: paged.query.error };
  const rows = paged.items.filter(r => !search.trim() || [r.data.headline, r.created_by, r.id, r.data.contact_email].some(v => (v ?? "").toLowerCase().includes(search.trim().toLowerCase())));
  const FILTERS: [string, string, number | undefined][] = [["all", "All requests", nAll], ["paid", "Paid submissions", nPaid], ["draft", "Unpaid drafts", nDraft]];
  return <div className="space-y-5">
    <div><h1 className="text-3xl font-bold">Distribution requests</h1><p className="mt-2 text-sm text-muted">Review drafts, payments, per-outlet progress and publisher communications.</p></div>
    <nav className="flex flex-wrap gap-2 border-b border-line pb-3" aria-label="Distribution admin sections">{TABS.map(([k, l]) => <button key={k} type="button" className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${tab === k ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-ink"}`} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</nav>
    {tab === "packages" ? <PackagesAdmin /> : tab === "plans" ? <PlannerStats /> : tab === "settings" ? <DistributionSettings /> : <>
      <dl className="grid grid-cols-3 gap-3" aria-label="Request totals">{[["Requests", nAll], ["Paid submissions", nPaid], ["Unpaid drafts", nDraft]].map(([k, v]) => <div key={String(k)} className="rounded-xl border border-line bg-white p-4 shadow-sm"><dt className="text-xs font-semibold uppercase tracking-wide text-muted">{k}</dt><dd className="mt-1 text-3xl font-bold tabular-nums">{v ?? "…"}</dd></div>)}</dl>
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">{FILTERS.map(([k, l, n]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={`min-h-10 rounded-full border px-4 text-sm font-semibold ${filter === k ? "border-ink bg-brand-green" : "border-line bg-white hover:border-ink"}`}>{l}{n !== undefined && <span className="ml-1.5 text-xs opacity-70">{n}</span>}</button>)}</div>
        <input aria-label="Search requests on this page" type="search" placeholder="Search headline, customer email or request id…" value={search} onChange={e => setSearch(e.target.value)} className="min-h-10 min-w-0 flex-1 rounded-lg border border-line bg-white px-3 text-sm sm:max-w-sm" />
      </div>
      {q.error && <p role="alert" className="rounded-lg border-2 border-brand-red bg-red-tint p-3 text-sm">{String(q.error)}</p>}{!rows.length && !paged.query.isLoading && <p className="rounded-xl border border-dashed border-line bg-white p-8 text-center text-sm text-muted">{search ? "No requests on this page match." : "No matching requests."}</p>}
      <div className="space-y-3">{rows.map(r => <DistributionRecord key={r.id} summary={r} />)}</div>
      <Pager total={paged.total} page={paged.page} size={paged.size} onPage={paged.setPage} noun="requests" busy={paged.query.isFetching} />
    </>}
  </div>;
}
