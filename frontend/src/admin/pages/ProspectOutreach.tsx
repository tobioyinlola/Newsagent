import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { safeUrl } from "../../lib/safeUrl";
import { useRef, useState } from "react";
import { Link, Navigate, NavLink, useParams } from "react-router-dom";
import { Pager } from "../../components/Pager";
import { adminCall } from "../../lib/support";
import { usePaged } from "../../lib/usePaged";
import { Button, ErrorBox, Notice } from "../components/ui";
import { getToken } from "../lib/auth";
import { useCan } from "../lib/can";
import { AgentTab } from "./ProspectAgent";
import { ProspectsTab } from "./Prospects";

const call = adminCall(getToken);
const BASE = "/v1/admin/prospect-outreach";
const field = "min-h-10 rounded-lg border border-line bg-white px-3 py-1.5 text-sm focus:border-ink";
const chip = "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold";

type Readiness = { mailbox: string; mailbox_ready: boolean; outreach_on: boolean; postal_address_set: boolean; paused: boolean; daily_limit: number; sent_today: number; blocker: string; sender_name: string; sender_title: string; tags: { key: string; label: string; example: string }[] };
type Template = { id: string; name: string; subject: string; body: string };
type Campaign = { id: string; name: string; status: string; paused_reason: string; template_id: string | null; subject: string; body: string; source: string; region: string; daily_cap: number; gap_minutes: number; personalise: boolean; personal_brief: string; waiting: number; sent: number; replied: number; stopped: number; failed: number; sent_today: number };
type Send = { id: string; email: string; company: string; contact_name: string; status: string; subject: string; body: string; personal_line: string; error: string; reply: string; sent_at: string };
type ListRow = { name: string; contacts: number; ready: number };
type AddResult = { rows: number; added: number; already_had: number; invalid: number; blocked: number; unusable: number; problems: string[] };

const useReadiness = () => useQuery({ queryKey: ["po-ready"], queryFn: () => call<Readiness>(`${BASE}/readiness`) });
const useLists = () => useQuery({ queryKey: ["po-lists"], queryFn: () => call<{ items: ListRow[] }>(`${BASE}/lists`) });

