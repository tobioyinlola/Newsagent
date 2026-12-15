import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { safeUrl } from "../../lib/safeUrl";
import { useState } from "react";
import { Pager } from "../../components/Pager";
import { adminCall } from "../../lib/support";
import { usePaged } from "../../lib/usePaged";
import { Button, ErrorBox } from "../components/ui";
import { getToken } from "../lib/auth";
import { useCan } from "../lib/can";
import { AddContacts } from "./ProspectOutreach";

const call = adminCall(getToken);
type Prospect = { id: string; company: string; one_liner: string; website: string; domain: string; region: string; country: string; city: string; source: string; batch: string; source_page: string; contact_name: string; contact_title: string; email: string | null; email_kind: string; email_source: string; status: string; excluded_reason: string; flags: string[]; sources: Record<string, unknown>; notes: string };
type Summary = { total: number; by_status: Record<string, number>; by_region: Record<string, number>; by_source: Record<string, number>; by_email_kind: Record<string, number> };
type ImportResult = { rows: number; created: number; updated: number; unchanged: number; skipped: number; duplicate_emails_dropped: number; unusable_emails: number };

const STATUS: [string, string][] = [["", "All"], ["ready", "Ready to contact"], ["needs_contact", "Needs a contact"], ["excluded", "Excluded"], ["contacted", "Contacted"], ["replied", "Replied"], ["do_not_contact", "Do not contact"]];
const LABEL = Object.fromEntries(STATUS.map(([k, v]) => [k, v]).concat([["signed_up", "Signed up"]]));
const TONE: Record<string, string> = { ready: "bg-lime-tint", needs_contact: "bg-brand-peach", excluded: "border border-line bg-paper text-muted", contacted: "bg-lilac", replied: "bg-lilac", signed_up: "bg-brand-green", do_not_contact: "bg-red-tint" };
const chip = "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold";
const field = "min-h-10 rounded-lg border border-line bg-white px-3 py-1.5 text-sm focus:border-ink";
const link = "break-all underline underline-offset-2";
const REGION: Record<string, string> = { us: "United States", uk: "United Kingdom", eu: "Europe", africa: "Africa", mena: "Middle East & North Africa", ksa: "Saudi Arabia", uae: "UAE", other: "Other" };

function Edit({ p, onSaved }: { p: Prospect; onSaved: () => void }) {
  const [email, setEmail] = useState(p.email ?? "");
  const [src, setSrc] = useState(p.email_source);
  const [name, setName] = useState(p.contact_name);
  const [title, setTitle] = useState(p.contact_title);
  const [notes, setNotes] = useState(p.notes);
  const save = useMutation({ mutationFn: (body: object) => call<Prospect>(`/v1/admin/prospects/${p.id}`, "PATCH", body), onSuccess: onSaved });
  return (
    <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate({ email, email_source: src, contact_name: name, contact_title: title, notes }); }}>
      <label className="text-xs font-semibold">Contact name<input className={`${field} mt-1 block w-full`} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="text-xs font-semibold">Title<input className={`${field} mt-1 block w-full`} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="text-xs font-semibold">Email (only one the company has published)<input type="email" className={`${field} mt-1 block w-full`} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="text-xs font-semibold">Page where it is published<input type="url" className={`${field} mt-1 block w-full`} placeholder="https://…" value={src} onChange={(e) => setSrc(e.target.value)} /></label>
      <label className="text-xs font-semibold sm:col-span-2">Notes<textarea className={`${field} mt-1 block w-full`} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
        {p.status !== "do_not_contact" && <Button type="button" variant="secondary" disabled={save.isPending} onClick={() => save.mutate({ status: "do_not_contact" })}>Never contact</Button>}
        {save.isSuccess && <span role="status" className="text-sm">Saved.</span>}
      </div>
      <div className="sm:col-span-2"><ErrorBox error={save.error} /></div>
    </form>
  );
}

