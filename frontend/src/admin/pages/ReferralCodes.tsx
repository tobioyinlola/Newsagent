import { useEffect, useState } from "react";
import { Pager } from "../../components/Pager";
import { Button, ErrorBox, Notice } from "../components/ui";
import { getToken } from "../lib/auth";

type Stats = { signups: number; buyers: number; credits_bought: string; revenue_usd: string; videos: number; distributions: number };
type Code = Stats & { id: string; code: string; link: string; person_name: string; email: string; note: string; status: "active" | "paused"; created_by: string; created_at: string };
type Page = { items: Code[]; total: number; totals: { signups: number; buyers: number; credits_bought: string; videos: number; distributions: number } };
type Detail = Code & { businesses: { name: string; email: string; signed_up: string; credits_bought: string; videos: number; distributions: number }[] };

async function call<T>(path = "", method = "GET", data?: unknown): Promise<T> {
  const r = await fetch(`${import.meta.env.VITE_API_URL ?? ""}/v1/admin/referral-codes${path}`, { method, headers: { Authorization: `Bearer ${getToken() ?? ""}`, "Content-Type": "application/json" }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof body.detail === "string" ? body.detail : Array.isArray(body.detail) ? "Check the fields and try again." : "Something went wrong. Please try again.");
  return body as T;
}

const field = "mt-1.5 min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm focus:border-ink";
const num = (v: string) => Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 });
const Badge = ({ status }: { status: string }) => <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${status === "active" ? "bg-brand-green" : "border border-line bg-paper text-muted"}`}>{status}</span>;
const Stat = ({ label, value }: { label: string; value: string | number }) => <div className="rounded-xl border border-line bg-white p-4"><p className="text-2xl font-bold">{value}</p><p className="mt-1 text-xs text-muted">{label}</p></div>;

export function ReferralCodesAdmin() {
  const [rows, setRows] = useState<Page>({ items: [], total: 0, totals: { signups: 0, buyers: 0, credits_bought: "0", videos: 0, distributions: 0 } });
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({ person_name: "", email: "", code: "", note: "" });
  const [open, setOpen] = useState<Detail | null>(null);
  const [edit, setEdit] = useState({ person_name: "", email: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState("");
  const SIZE = 10;
  const load = async (p = page, q = search) => setRows(await call<Page>(`?limit=${SIZE}&offset=${p * SIZE}&q=${encodeURIComponent(q)}`));
  useEffect(() => { void load().catch(setError); }, [page, search]);
  const run = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); setError(null); setMessage(""); try { await fn(); } catch (e) { setError(e); } finally { setBusy(false); } };
  const download = (d: Detail) => {
    const cell = (v: string | number) => { const t = String(v); return /^[=+\-@\t\r]/.test(t) ? `'${t}` : t; }; // a business name can't turn into a spreadsheet formula
    const rows = [["Business", "Email", "Signed up", "Videos", "Credits bought", "Distribution requests"], ...d.businesses.map((b) => [b.name, b.email, b.signed_up.slice(0, 10), b.videos, b.credits_bought, b.distributions])];
    const csv = rows.map((r) => r.map((v) => `"${cell(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `referrals-${d.code}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setMessage("Link copied."); } catch { setMessage(text); } };
  const show = (c: Code) => run(async () => { const d = await call<Detail>(`/${c.id}`); setOpen(d); setEdit({ person_name: d.person_name, email: d.email, note: d.note }); });
  const create = () => run(async () => {
    const made = await call<Code>("", "POST", form);
    setForm({ person_name: "", email: "", code: "", note: "" }); setPage(0); await load(0, search);
    setMessage(`Code “${made.code}” created for ${made.person_name}. Share this link: ${made.link}`);
  });
  const setStatus = (c: Code, status: "active" | "paused") => run(async () => { await call(`/${c.id}`, "PUT", { person_name: c.person_name, email: c.email, note: c.note, status }); await load(); if (open?.id === c.id) await show(c); });
  const saveEdit = () => run(async () => { if (!open) return; await call(`/${open.id}`, "PUT", { ...edit, status: open.status }); await load(); setMessage("Saved."); await show(open); });
  const remove = (c: Code) => run(async () => { if (!window.confirm(`Delete the code “${c.code}”? Links that use it will stop being tracked.`)) return; await call(`/${c.id}`, "DELETE"); setOpen(null); await load(); setMessage("Code deleted."); });
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold">Referral codes</h1>
      <ErrorBox error={error} />{message && <p role="status" className="break-words rounded-lg bg-lime-tint p-3 text-sm">{message}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"><Stat label="Signups" value={rows.totals.signups} /><Stat label="Videos created" value={rows.totals.videos} /><Stat label="Bought credits (businesses)" value={rows.totals.buyers} /><Stat label="Credits purchased" value={num(rows.totals.credits_bought)} /><Stat label="Distribution requests" value={rows.totals.distributions} /></div>
      <form className="space-y-4 rounded-xl border border-line bg-white p-5" aria-label="New referral code" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <h2 className="text-lg font-bold">New code</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold">Person or partner name<input className={field} required minLength={2} maxLength={200} placeholder="Ada Obi" value={form.person_name} onChange={(e) => setForm({ ...form, person_name: e.target.value })} /></label>
          <label className="block text-sm font-semibold">Their email <span className="font-normal text-muted">(optional)</span><input className={field} type="email" maxLength={320} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <label className="block text-sm font-semibold">Custom code <span className="font-normal text-muted">(optional: 3–24 letters, numbers, - or _)</span><input className={field} maxLength={24} placeholder="Leave empty to make one from the name" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></label>
          <label className="block text-sm font-semibold">Note <span className="font-normal text-muted">(optional)</span><input className={field} maxLength={2000} placeholder="Where we met, what we agreed" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
        </div>
        <Button type="submit" disabled={busy}>Create code</Button>
      </form>
      <section className="rounded-xl border border-line bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">All codes</h2><input aria-label="Search codes" type="search" placeholder="Search by name, code or email…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} className="min-h-10 w-full rounded-lg border border-line bg-paper px-3 text-sm sm:w-72" /></div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead><tr className="border-b border-line text-xs uppercase tracking-wide text-muted"><th className="py-2 pr-3">Person</th><th className="pr-3">Code</th><th className="pr-3">Signups</th><th className="pr-3">Videos</th><th className="pr-3">Bought</th><th className="pr-3">Credits</th><th className="pr-3">Distribution</th><th className="pr-3">Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{rows.items.map((c) => (
              <tr key={c.id} className="border-b border-line/60 align-middle">
                <td className="py-3 pr-3"><button type="button" className="text-left font-semibold underline-offset-2 hover:underline" onClick={() => void show(c)}>{c.person_name}</button>{c.email && <span className="block text-xs text-muted">{c.email}</span>}</td>
                <td className="pr-3 font-mono text-xs">{c.code}</td><td className="pr-3">{c.signups}</td><td className="pr-3">{c.videos}</td><td className="pr-3">{c.buyers}</td><td className="pr-3">{num(c.credits_bought)}</td><td className="pr-3">{c.distributions}</td><td className="pr-3"><Badge status={c.status} /></td>
                <td className="space-x-3 whitespace-nowrap py-2 text-right"><button type="button" className="text-xs font-bold underline" onClick={() => void copy(c.link)}>Copy link</button><button type="button" className="text-xs underline" disabled={busy} onClick={() => void setStatus(c, c.status === "active" ? "paused" : "active")}>{c.status === "active" ? "Pause" : "Resume"}</button></td>
              </tr>))}</tbody>
          </table>
          {!rows.items.length && <p className="rounded-lg bg-paper p-4 text-sm text-muted">{search ? "No codes match." : "No codes yet. Make the first one above."}</p>}
        </div>
        <Pager total={rows.total} page={page} size={SIZE} onPage={setPage} noun="codes" />
      </section>
      {open && (
        <section className="space-y-4 rounded-xl border border-line bg-white p-5" aria-label={`Code ${open.code}`}>
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-bold">{open.person_name} <Badge status={open.status} /></h2><p className="mt-1 text-sm">{open.email ? <a className="underline" href={`mailto:${open.email}`}>{open.email}</a> : <span className="text-muted">No email on file</span>}{open.note && <span className="text-muted"> · {open.note}</span>}</p><p className="mt-1 break-all text-sm text-muted">{open.link}</p></div><div className="flex gap-2"><Button variant="secondary" onClick={() => void copy(open.link)}>Copy link</Button><Button variant="secondary" onClick={() => setOpen(null)}>Close</Button></div></div>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6"><Stat label="Signups" value={open.signups} /><Stat label="Videos created" value={open.videos} /><Stat label="Bought credits" value={open.buyers} /><Stat label="Credits purchased" value={num(open.credits_bought)} /><Stat label="Paid (USD)" value={`$${num(open.revenue_usd)}`} /><Stat label="Distribution requests" value={open.distributions} /></div>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-sm font-semibold">Name<input className={field} maxLength={200} value={edit.person_name} onChange={(e) => setEdit({ ...edit, person_name: e.target.value })} /></label>
            <label className="block text-sm font-semibold">Email<input className={field} type="email" maxLength={320} value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></label>
            <label className="block text-sm font-semibold">Note<input className={field} maxLength={2000} value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></label>
          </div>
          <div className="flex flex-wrap gap-3"><Button disabled={busy} onClick={() => void saveEdit()}>Save</Button><Button variant="danger" disabled={busy} onClick={() => void remove(open)}>Delete code</Button></div>
          {open.signups > 0 && <Notice tone="info">A code with signups can’t be deleted. Pause it to stop new signups being credited to it.</Notice>}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-bold">Businesses referred ({open.businesses.length})</h3>{open.businesses.length > 0 && <button type="button" className="text-sm font-bold underline" onClick={() => download(open)}>Download CSV</button>}</div>
            {open.businesses.length ? (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[44rem] text-left text-sm">
                  <thead><tr className="border-b border-line text-xs uppercase tracking-wide text-muted"><th className="py-2 pr-3">Business</th><th className="pr-3">Email</th><th className="pr-3">Signed up</th><th className="pr-3">Videos</th><th className="pr-3">Credits bought</th><th>Distribution</th></tr></thead>
                  <tbody>{open.businesses.map((b, i) => <tr key={i} className="border-b border-line/60"><td className="py-2 pr-3 font-semibold">{b.name}</td><td className="pr-3">{b.email ? <a className="underline" href={`mailto:${b.email}`}>{b.email}</a> : "—"}</td><td className="pr-3 whitespace-nowrap">{new Date(b.signed_up).toLocaleDateString()}</td><td className="pr-3">{b.videos}</td><td className="pr-3">{num(b.credits_bought)}</td><td>{b.distributions}</td></tr>)}</tbody>
                </table>
              </div>
            ) : <p className="mt-2 text-sm text-muted">Nobody has signed up with this code yet.</p>}
          </div>
        </section>
      )}
    </div>
  );
}