function AddResultNote({ r }: { r: AddResult }) {
  return (
    <div role="status" className="mt-3 rounded-lg bg-lime-tint p-3 text-sm">
      <p>Read {r.rows} {r.rows === 1 ? "row" : "rows"}: <strong>{r.added} added</strong>{r.already_had ? `, ${r.already_had} already in the list` : ""}{r.invalid ? `, ${r.invalid} not valid emails` : ""}{r.unusable ? `, ${r.unusable} careers/jobs/support addresses left out` : ""}{r.blocked ? `, ${r.blocked} on the do-not-email list` : ""}.</p>
      {r.problems.length > 0 && <ul className="mt-2 list-disc pl-5">{r.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
    </div>
  );
}

/** Add people by typing them in or uploading a CSV. They are ready to write to straight away, even while a campaign is running. */
export function AddContacts({ onAdded }: { onAdded: () => void }) {
  const qc = useQueryClient();
  const lists = useLists();
  const blank = { name: "", email: "", company: "", title: "", city: "", country: "", notes: "" };
  const [c, setC] = useState(blank);
  const [list, setList] = useState("");
  const [res, setRes] = useState<AddResult | null>(null);
  const [fileErr, setFileErr] = useState("");
  const [busy, setBusy] = useState(false);
  const done = (r: AddResult) => { setRes(r); void qc.invalidateQueries({ queryKey: ["po-lists"] }); onAdded(); };
  const add = useMutation({ mutationFn: () => call<AddResult>(`${BASE}/contacts`, "POST", { list_name: list, contacts: [c] }), onSuccess: (r) => { done(r); if (r.added) setC(blank); } });
  const upload = async (file: File) => {
    setBusy(true); setFileErr(""); setRes(null);
    try {
      const r = await fetch(`${import.meta.env.VITE_API_URL ?? ""}${BASE}/contacts/upload?list_name=${encodeURIComponent(list)}`, { method: "POST", headers: { "Content-Type": "text/csv", Authorization: `Bearer ${getToken() ?? ""}` }, body: await file.text() });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof body.detail === "string" ? body.detail : "The upload failed. Please try again.");
      done(body as AddResult);
    } catch (e) { setFileErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setC({ ...c, [k]: e.target.value });
  return (
    <section className="rounded-xl border border-line bg-white p-4" aria-label="Add contacts">
      <h3 className="font-bold">Add contacts</h3>
      <p className="mt-1 text-sm text-muted">Type a person in, or upload a CSV. Put them in a list (for example “Tech editors, Nigeria”) so a campaign can be sent to just that list. A running campaign picks up new contacts by itself.</p>
      <label className="mt-3 block text-xs font-semibold">List name
        <input className={`${field} mt-1 block w-full sm:w-80`} list="po-list-names" placeholder="Added by the team" value={list} onChange={(e) => setList(e.target.value)} />
        <datalist id="po-list-names">{(lists.data?.items ?? []).map((l) => <option key={l.name} value={l.name} />)}</datalist>
      </label>
      <form className="mt-3 grid gap-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <label className="text-xs font-semibold">Name<input className={`${field} mt-1 block w-full`} value={c.name} onChange={set("name")} /></label>
        <label className="text-xs font-semibold">Email<input type="email" required className={`${field} mt-1 block w-full`} value={c.email} onChange={set("email")} /></label>
        <label className="text-xs font-semibold">Company<input className={`${field} mt-1 block w-full`} value={c.company} onChange={set("company")} /></label>
        <label className="text-xs font-semibold">Job title<input className={`${field} mt-1 block w-full`} value={c.title} onChange={set("title")} /></label>
        <label className="text-xs font-semibold">City<input className={`${field} mt-1 block w-full`} value={c.city} onChange={set("city")} /></label>
        <label className="text-xs font-semibold">Country<input className={`${field} mt-1 block w-full`} value={c.country} onChange={set("country")} /></label>
        <label className="text-xs font-semibold sm:col-span-3">Notes about them (optional)<textarea rows={2} maxLength={1000} placeholder="Anything true and useful, for example “Runs a weekly fintech newsletter in Lagos”. The agent may use it for a personal line." className={`${field} mt-1 block w-full`} value={c.notes} onChange={set("notes")} /></label>
        <div className="sm:col-span-3"><Button type="submit" disabled={add.isPending}>{add.isPending ? "Adding…" : "Add contact"}</Button></div>
      </form>
      <div className="mt-4 border-t border-line pt-4">
        <p className="text-sm font-semibold">Or upload a CSV</p>
        <p className="mt-1 text-sm text-muted">The first row is a header. Only <code>email</code> is required. These are understood: name (or first name and last name), company, title, website, city, country, and notes (anything true about them, used for personal lines).</p>
        <div className="mt-2 flex flex-wrap items-center gap-3"><input type="file" accept=".csv,text/csv" aria-label="Contacts CSV file" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} />{busy && <span aria-busy="true" className="text-sm text-muted">Uploading…</span>}</div>
      </div>
      <ErrorBox error={add.error} />
      {fileErr && <p role="alert" className="mt-3 rounded-lg border-2 border-brand-red bg-red-tint p-3 text-sm">{fileErr}</p>}
      {res && <AddResultNote r={res} />}
    </section>
  );
}

function Readiness({ r }: { r?: Readiness }) {
  if (!r) return null;
  return (
    <div className="space-y-2">
      {r.blocker ? <Notice tone="warn">{r.blocker}</Notice> : <Notice tone="ok">Sending from <strong>{r.mailbox}</strong>. {r.sent_today} of {r.daily_limit} emails used today.{r.paused ? " Outreach is paused in the settings, so nothing goes out." : ""}</Notice>}
    </div>
  );
}

// ---------------------------------------------------------------- templates
function Editor({ t, tags, onDone }: { t: Template | null; tags: Readiness["tags"]; onDone: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(t?.name ?? "");
  const [subject, setSubject] = useState(t?.subject ?? "");
  const [body, setBody] = useState(t?.body ?? "");
  const [brief, setBrief] = useState("");
  const [seen, setSeen] = useState<{ subject: string; body: string } | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const save = useMutation({ mutationFn: () => call<Template>(t ? `${BASE}/templates/${t.id}` : `${BASE}/templates`, t ? "PUT" : "POST", { name, subject, body }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ["po-templates"] }); onDone(); } });
  const write = useMutation({ mutationFn: () => call<{ subject: string; body: string }>(`${BASE}/templates/draft`, "POST", { brief }), onSuccess: (d) => { setSubject(d.subject); setBody(d.body); setSeen(null); } });
  const preview = useMutation({ mutationFn: () => call<{ subject: string; body: string }>(`${BASE}/preview`, "POST", { subject, body }), onSuccess: setSeen });
  const test = useMutation({ mutationFn: () => call<{ sent_to: string }>(`${BASE}/test-send`, "POST", { subject, body }) });
  const insert = (key: string) => {
    const el = area.current; const tag = `{{${key}}}`;
    if (!el) { setBody(body + tag); return; }
    const a = el.selectionStart ?? body.length; const b = el.selectionEnd ?? a;
    setBody(body.slice(0, a) + tag + body.slice(b));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + tag.length, a + tag.length); });
  };
  return (
    <div className="space-y-4 rounded-xl border-2 border-ink bg-white p-4">
      <div className="rounded-lg bg-paper p-3">
        <label className="text-xs font-semibold">Let the agent write the first version
          <textarea className={`${field} mt-1 block w-full`} rows={2} placeholder="Who it is for, what we offer, and the one thing we want them to do. For example: founders of African startups; we turn their launch news into a news video and publish it on news sites; ask for a 10 minute call." value={brief} onChange={(e) => setBrief(e.target.value)} />
        </label>
        <div className="mt-2"><Button type="button" variant="secondary" disabled={write.isPending || brief.trim().length < 10} onClick={() => write.mutate()}>{write.isPending ? "Writing…" : "Write it for me"}</Button></div>
        <ErrorBox error={write.error} />
      </div>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <label className="block text-xs font-semibold">Template name<input required maxLength={120} className={`${field} mt-1 block w-full`} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="block text-xs font-semibold">Subject<input required maxLength={250} className={`${field} mt-1 block w-full`} value={subject} onChange={(e) => setSubject(e.target.value)} /></label>
        <div>
          <label className="block text-xs font-semibold" htmlFor="po-body">Email</label>
          <textarea id="po-body" ref={area} required rows={10} maxLength={8000} className={`${field} mt-1 block w-full font-mono`} value={body} onChange={(e) => setBody(e.target.value)} />
          <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Merge fields">
            <span className="text-xs text-muted">Insert:</span>
            {tags.map((g) => <button key={g.key} type="button" title={`${g.label}, for example “${g.example}”`} onClick={() => insert(g.key)} className="rounded-full border border-line bg-white px-2.5 py-1 text-xs font-semibold hover:border-ink">{`{{${g.key}}}`}</button>)}
          </div>
          <p className="mt-1 text-xs text-muted">Add a fallback after a bar for details that may be empty, like {"{{first_name|there}}"}. The unsubscribe line and your postal address are added to every email automatically.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : t ? "Save changes" : "Save template"}</Button>
          <Button type="button" variant="secondary" disabled={preview.isPending || !subject || !body} onClick={() => preview.mutate()}>Preview</Button>
          <Button type="button" variant="secondary" disabled={test.isPending || !subject || !body} onClick={() => test.mutate()}>{test.isPending ? "Sending…" : "Send a test to me"}</Button>
          <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
          {test.isSuccess && <span role="status" className="text-sm">Test sent to {test.data.sent_to}.</span>}
        </div>
        <ErrorBox error={save.error ?? preview.error ?? test.error} />
      </form>
      {seen && <div className="rounded-lg border border-line bg-paper p-3 text-sm" aria-label="Preview"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Preview with example details</p><p className="mt-1 font-bold">{seen.subject}</p><pre className="mt-2 whitespace-pre-wrap font-sans">{seen.body}</pre></div>}
    </div>
  );
}