function Row({ p, onSaved, canEdit }: { p: Prospect; onSaved: () => void; canEdit: boolean }) {
  const also = (p.sources.also_listed_in as { source: string; page: string }[] | undefined) ?? [];
  return (
    <li className="rounded-xl border border-line bg-white">
      <details className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4 hover:bg-paper">
          <span className="min-w-0 flex-1">
            <strong className="block truncate">{p.company}</strong>
            <span className="block truncate text-sm text-muted">{p.domain} · {REGION[p.region] ?? p.region}{p.country ? ` · ${p.country}` : ""}</span>
          </span>
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">{p.source}{p.batch ? ` ${p.batch}` : ""}</span>
            {p.email ? <span className={`${chip} ${p.email_kind === "unusable" ? "border border-line bg-paper text-muted line-through" : "bg-lime-tint"}`} title={p.email_kind}>{p.email}</span> : <span className={`${chip} border border-line bg-paper text-muted`}>No email</span>}
            <span className={`${chip} ${TONE[p.status] ?? ""}`}>{LABEL[p.status] ?? p.status}</span>
          </span>
        </summary>
        <div className="space-y-3 border-t border-line p-4 text-sm">
          {p.one_liner && <p>{p.one_liner}</p>}
          {p.excluded_reason && <p className="font-semibold">Excluded: {p.excluded_reason}</p>}
          <dl className="grid gap-3 sm:grid-cols-2">
            <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Website</dt><dd>{p.website ? <a className={link} href={safeUrl(p.website)} target="_blank" rel="noreferrer">{p.website}</a> : "—"}</dd></div>
            <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Found on</dt><dd>{p.source_page ? <a className={link} href={safeUrl(p.source_page)} target="_blank" rel="noreferrer">{p.source} listing</a> : p.source}{also.map((a) => <span key={a.page}> · <a className={link} href={safeUrl(a.page)} target="_blank" rel="noreferrer">{a.source}</a></span>)}</dd></div>
            <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Contact</dt><dd>{p.contact_name ? `${p.contact_name}${p.contact_title ? `, ${p.contact_title}` : ""}` : "—"}</dd></div>
            <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Email published at</dt><dd>{p.email_source ? <a className={link} href={safeUrl(p.email_source)} target="_blank" rel="noreferrer">{p.email_source}</a> : "—"}{p.email_kind === "unusable" && <span className="block text-muted">This kind of address (careers, jobs, support…) is never used for outreach.</span>}</dd></div>
          </dl>
          {p.flags.length > 0 && <p className="text-muted">Notes from the import: {p.flags.map((f) => f.replaceAll("_", " ")).join(", ")}</p>}
          {canEdit && <Edit p={p} onSaved={onSaved} />}
        </div>
      </details>
    </li>
  );
}