export function TemplatesTab() {
  const qc = useQueryClient();
  const canEdit = useCan()("marketing.manage");
  const ready = useReadiness();
  const list = useQuery({ queryKey: ["po-templates"], queryFn: () => call<{ items: Template[] }>(`${BASE}/templates`) });
  const [editing, setEditing] = useState<Template | "new" | null>(null);
  const del = useMutation({ mutationFn: (id: string) => call(`${BASE}/templates/${id}`, "DELETE"), onSuccess: () => qc.invalidateQueries({ queryKey: ["po-templates"] }) });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-xl font-bold">Templates</h2><p className="mt-1 text-sm text-muted">The emails we send to prospects. Write one yourself or let the agent draft it, and use merge fields so each person gets their own name and company.</p></div>
        {canEdit && editing === null && <Button onClick={() => setEditing("new")}>New template</Button>}
      </div>
      {editing !== null && <Editor key={editing === "new" ? "new" : editing.id} t={editing === "new" ? null : editing} tags={ready.data?.tags ?? []} onDone={() => setEditing(null)} />}
      <ErrorBox error={list.error ?? del.error} />
      <ul className="space-y-2">
        {(list.data?.items ?? []).map((t) => (
          <li key={t.id} className="rounded-xl border border-line bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><strong>{t.name}</strong><p className="truncate text-sm text-muted">{t.subject}</p></div>{canEdit && <div className="flex gap-2"><Button variant="secondary" onClick={() => setEditing(t)}>Edit</Button><Button variant="danger" disabled={del.isPending} onClick={() => { if (window.confirm(`Delete “${t.name}”? Campaigns already made keep their words.`)) del.mutate(t.id); }}>Delete</Button></div>}</div>
            <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap font-sans text-sm text-muted">{t.body}</pre>
          </li>
        ))}
      </ul>
      {!list.data?.items.length && !list.isLoading && editing === null && <p className="rounded-xl border border-dashed border-line bg-white p-8 text-center text-sm text-muted">No templates yet. Create one to start.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- campaigns
const TONE: Record<string, string> = { running: "bg-lime-tint", paused: "bg-brand-peach", draft: "border border-line bg-paper text-muted", stopped: "border border-line bg-paper text-muted", sent: "bg-lime-tint", replied: "bg-lilac", stopped_by_person: "bg-red-tint", failed: "bg-red-tint" };
const SEND_LABEL: Record<string, string> = { sent: "Sent", replied: "Replied", stopped: "Asked to stop", failed: "Failed", skipped: "Skipped" };

function NewCampaign({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const templates = useQuery({ queryKey: ["po-templates"], queryFn: () => call<{ items: Template[] }>(`${BASE}/templates`) });
  const lists = useLists();
  const [f, setF] = useState({ name: "", template_id: "", source: "", daily_cap: 30, gap_minutes: 5, personalise: false, personal_brief: "" });
  const [tried, setTried] = useState<{ contact: string; company: string; line: string; nothing_to_say: boolean; facts_used: Record<string, string> } | null>(null);
  const tryIt = useMutation({ mutationFn: () => call<NonNullable<typeof tried>>(`${BASE}/personal-preview`, "POST", { brief: f.personal_brief }), onSuccess: setTried });
  const create = useMutation({ mutationFn: () => call<Campaign>(`${BASE}/campaigns`, "POST", { ...f, template_id: f.template_id || null }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ["po-campaigns"] }); onDone(); } });
  const picked = lists.data?.items.find((l) => l.name === f.source);
  const ready = f.source ? picked?.ready : lists.data?.items.reduce((n, l) => n + l.ready, 0);
  return (
    <form className="grid gap-3 rounded-xl border-2 border-ink bg-white p-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
      <label className="text-xs font-semibold sm:col-span-2">Campaign name<input required className={`${field} mt-1 block w-full`} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label className="text-xs font-semibold">Email to send<select required className={`${field} mt-1 block w-full`} value={f.template_id} onChange={(e) => setF({ ...f, template_id: e.target.value })}><option value="">Choose a template…</option>{(templates.data?.items ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <label className="text-xs font-semibold">Send to<select className={`${field} mt-1 block w-full`} value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}><option value="">Every ready contact</option>{(lists.data?.items ?? []).map((l) => <option key={l.name} value={l.name}>{l.name} ({l.ready} ready)</option>)}</select></label>
      <label className="text-xs font-semibold">At most per day<input type="number" min={1} max={500} className={`${field} mt-1 block w-full`} value={f.daily_cap} onChange={(e) => setF({ ...f, daily_cap: Number(e.target.value) })} /></label>
      <label className="text-xs font-semibold">Minutes between emails<input type="number" min={1} max={240} className={`${field} mt-1 block w-full`} value={f.gap_minutes} onChange={(e) => setF({ ...f, gap_minutes: Number(e.target.value) })} /></label>
      <div className="rounded-lg bg-paper p-3 sm:col-span-2">
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={f.personalise} onChange={(e) => setF({ ...f, personalise: e.target.checked })} /><span><b>Personalise each email with the agent.</b> It writes one short line per person for <code>{"{{personal_line}}"}</code> in your template, using only what is in your list about them (what they do, sector, city, role, your notes). It looks nothing up, and when there is nothing real to say it leaves the line out.</span></label>
        {f.personalise && (
          <div className="mt-3 space-y-2">
            <label className="block text-xs font-semibold">The angle (optional)<input maxLength={600} className={`${field} mt-1 block w-full`} placeholder="For example: we turn launch news into a news video" value={f.personal_brief} onChange={(e) => setF({ ...f, personal_brief: e.target.value })} /></label>
            <Button type="button" variant="secondary" disabled={tryIt.isPending} onClick={() => tryIt.mutate()}>{tryIt.isPending ? "Writing…" : "Try it on a contact"}</Button>
            <ErrorBox error={tryIt.error} />
            {tried && <div role="status" className="rounded-lg border border-line bg-white p-3 text-sm"><p className="text-xs font-semibold uppercase tracking-wide text-muted">For {tried.contact}{tried.contact !== tried.company ? ` (${tried.company})` : ""}</p>{tried.line ? <p className="mt-1">{tried.line}</p> : <p className="mt-1 text-muted">{tried.nothing_to_say ? "Nothing to go on for this contact (only a name and company), so the line would be left out. Add notes or a description to get one." : "The line would be left out."}</p>}</div>}
          </div>
        )}
      </div>
      <p className="text-sm text-muted sm:col-span-2">{ready ?? "…"} contacts are ready. At this pace that is about {ready ? Math.ceil(ready / Math.max(1, f.daily_cap)) : "…"} {ready === 1 ? "day" : "days"}. New contacts added to the list later are sent too. Start slowly: a new mailbox that sends too much too fast gets blocked.</p>
      <div className="flex gap-2 sm:col-span-2"><Button type="submit" disabled={create.isPending || !f.template_id}>{create.isPending ? "Creating…" : "Create campaign"}</Button><Button type="button" variant="secondary" onClick={onDone}>Cancel</Button></div>
      <div className="sm:col-span-2"><ErrorBox error={create.error} /></div>
    </form>
  );
}

function Detail({ c }: { c: Campaign }) {
  const [status, setStatus] = useState("");
  const paged = usePaged(["po-sends", c.id, status], (limit, offset) => call<{ items: Send[]; total: number }>(`${BASE}/campaigns/${c.id}?limit=${limit}&offset=${offset}${status ? `&status=${status}` : ""}`), { size: 20 });
  const next = useQuery({ queryKey: ["po-next", c.id, c.waiting, c.sent], queryFn: () => call<{ items: { id: string; company: string; email: string; contact_name: string }[] }>(`${BASE}/campaigns/${c.id}/next`) });
  return (
    <div className="space-y-3 border-t border-line p-4 text-sm">
      <details><summary className="cursor-pointer font-semibold">The email ({c.subject})</summary><pre className="mt-2 whitespace-pre-wrap font-sans text-muted">{c.body}</pre></details>
      {next.data && next.data.items.length > 0 && <div><p className="text-xs font-semibold uppercase tracking-wide text-muted">Next in line</p><p className="mt-1">{next.data.items.slice(0, 5).map((p) => p.contact_name ? `${p.contact_name} (${p.company})` : p.company).join(", ")}{c.waiting > 5 ? ` and ${c.waiting - 5} more` : ""}</p></div>}
      <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">{[["", "All"], ["sent", "Sent"], ["replied", "Replied"], ["stopped", "Asked to stop"], ["failed", "Failed"]].map(([k, l]) => <button key={k} type="button" aria-pressed={status === k} onClick={() => setStatus(k)} className={`min-h-9 rounded-full border px-3 text-sm font-semibold ${status === k ? "border-ink bg-brand-green" : "border-line bg-white hover:border-ink"}`}>{l}</button>)}</div>
      <ErrorBox error={paged.query.error} />
      <ul className="space-y-2">
        {paged.items.map((s) => (
          <li key={s.id} className="rounded-lg border border-line p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="min-w-0"><strong>{s.contact_name || s.company}</strong> <span className="text-muted">{s.email}</span></span><span className="flex items-center gap-2"><span className="text-xs text-muted">{new Date(s.sent_at).toLocaleString()}</span><span className={`${chip} ${TONE[s.status === "stopped" ? "stopped_by_person" : s.status] ?? ""}`}>{SEND_LABEL[s.status] ?? s.status}</span></span></div>
            {s.personal_line && <p className="mt-2 text-muted"><span className="font-semibold">Personal line:</span> {s.personal_line}</p>}
            {s.error && <p className="mt-1 text-brand-red">{s.error}</p>}
            {s.reply && <p className="mt-2 rounded bg-paper p-2"><span className="font-semibold">Their reply:</span> {s.reply}</p>}
          </li>
        ))}
      </ul>
      {!paged.items.length && !paged.query.isLoading && <p className="text-muted">Nothing sent yet.</p>}
      <Pager total={paged.total} page={paged.page} size={paged.size} onPage={paged.setPage} noun="emails" busy={paged.query.isFetching} />
    </div>
  );
}

function CampaignRow({ c, canEdit }: { c: Campaign; canEdit: boolean }) {
  const qc = useQueryClient();
  const act = useMutation({ mutationFn: (a: string) => call<Campaign>(`${BASE}/campaigns/${c.id}/${a}`, "POST"), onSuccess: () => { void qc.invalidateQueries({ queryKey: ["po-campaigns"] }); void qc.invalidateQueries({ queryKey: ["po-ready"] }); } });
  const stats: [string, number][] = [["Sent", c.sent], ["Waiting", c.waiting], ["Replied", c.replied], ["Asked to stop", c.stopped], ["Failed", c.failed]];
  return (
    <li className="rounded-xl border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0"><strong>{c.name}</strong> <span className={`${chip} ${TONE[c.status] ?? ""}`}>{c.status[0].toUpperCase() + c.status.slice(1)}</span>{c.personalise && <span className={`${chip} ml-1 bg-lilac`}>Personalised</span>}<p className="text-sm text-muted">{c.source || "Every ready contact"} · up to {c.daily_cap} a day, {c.gap_minutes} min apart · {c.sent_today} sent today</p></div>
        {canEdit && <div className="flex flex-wrap gap-2">
          {(c.status === "draft" || c.status === "paused") && <Button disabled={act.isPending} onClick={() => act.mutate(c.status === "draft" ? "start" : "resume")}>{c.status === "draft" ? "Start sending" : "Resume"}</Button>}
          {c.status === "running" && <Button variant="secondary" disabled={act.isPending} onClick={() => act.mutate("pause")}>Pause</Button>}
          {c.failed > 0 && c.status !== "stopped" && <Button variant="secondary" disabled={act.isPending} onClick={() => act.mutate("retry-failed")}>Try failed again</Button>}
          {c.status !== "stopped" && <Button variant="danger" disabled={act.isPending} onClick={() => { if (window.confirm("Stop this campaign for good? Nobody else will be written to.")) act.mutate("stop"); }}>Stop</Button>}
        </div>}
      </div>
      {c.paused_reason && <p className="px-4 pb-3 text-sm font-semibold text-brand-red">{c.paused_reason}</p>}
      <dl className="grid grid-cols-3 gap-2 px-4 pb-4 text-center sm:grid-cols-5">{stats.map(([k, v]) => <div key={k} className="rounded-lg bg-paper p-2"><dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{k}</dt><dd className="text-xl font-bold tabular-nums">{v}</dd></div>)}</dl>
      <div className="px-4 pb-3"><ErrorBox error={act.error} /></div>
      <details><summary className="cursor-pointer border-t border-line px-4 py-3 text-sm font-semibold hover:bg-paper">Who was written to</summary><Detail c={c} /></details>
    </li>
  );
}

export function OutreachTab() {
  const canEdit = useCan()("marketing.manage");
  const ready = useReadiness();
  const [creating, setCreating] = useState(false);
  const list = useQuery({ queryKey: ["po-campaigns"], queryFn: () => call<{ items: Campaign[] }>(`${BASE}/campaigns`), refetchInterval: 30000 });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-xl font-bold">Sends</h2><p className="mt-1 text-sm text-muted">Send a template to your contacts, a few at a time, from the connected Gmail. Replies come back to the same mailbox, and anyone who replies STOP is never written to again.</p></div>
        {canEdit && !creating && <Button onClick={() => setCreating(true)}>New campaign</Button>}
      </div>
      {ready.data && !ready.data.blocker && <Readiness r={ready.data} />}
      {creating && <NewCampaign onDone={() => setCreating(false)} />}
      <ErrorBox error={list.error ?? ready.error} />
      <ul className="space-y-3">{(list.data?.items ?? []).map((c) => <CampaignRow key={c.id} c={c} canEdit={canEdit} />)}</ul>
      {!list.data?.items.length && !list.isLoading && !creating && <p className="rounded-xl border border-dashed border-line bg-white p-8 text-center text-sm text-muted">No campaigns yet. Add contacts under Prospects, write a template, then create a campaign.</p>}
    </div>
  );
}

// A section of its own, apart from the conversations with outlets: who to write to, what to say, and the sending.
export const PROSPECT_OUTREACH = "/prospect-outreach";
const SECTIONS: [string, string, string][] = [["autopilot", "Autopilot", "Finds startups, gets their contacts and writes to them on its own"], ["contacts", "Found", "Everyone it found, with where each email came from"], ["sends", "Activity", "Who was emailed, who replied, who asked to stop"]];
// Hand tools, for when you want to do a step yourself instead of leaving it to Autopilot.
const ADVANCED: [string, string, string][] = [["research", "Research", "Run a one-off search of your own"], ["templates", "Templates", "Write your own emails to use in a send"]];

export function ProspectOutreachAdmin() {
  const tab = useParams()["*"] ?? "";
  const ready = useReadiness();
  const [more, setMore] = useState(false);
  if (![...SECTIONS, ...ADVANCED].some(([k]) => k === tab)) return <Navigate to={`${PROSPECT_OUTREACH}/autopilot`} replace />;
  return (
    <div className="space-y-5">
      <div><h1 className="text-2xl font-bold">Prospect outreach</h1><p className="mt-1 text-sm text-muted">Write to startups, companies and media people you choose, from the connected Gmail. This is separate from the conversations with outlets on paid requests (see Outreach).</p></div>
      {ready.data?.blocker && <Notice tone="warn">{ready.data.blocker} <Link className="font-semibold underline" to="/outreach">Open Outreach settings</Link></Notice>}
      <nav aria-label="Prospect outreach sections" className="-mx-1 flex gap-2 overflow-x-auto border-b border-line px-1 pb-2 sm:flex-wrap sm:overflow-visible">
        {[...SECTIONS, ...(more || ADVANCED.some(([k]) => k === tab) ? ADVANCED : [])].map(([k, label, hint]) => <NavLink key={k} end to={`${PROSPECT_OUTREACH}/${k}`} title={hint} className={({ isActive }) => `whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-semibold ${isActive ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-ink"}`}>{label}</NavLink>)}
        {!ADVANCED.some(([k]) => k === tab) && !more && <button type="button" onClick={() => setMore(true)} className="whitespace-nowrap px-2 py-1.5 text-sm font-semibold text-muted underline">Advanced</button>}
      </nav>
      <main className="space-y-5">
        {tab === "autopilot" && <AgentTab />}
        {tab === "contacts" && <ProspectsTab />}
        {tab === "research" && <ResearchTab />}
        {tab === "templates" && <TemplatesTab />}
        {tab === "sends" && <OutreachTab />}
      </main>
    </div>
  );
}

// ---------------------------------------------------------------- research
type Run = { id: string; name: string; mode: "sites" | "directory" | "search" | "coverage"; seeds: string[]; country: string; max_sites: number; list_name: string; status: string; error: string; sites_total: number; sites_done: number; sites_blocked: number; articles_read: number; companies_found: number; days: number; auto: boolean; watch: string; created_by: string; pending: number; found: number };
type Finding = { id: string; domain: string; outlet: string; website: string; country: string; city: string; email: string | null; email_kind: string; contact_name: string; contact_title: string; email_source: string; name_source: string; evidence: string; note: string; status: string; article_url: string; article_title: string; one_liner: string; announced: string };
type Watch = { id: string; name: string; mode: Run["mode"]; seeds: string[]; every_hours: number; auto_approve: boolean; enabled: boolean; last_run_at: string | null; list_name: string };
const RESEARCH = `${BASE}/research`;
const REPEATS: [number, string][] = [[0, "Just once"], [24, "Every day"], [168, "Every week"]];
const RUN_TONE: Record<string, string> = { queued: "bg-brand-peach", running: "bg-lime-tint", done: "bg-brand-green", failed: "bg-red-tint", cancelled: "border border-line bg-paper text-muted" };
const MODES: [Run["mode"], string, string][] = [["coverage", "Tech platforms", "Give a news site or its startups section. It reads the articles it published recently, picks the companies they announce, then researches each one for a contact."], ["sites", "Websites I give", "A list of outlet or blog websites, one per line."], ["directory", "A page that lists outlets", "A directory, ranking or Wikipedia list: it reads the outlets that page links to."], ["search", "Search words", "It searches the web for outlets. Needs a search key on the server."]];

function NewResearch({ searchOk, onDone }: { searchOk: boolean; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: "", mode: "coverage" as Run["mode"], text: "", country: "", max_sites: 25, list_name: "", days: 30, repeat: 24, auto: true });
  const create = useMutation({
    mutationFn: () => {
      const body = { name: f.name, mode: f.mode, seeds: f.mode === "sites" || f.mode === "coverage" ? f.text.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean) : [f.text.trim()], country: f.country, max_sites: f.max_sites, list_name: f.list_name, days: f.days, auto: f.auto };
      return f.repeat ? call<unknown>(`${RESEARCH}/watches`, "POST", { ...body, every_hours: f.repeat }) : call<unknown>(`${RESEARCH}/runs`, "POST", body);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["po-research"] }); void qc.invalidateQueries({ queryKey: ["po-watches"] }); onDone(); },
  });
  return (
    <form className="grid gap-3 rounded-xl border-2 border-ink bg-white p-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
      <label className="text-xs font-semibold sm:col-span-2">Name this research<input required maxLength={120} placeholder="For example: Nigerian tech blogs" className={`${field} mt-1 block w-full`} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <fieldset className="sm:col-span-2"><legend className="text-xs font-semibold">Where should it look?</legend>
        <div className="mt-1 grid gap-2 sm:grid-cols-2">{MODES.map(([k, label, hint]) => <label key={k} className={`cursor-pointer rounded-lg border p-3 text-sm ${f.mode === k ? "border-ink bg-brand-green" : "border-line hover:border-ink"} ${k === "search" && !searchOk ? "opacity-60" : ""}`}><input type="radio" name="research-mode" className="mr-2" checked={f.mode === k} onChange={() => setF({ ...f, mode: k, text: "" })} /><b>{label}</b><span className="mt-1 block text-xs text-muted">{hint}{k === "search" && !searchOk ? " Not set up yet." : ""}</span></label>)}</div>
      </fieldset>
      {f.mode === "sites" && <label className="text-xs font-semibold sm:col-span-2">Websites (one per line)<textarea required rows={5} className={`${field} mt-1 block w-full font-mono`} placeholder={"techcabal.com\nexample-blog.com"} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></label>}
      {f.mode === "coverage" && <label className="text-xs font-semibold sm:col-span-2">Platform addresses (one per line)<textarea required rows={3} className={`${field} mt-1 block w-full font-mono`} placeholder={"https://techcabal.com\nhttps://techpoint.africa/startups"} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></label>}
      {f.mode === "coverage" && <label className="text-xs font-semibold">Articles from the last (days)<input type="number" min={1} max={365} className={`${field} mt-1 block w-full`} value={f.days} onChange={(e) => setF({ ...f, days: Number(e.target.value) })} /></label>}
      {f.mode === "directory" && <label className="text-xs font-semibold sm:col-span-2">Address of the page<input required type="url" className={`${field} mt-1 block w-full`} placeholder="https://…" value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></label>}
      {f.mode === "search" && <label className="text-xs font-semibold sm:col-span-2">Search words<input required className={`${field} mt-1 block w-full`} placeholder="technology news blogs in Kenya" value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></label>}
      <label className="text-xs font-semibold">Country (optional)<input maxLength={100} className={`${field} mt-1 block w-full`} value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} /></label>
      <label className="text-xs font-semibold">{f.mode === "coverage" ? "Most companies to research" : "Most websites to read"}<input type="number" min={1} max={100} className={`${field} mt-1 block w-full`} value={f.max_sites} onChange={(e) => setF({ ...f, max_sites: Number(e.target.value) })} /></label>
      <label className="text-xs font-semibold sm:col-span-2">List the approved contacts go into<input maxLength={200} placeholder={f.name || "Same as the name"} className={`${field} mt-1 block w-full`} value={f.list_name} onChange={(e) => setF({ ...f, list_name: e.target.value })} /></label>
      <fieldset className="rounded-lg border border-line p-3 sm:col-span-2"><legend className="px-1 text-xs font-semibold">Automation</legend>
        <label className="text-xs font-semibold">Repeat<select className={`${field} mt-1 block w-full sm:w-64`} value={f.repeat} onChange={(e) => setF({ ...f, repeat: Number(e.target.value) })}>{REPEATS.map(([h, l]) => <option key={h} value={h}>{l}</option>)}</select></label>
        <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={f.auto} onChange={(e) => setF({ ...f, auto: e.target.checked })} /><span><b>Add contacts to my list automatically</b><span className="block text-xs text-muted">Only those with an email the company published itself. Leads with no address wait for you. Adding a contact never sends an email; a running campaign on this list sends within its daily limit.</span></span></label>
      </fieldset>
      <p className="text-sm text-muted sm:col-span-2">It reads each site’s public contact, about, team and advertising pages like a polite visitor: it obeys robots.txt, reads only a few pages per site, and never guesses an email. {f.auto ? "Contacts it is sure of are added to your list on their own." : "Nothing it finds can be emailed until you approve it."}</p>
      <div className="flex gap-2 sm:col-span-2"><Button type="submit" disabled={create.isPending}>{create.isPending ? "Starting…" : "Start research"}</Button><Button type="button" variant="secondary" onClick={onDone}>Cancel</Button></div>
      <div className="sm:col-span-2"><ErrorBox error={create.error} /></div>
    </form>
  );
}