export function ProspectsTab() {
  const qc = useQueryClient();
  const canEdit = useCan()("marketing.manage");
  const [status, setStatus] = useState("ready");
  const [region, setRegion] = useState("");
  const [source, setSource] = useState("");
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState("");
  const [busy, setBusy] = useState(false);
  const sum = useQuery({ queryKey: ["prospects-summary"], queryFn: () => call<Summary>("/v1/admin/prospects/summary") });
  const qs = new URLSearchParams({ ...(status ? { status } : {}), ...(region ? { region } : {}), ...(source ? { source } : {}), ...(search.trim() ? { q: search.trim() } : {}) }).toString();
  const paged = usePaged(["prospects", qs], (limit, offset) => call<{ items: Prospect[]; total: number }>(`/v1/admin/prospects?${qs}${qs ? "&" : ""}limit=${limit}&offset=${offset}`), { size: 25 });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["prospects"] }); void qc.invalidateQueries({ queryKey: ["prospects-summary"] }); };
  const send = async (file: File) => {
    setBusy(true); setImportError(""); setResult(null);
    try {
      const r = await fetch(`${import.meta.env.VITE_API_URL ?? ""}/v1/admin/prospects/import`, { method: "POST", headers: { "Content-Type": "text/csv", Authorization: `Bearer ${getToken() ?? ""}` }, body: await file.text() });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof body.detail === "string" ? body.detail : "The import failed. Please try again.");
      setResult(body as ImportResult); refresh();
    } catch (e) { setImportError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const download = async () => {
    const r = await fetch(`${import.meta.env.VITE_API_URL ?? ""}/v1/admin/prospects/export.csv?${qs || "status="}`, { headers: { Authorization: `Bearer ${getToken() ?? ""}` } });
    if (!r.ok) { setImportError("The download failed. Please try again."); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(await r.blob()); a.download = "prospects.csv"; a.click(); URL.revokeObjectURL(a.href);
  };
  const s = sum.data;
  const tiles: [string, number | undefined, string][] = [["Ready to contact", s?.by_status.ready, "A usable email, company still operating"], ["Need a contact", s?.by_status.needs_contact, "No usable email yet"], ["Excluded", s?.by_status.excluded, "Closed, customers, do-not-email"], ["In the list", s?.total, "Every startup loaded"]];
  return (
    <div className="space-y-5">
      <div><h2 className="text-xl font-bold">Prospects</h2><p className="mt-1 text-sm text-muted">Startups and companies we may reach out to. Every company shows where it was found, and every email shows the page it is published on. Nothing is guessed.</p></div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{tiles.map(([k, v, sub]) => <div key={k} className="rounded-xl border border-line bg-white p-4 shadow-sm"><dt className="text-xs font-semibold uppercase tracking-wide text-muted">{k}</dt><dd className="mt-1 text-3xl font-bold tabular-nums">{v ?? "…"}</dd><dd className="mt-0.5 text-xs text-muted">{sub}</dd></div>)}</dl>
      {canEdit && <AddContacts onAdded={refresh} />}
      {canEdit && (
        <section className="rounded-xl border border-line bg-white p-4" aria-label="Import prospects">
          <h3 className="font-bold">Import a list of startups</h3>
          <p className="mt-1 text-sm text-muted">Upload a CSV with columns such as startup, website, domain, accelerator, region, email, email_source_page and directory_page. Importing the same file again only adds what is new; it never overwrites your edits or touches anyone already contacted. Careers, jobs and support addresses are kept but never counted as contactable.</p>
          <div className="mt-3 flex flex-wrap items-center gap-3"><input type="file" accept=".csv,text/csv" aria-label="Startups CSV file" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void send(f); e.target.value = ""; }} />{busy && <span aria-busy="true" className="text-sm text-muted">Importing…</span>}</div>
          {result && <p role="status" className="mt-3 rounded-lg bg-lime-tint p-3 text-sm">Read {result.rows} rows: {result.created} added, {result.updated} updated, {result.unchanged} unchanged{result.skipped ? `, ${result.skipped} skipped (no name or website)` : ""}. {result.unusable_emails} careers/jobs/support-type addresses set aside{result.duplicate_emails_dropped ? `, ${result.duplicate_emails_dropped} duplicate addresses dropped` : ""}.</p>}
          {importError && <p role="alert" className="mt-3 rounded-lg border-2 border-brand-red bg-red-tint p-3 text-sm">{importError}</p>}
        </section>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">{STATUS.map(([k, l]) => <button key={k} type="button" aria-pressed={status === k} onClick={() => setStatus(k)} className={`min-h-9 rounded-full border px-3 text-sm font-semibold ${status === k ? "border-ink bg-brand-green" : "border-line bg-white hover:border-ink"}`}>{l}{k && s?.by_status[k] !== undefined && <span className="ml-1.5 text-xs opacity-70">{s.by_status[k]}</span>}</button>)}</div>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem_14rem_auto]">
        <input type="search" aria-label="Search prospects" placeholder="Search company, website, email or contact…" value={search} onChange={(e) => setSearch(e.target.value)} className={field} />
        <select aria-label="Region" className={field} value={region} onChange={(e) => setRegion(e.target.value)}><option value="">All regions</option>{Object.keys(s?.by_region ?? {}).sort().map((r) => <option key={r} value={r}>{REGION[r] ?? r} ({s?.by_region[r]})</option>)}</select>
        <select aria-label="Found on" className={field} value={source} onChange={(e) => setSource(e.target.value)}><option value="">All sources</option>{Object.entries(s?.by_source ?? {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => <option key={k} value={k}>{k} ({n})</option>)}</select>
        <Button variant="secondary" onClick={() => void download()}>Download CSV</Button>
      </div>
      <ErrorBox error={paged.query.error ?? sum.error} />
      <ul className="space-y-2">{paged.items.map((p) => <Row key={p.id} p={p} canEdit={canEdit} onSaved={refresh} />)}</ul>
      {!paged.items.length && !paged.query.isLoading && <p className="rounded-xl border border-dashed border-line bg-white p-8 text-center text-sm text-muted">{s?.total ? "No prospects match these filters." : "No prospects yet. Import a CSV above to get started."}</p>}
      <Pager total={paged.total} page={paged.page} size={paged.size} onPage={paged.setPage} noun="prospects" busy={paged.query.isFetching} />
    </div>
  );
}