function FindingRow({ f, checked, onCheck }: { f: Finding; checked: boolean; onCheck: (on: boolean) => void }) {
  const pending = f.status === "pending";
  return (
    <li className="rounded-lg border border-line bg-white p-3 text-sm">
      <div className="flex items-start gap-3">
        {pending && <input type="checkbox" className="mt-1" aria-label={`Select ${f.contact_name || f.email || f.outlet}`} checked={checked} onChange={(e) => onCheck(e.target.checked)} />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0"><strong>{f.outlet || f.domain}</strong> <span className="text-muted">{f.domain}{f.country ? ` · ${f.country}` : ""}{f.city ? `, ${f.city}` : ""}</span></span>
            <span className={`${chip} ${f.status === "approved" ? "bg-brand-green" : f.status === "rejected" ? "border border-line bg-paper text-muted" : "bg-lime-tint"}`}>{f.status === "pending" ? "Needs review" : f.status[0].toUpperCase() + f.status.slice(1)}</span>
          </div>
          <p className="mt-1">{f.contact_name ? <b>{f.contact_name}</b> : <span className="text-muted">No person named</span>}{f.contact_title ? `, ${f.contact_title}` : ""}{f.email ? <> · <span className={`${chip} bg-paper`}>{f.email}</span></> : <span className="text-muted"> · no email published</span>}</p>
          {f.article_url && <p className="mt-1 text-xs">Announced: <a className="break-all font-semibold underline" href={safeUrl(f.article_url)} target="_blank" rel="noreferrer">{f.article_title || f.article_url}</a>{f.announced ? ` — ${f.announced}` : ""}{f.one_liner ? `. ${f.one_liner}` : ""}</p>}
          {f.note && <p className="mt-1 font-semibold text-muted">{f.note}</p>}
          <p className="mt-1 text-xs text-muted">{f.email_source && <>Email found on <a className="break-all underline" href={safeUrl(f.email_source)} target="_blank" rel="noreferrer">{f.email_source}</a>. </>}{f.name_source && f.name_source !== f.email_source && <>Named on <a className="break-all underline" href={safeUrl(f.name_source)} target="_blank" rel="noreferrer">{f.name_source}</a>.</>}</p>
          {f.evidence && <p className="mt-1 rounded bg-paper p-2 text-xs text-muted">“…{f.evidence}…”</p>}
        </div>
      </div>
    </li>
  );
}

function Review({ run }: { run: Run }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState("pending");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const qs = `status=${status}${search.trim() ? `&q=${encodeURIComponent(search.trim())}` : ""}`;
  const paged = usePaged(["po-findings", run.id, qs, run.pending], (limit, offset) => call<{ items: Finding[]; total: number }>(`${RESEARCH}/runs/${run.id}?${qs}&limit=${limit}&offset=${offset}`), { size: 25 });
  const done = () => { setPicked(new Set()); for (const k of ["po-research", "po-findings", "po-lists", "prospects", "prospects-summary"]) void qc.invalidateQueries({ queryKey: [k] }); };
  const approve = useMutation({ mutationFn: (ids: string[] | null) => call<{ contacts_added: number; already_had: number; blocked: number; list_name: string }>(`${RESEARCH}/runs/${run.id}/approve`, "POST", { ids }), onSuccess: done });
  const reject = useMutation({ mutationFn: (ids: string[] | null) => call<{ rejected: number }>(`${RESEARCH}/runs/${run.id}/reject`, "POST", { ids }), onSuccess: done });
  const ids = [...picked];
  const toggle = (id: string, on: boolean) => setPicked((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  return (
    <div className="space-y-3 border-t border-line p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">{[["pending", "Needs review"], ["approved", "Approved"], ["rejected", "Rejected"], ["", "All"]].map(([k, l]) => <button key={k} type="button" aria-pressed={status === k} onClick={() => { setStatus(k); setPicked(new Set()); }} className={`min-h-9 rounded-full border px-3 text-sm font-semibold ${status === k ? "border-ink bg-brand-green" : "border-line bg-white hover:border-ink"}`}>{l}</button>)}</div>
        <input type="search" aria-label="Search findings" placeholder="Search outlet, email or name…" value={search} onChange={(e) => setSearch(e.target.value)} className={`${field} min-w-0 flex-1`} />
      </div>
      {status === "pending" && paged.items.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={approve.isPending || !ids.length} onClick={() => approve.mutate(ids)}>Approve {ids.length ? `${ids.length} selected` : "selected"}</Button>
          <Button variant="secondary" disabled={approve.isPending || !run.pending} onClick={() => { if (window.confirm(`Approve all ${run.pending} waiting findings? They become contacts in “${run.list_name}”. Nothing is emailed.`)) approve.mutate(null); }}>Approve all {run.pending}</Button>
          <Button variant="secondary" disabled={reject.isPending || !ids.length} onClick={() => reject.mutate(ids)}>Reject selected</Button>
          <button type="button" className="text-sm font-semibold underline" onClick={() => setPicked(new Set(paged.items.map((f) => f.id)))}>Select this page</button>
        </div>
      )}
      {approve.data && <p role="status" className="rounded-lg bg-lime-tint p-3 text-sm">{approve.data.contacts_added} added to “{approve.data.list_name}”{approve.data.already_had ? `, ${approve.data.already_had} already in your list` : ""}{approve.data.blocked ? `, ${approve.data.blocked} left out (on the do-not-email list)` : ""}. They are ready to write to under <b>Sends</b>; nothing has been emailed.</p>}
      <ErrorBox error={paged.query.error ?? approve.error ?? reject.error} />
      <ul className="space-y-2">{paged.items.map((f) => <FindingRow key={f.id} f={f} checked={picked.has(f.id)} onCheck={(on) => toggle(f.id, on)} />)}</ul>
      {!paged.items.length && !paged.query.isLoading && <p className="text-sm text-muted">{status === "pending" ? (run.status === "running" || run.status === "queued" ? "Nothing to review yet. Findings appear here as each site is read." : "Nothing waiting for review.") : "Nothing here."}</p>}
      <Pager total={paged.total} page={paged.page} size={paged.size} onPage={paged.setPage} noun="findings" busy={paged.query.isFetching} />
    </div>
  );
}

function RunRow({ run, canEdit }: { run: Run; canEdit: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const cancel = useMutation({ mutationFn: () => call<Run>(`${RESEARCH}/runs/${run.id}/cancel`, "POST"), onSuccess: () => qc.invalidateQueries({ queryKey: ["po-research"] }) });
  const active = run.status === "queued" || run.status === "running";
  const pct = run.sites_total ? Math.round((run.sites_done / run.sites_total) * 100) : 0;
  return (
    <li className="rounded-xl border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0"><strong>{run.name}</strong> <span className={`${chip} ${RUN_TONE[run.status] ?? ""}`}>{run.status[0].toUpperCase() + run.status.slice(1)}</span>
          <p className="text-sm text-muted">{MODES.find((m) => m[0] === run.mode)?.[1]}{run.watch ? " · automatic" : ""} · {run.mode === "sites" || run.mode === "coverage" ? `${run.seeds.length} ${run.seeds.length === 1 ? (run.mode === "sites" ? "website" : "platform") : (run.mode === "sites" ? "websites" : "platforms")}` : run.seeds[0]} · into “{run.list_name}”</p></div>
        <div className="flex flex-wrap gap-2">
          <Button variant={run.pending ? "primary" : "secondary"} onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Hide" : run.pending ? `Review ${run.pending}` : "Open"}</Button>
          {canEdit && active && <Button variant="danger" disabled={cancel.isPending} onClick={() => cancel.mutate()}>Cancel</Button>}
        </div>
      </div>
      <div className="px-4 pb-4 text-sm">
        {run.status !== "queued" && <div><div className="h-2 overflow-hidden rounded-full bg-paper" role="progressbar" aria-label="Websites read" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-brand-green" style={{ width: `${pct}%` }} /></div><p className="mt-1 text-muted">{run.mode === "coverage" ? `${run.articles_read} articles read · ${run.companies_found} companies found · ` : ""}{run.sites_done} of {run.sites_total} pages read{run.sites_blocked ? ` · ${run.sites_blocked} could not be read` : ""} · {run.found} findings, {run.pending} waiting for review</p></div>}
        {run.status === "queued" && <p className="text-muted">Waiting to start. It begins within a minute.</p>}
        {run.error && <p className="mt-1 font-semibold text-brand-red">{run.error}</p>}
      </div>
      <ErrorBox error={cancel.error} />
      {open && <Review run={run} />}
    </li>
  );
}

function Watches({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["po-watches"], queryFn: () => call<{ items: Watch[] }>(`${RESEARCH}/watches`) });
  const toggle = useMutation({ mutationFn: (w: Watch) => call<Watch>(`${RESEARCH}/watches/${w.id}`, "PATCH", { enabled: !w.enabled }), onSuccess: () => qc.invalidateQueries({ queryKey: ["po-watches"] }) });
  const del = useMutation({ mutationFn: (w: Watch) => call(`${RESEARCH}/watches/${w.id}`, "DELETE"), onSuccess: () => qc.invalidateQueries({ queryKey: ["po-watches"] }) });
  const items = q.data?.items ?? [];
  if (!items.length) return null;
  return (
    <section className="space-y-2"><h3 className="text-sm font-bold">Running on its own</h3>
      <ul className="space-y-2">{items.map((w) => <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-white p-3 text-sm">
        <div className="min-w-0"><strong>{w.name}</strong> <span className={`${chip} ${w.enabled ? "bg-brand-green" : "border border-line bg-paper text-muted"}`}>{w.enabled ? "On" : "Paused"}</span>
          <p className="text-muted">{REPEATS.find((x) => x[0] === w.every_hours)?.[1] ?? `Every ${w.every_hours} hours`} · {w.auto_approve ? "adds contacts automatically" : "waits for your review"} · into “{w.list_name}”{w.last_run_at ? ` · last started ${new Date(w.last_run_at).toLocaleString()}` : ""}</p></div>
        {canEdit && <div className="flex gap-2"><Button variant="secondary" disabled={toggle.isPending} onClick={() => toggle.mutate(w)}>{w.enabled ? "Pause" : "Resume"}</Button><Button variant="danger" disabled={del.isPending} onClick={() => { if (window.confirm(`Stop and delete “${w.name}”? Contacts it already added stay.`)) del.mutate(w); }}>Delete</Button></div>}
      </li>)}</ul>
      <ErrorBox error={toggle.error ?? del.error} />
    </section>
  );
}

export function ResearchTab() {
  const canEdit = useCan()("marketing.manage");
  const [creating, setCreating] = useState(false);
  const ready = useQuery({ queryKey: ["po-research-ready"], queryFn: () => call<{ search_available: boolean }>(`${RESEARCH}/readiness`) });
  const list = useQuery({ queryKey: ["po-research"], queryFn: () => call<{ items: Run[] }>(`${RESEARCH}/runs`), refetchInterval: (q) => (q.state.data?.items.some((r) => r.status === "queued" || r.status === "running") ? 8000 : false) });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-xl font-bold">Research</h2><p className="mt-1 text-sm text-muted">Find outlets, blogs and news sites and the contacts they publish. It reads their public pages only, records the page each email and name came from, and holds everything for your review before it becomes a contact.</p></div>
        {canEdit && !creating && <Button onClick={() => setCreating(true)}>New research</Button>}
      </div>
      {creating && <NewResearch searchOk={ready.data?.search_available ?? false} onDone={() => setCreating(false)} />}
      <Watches canEdit={canEdit} />
      <ErrorBox error={list.error ?? ready.error} />
      <ul className="space-y-3">{(list.data?.items ?? []).map((r) => <RunRow key={r.id} run={r} canEdit={canEdit} />)}</ul>
      {!list.data?.items.length && !list.isLoading && !creating && <p className="rounded-xl border border-dashed border-line bg-white p-8 text-center text-sm text-muted">No research yet. Start one from a list of websites, a directory page, or search words.</p>}
    </div>
  );
}
