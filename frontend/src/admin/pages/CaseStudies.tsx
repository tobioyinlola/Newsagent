import { useEffect, useState } from "react";
import { Pager } from "../../components/Pager";
import { Button, ErrorBox, Notice } from "../components/ui";
import { getToken } from "../lib/auth";
import { BlogPostsAdmin } from "./BlogPostsAdmin";

type Result = { value: string; label: string };
type Img = { id: string; url: string; filename: string };
type Study = {
  id: string; slug: string; status: string; featured: boolean; org_name: string; org_website: string; industry: string; country: string; title: string; summary: string;
  challenge: string; solution: string; outcome: string; results: Result[]; quote_text: string; quote_name: string; quote_role: string; services: string[]; video_url: string;
  cover_image_id: string | null; logo_image_id: string | null; gallery: { id: string; caption: string }[]; updated_by: string; images: Img[];
};
type Row = { id: string; title: string; org_name: string; status: string; featured: boolean; slug: string; updated_by: string };
type Page = { items: Row[]; total: number };

async function call<T>(path = "", method = "GET", data?: unknown): Promise<T> {
  const r = await fetch(`${import.meta.env.VITE_API_URL ?? ""}/v1/admin/case-studies${path}`, { method, headers: { Authorization: `Bearer ${getToken() ?? ""}`, "Content-Type": "application/json" }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof body.detail === "string" ? body.detail : Array.isArray(body.detail) ? "Check the fields and try again." : "Something went wrong. Please try again.");
  return body as T;
}

const field = "mt-1.5 min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm focus:border-ink";
const SERVICES = ["AI interview", "News video", "Press release", "Press distribution", "Social post", "Latest Stories"];
const pick = (s: Study) => ({ org_name: s.org_name, org_website: s.org_website, industry: s.industry, country: s.country, title: s.title, summary: s.summary, challenge: s.challenge, solution: s.solution, outcome: s.outcome, results: s.results, quote_text: s.quote_text, quote_name: s.quote_name, quote_role: s.quote_role, services: s.services, video_url: s.video_url, featured: s.featured, cover_image_id: s.cover_image_id, logo_image_id: s.logo_image_id, gallery: s.gallery });
const Badge = ({ status }: { status: string }) => <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${status === "published" ? "bg-brand-green" : "border border-line bg-paper text-muted"}`}>{status}</span>;

function Block({ n, title, hint, children }: { n: number; title: string; hint: string; children: React.ReactNode }) {
  return <section className="rounded-xl border border-line bg-white p-5 sm:p-6"><h2 className="text-lg font-bold">{n}. {title}</h2><p className="mt-0.5 text-sm text-muted">{hint}</p><div className="mt-4 space-y-4">{children}</div></section>;
}

function CaseStudiesList() {
  const [rows, setRows] = useState<Page>({ items: [], total: 0 });
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [cur, setCur] = useState<Study | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState("");
  const SIZE = 10;
  const load = async (p = page, q = search) => setRows(await call<Page>(`?limit=${SIZE}&offset=${p * SIZE}&q=${encodeURIComponent(q)}`));
  useEffect(() => { void load().catch(setError); }, [page, search]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const run = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); setError(null); setMessage(""); try { await fn(); } catch (e) { setError(e); } finally { setBusy(false); } };
  const set = (patch: Partial<Study>) => { setCur((s) => s && { ...s, ...patch }); setDirty(true); };
  const open = (id: string) => run(async () => { if (dirty && !window.confirm("Discard unsaved changes and open another case study?")) return; setCur(await call<Study>(`/${id}`)); setDirty(false); });
  const create = () => run(async () => { if (dirty && !window.confirm("Discard unsaved changes?")) return; setCur(await call<Study>("", "POST")); setDirty(false); await load(0, ""); setPage(0); setSearch(""); });
  const save = async (): Promise<Study> => { if (!cur) throw new Error("Open a case study first"); const saved = await call<Study>(`/${cur.id}`, "PUT", pick(cur)); setCur(saved); setDirty(false); await load(); return saved; };
  const upload = async (file: File, as: "cover" | "logo" | "gallery") => {
    if (!cur) return;
    if (!["image/png", "image/jpeg"].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) throw new Error("Choose a PNG or JPEG up to 5 MB.");
    const signed = await call<{ image_id: string; upload_url: string }>(`/${cur.id}/images`, "POST", { filename: file.name, content_type: file.type, size_bytes: file.size });
    if (!(await fetch(signed.upload_url, { method: "PUT", body: file, headers: { "Content-Type": file.type } })).ok) throw new Error("The picture upload failed. Please try again.");
    await call(`/${cur.id}/images/confirm`, "POST", { image_id: signed.image_id });
    const fresh = await call<Study>(`/${cur.id}`);
    const patch: Partial<Study> = as === "cover" ? { cover_image_id: signed.image_id } : as === "logo" ? { logo_image_id: signed.image_id } : { gallery: [...cur.gallery, { id: signed.image_id, caption: "" }] };
    setCur({ ...cur, ...patch, images: fresh.images }); setDirty(true);
    setMessage("Picture added. Save to keep it.");
  };
  const url = (id: string | null) => cur?.images.find((i) => i.id === id)?.url;
  const remove = () => run(async () => { if (!cur || !window.confirm(`Delete “${cur.title || "this case study"}”? This also removes its pictures and can’t be undone.`)) return; await call(`/${cur.id}`, "DELETE"); setCur(null); setDirty(false); await load(); setMessage("Case study deleted."); });
  const need = cur ? [[cur.org_name, "organisation name"], [cur.title, "title"], [cur.summary, "summary"], [cur.challenge, "the challenge"], [cur.solution, "the solution"], [cur.results.length, "a result"], [cur.cover_image_id, "a cover picture"]].filter(([v]) => !v).map(([, l]) => l as string) : [];
  const fileInput = (label: string, as: "cover" | "logo" | "gallery", disabled = false) => <label className="block text-sm font-semibold">{label}<input className={`${field} border-dashed`} type="file" accept="image/png,image/jpeg" disabled={busy || disabled} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void run(() => upload(f, as)); }} /></label>;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-bold">Case studies</h1><p className="mt-2 text-sm text-muted">Show how organisations use Cover Founder and what they got. Published case studies appear on the website at /case-studies and in the footer.</p></div><Button disabled={busy} onClick={() => void create()}>New case study</Button></div>
      <ErrorBox error={error} />{message && <p role="status" className="rounded-lg bg-lime-tint p-3 text-sm">{message}</p>}
      <div className="grid items-start gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="rounded-xl border border-line bg-white p-4 xl:sticky xl:top-4">
          <h2 className="font-bold">All case studies</h2>
          <input aria-label="Search case studies" type="search" placeholder="Search…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} className="mt-3 min-h-10 w-full rounded-lg border border-line bg-paper px-3 text-sm" />
          <div className="mt-3 max-h-[32rem] space-y-2 overflow-y-auto pr-1">
            {rows.items.map((r) => <button type="button" key={r.id} disabled={busy} aria-pressed={cur?.id === r.id} onClick={() => void open(r.id)} className={`w-full rounded-lg border p-3 text-left ${cur?.id === r.id ? "border-brand-purple bg-lilac" : "border-line hover:border-ink"}`}><span className="line-clamp-2 block text-sm font-semibold">{r.title || "Untitled case study"}</span><span className="mt-1 block truncate text-xs text-muted">{r.org_name || "No organisation yet"}</span><span className="mt-2 flex items-center gap-2"><Badge status={r.status} />{r.featured && <span className="text-[11px] font-bold text-muted">★ Featured</span>}</span></button>)}
            {!rows.items.length && <p className="rounded-lg bg-paper p-3 text-sm text-muted">{search ? "No case studies match." : "No case studies yet. Create the first one."}</p>}
          </div>
          <Pager total={rows.total} page={page} size={SIZE} onPage={setPage} noun="case studies" />
        </aside>
        {!cur ? <section className="rounded-xl border border-dashed border-line bg-white p-10 text-center"><h2 className="text-xl font-bold">Tell a customer’s story.</h2><p className="mx-auto mt-3 max-w-md text-sm text-muted">Create a case study or open one from the list. You’ll add the organisation, the challenge, the solution, the results, a quote and pictures.</p><Button className="mt-6" disabled={busy} onClick={() => void create()}>New case study</Button></section> : (
          <div className="min-w-0 space-y-5">
            <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white/95 p-3 shadow-sm backdrop-blur sm:p-4">
              <div className="min-w-0"><h2 className="truncate font-bold">{cur.title || "Untitled case study"}</h2><p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted"><Badge status={cur.status} /><span className={dirty ? "font-bold text-brand-red" : ""}>{dirty ? "● Unsaved changes" : "✓ Saved"}</span><span>Last edited by {cur.updated_by}</span>{cur.status === "published" && <a className="underline" href={`/case-studies/${cur.slug}`} target="_blank" rel="noopener noreferrer">View on the site</a>}</p></div>
              <div className="flex flex-wrap items-center gap-2"><Button disabled={busy} onClick={() => void run(async () => { await save(); setMessage("Saved."); })}>Save</Button>
                <details className="relative"><summary className="flex min-h-11 cursor-pointer list-none items-center rounded-lg border border-line px-3 text-sm font-bold hover:border-ink">More ⋯</summary><div className="absolute right-0 z-30 mt-2 w-48 rounded-lg border border-line bg-white p-2 shadow-lg"><Button className="w-full" variant="danger" disabled={busy} onClick={() => void remove()}>Delete</Button></div></details></div>
            </div>
            <fieldset disabled={busy} className="min-w-0 space-y-5 disabled:opacity-70">
              <Block n={1} title="The organisation" hint="Who the case study is about.">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-semibold">Organisation name<input className={field} maxLength={200} value={cur.org_name} onChange={(e) => set({ org_name: e.target.value })} /></label>
                  <label className="block text-sm font-semibold">Website <span className="font-normal text-muted">(https://…)</span><input className={field} maxLength={300} value={cur.org_website} onChange={(e) => set({ org_website: e.target.value })} /></label>
                  <label className="block text-sm font-semibold">Industry<input className={field} maxLength={80} placeholder="Agritech" value={cur.industry} onChange={(e) => set({ industry: e.target.value })} /></label>
                  <label className="block text-sm font-semibold">Country<input className={field} maxLength={80} placeholder="Nigeria" value={cur.country} onChange={(e) => set({ country: e.target.value })} /></label>
                </div>
                <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">{fileInput("Organisation logo (PNG or JPEG, up to 5 MB)", "logo")}{url(cur.logo_image_id) && <img src={url(cur.logo_image_id)} alt="Logo" className="h-12 w-12 rounded border border-line bg-white object-contain p-1" />}</div>
              </Block>
              <Block n={2} title="The story" hint="Plain paragraphs. Leave a blank line between paragraphs.">
                <label className="block text-sm font-semibold">Title <span className="font-normal text-muted">(the headline readers see)</span><input className={field} maxLength={200} placeholder="Acme Farms raised its seed round in the news" value={cur.title} onChange={(e) => set({ title: e.target.value })} /></label>
                <label className="block text-sm font-semibold">Summary <span className="font-normal text-muted">(one or two sentences, shown on cards and in search)</span><textarea className={field} rows={2} maxLength={400} value={cur.summary} onChange={(e) => set({ summary: e.target.value })} /><span className="mt-1 block text-xs text-muted">{cur.summary.length}/400</span></label>
                <label className="block text-sm font-semibold">The challenge<textarea className={field} rows={5} maxLength={6000} value={cur.challenge} onChange={(e) => set({ challenge: e.target.value })} /></label>
                <label className="block text-sm font-semibold">The solution <span className="font-normal text-muted">(how they used Cover Founder)</span><textarea className={field} rows={5} maxLength={6000} value={cur.solution} onChange={(e) => set({ solution: e.target.value })} /></label>
                <label className="block text-sm font-semibold">The results <span className="font-normal text-muted">(what happened next)</span><textarea className={field} rows={5} maxLength={6000} value={cur.outcome} onChange={(e) => set({ outcome: e.target.value })} /></label>
                <fieldset><legend className="text-sm font-semibold">What they used</legend><div className="mt-2 flex flex-wrap gap-2">{SERVICES.map((s) => <label key={s} className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm ${cur.services.includes(s) ? "border-ink bg-brand-green" : "border-line"}`}><input type="checkbox" className="sr-only" checked={cur.services.includes(s)} onChange={(e) => set({ services: e.target.checked ? [...cur.services, s] : cur.services.filter((x) => x !== s) })} />{s}</label>)}</div></fieldset>
              </Block>
              <Block n={3} title="The numbers" hint="Up to four headline results. Short and strong: “12” and “outlets published the story”.">
                {cur.results.map((r, i) => <div key={i} className="grid gap-3 sm:grid-cols-[8rem_1fr_auto] sm:items-end"><label className="block text-sm font-semibold">Number<input aria-label={`Result ${i + 1} number`} className={field} maxLength={20} placeholder="3x" value={r.value} onChange={(e) => set({ results: cur.results.map((x, j) => j === i ? { ...x, value: e.target.value } : x) })} /></label><label className="block text-sm font-semibold">What it means<input aria-label={`Result ${i + 1} label`} className={field} maxLength={90} placeholder="more press coverage" value={r.label} onChange={(e) => set({ results: cur.results.map((x, j) => j === i ? { ...x, label: e.target.value } : x) })} /></label><button type="button" className="min-h-11 text-sm text-brand-red underline" onClick={() => set({ results: cur.results.filter((_, j) => j !== i) })}>Remove</button></div>)}
                <Button variant="secondary" disabled={cur.results.length >= 4} onClick={() => set({ results: [...cur.results, { value: "", label: "" }] })}>Add a result</Button>
              </Block>
              <Block n={4} title="A quote" hint="Optional, but the best case studies have one.">
                <label className="block text-sm font-semibold">Quote<textarea className={field} rows={3} maxLength={1200} value={cur.quote_text} onChange={(e) => set({ quote_text: e.target.value })} /></label>
                <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-semibold">Name<input className={field} maxLength={120} value={cur.quote_name} onChange={(e) => set({ quote_name: e.target.value })} /></label><label className="block text-sm font-semibold">Role<input className={field} maxLength={160} placeholder="CEO" value={cur.quote_role} onChange={(e) => set({ quote_role: e.target.value })} /></label></div>
              </Block>
              <Block n={5} title="Pictures and video" hint="A cover picture is required. Add up to 8 more for the gallery.">
                <div className="grid gap-4 lg:grid-cols-2"><div>{fileInput("Cover picture (PNG or JPEG, up to 5 MB)", "cover")}{url(cur.cover_image_id) ? <img src={url(cur.cover_image_id)} alt="Cover" className="mt-3 aspect-video w-full rounded-lg object-cover" /> : <div className="mt-3 flex aspect-video items-center justify-center rounded-lg border-2 border-dashed border-line text-sm text-muted">No cover picture yet</div>}</div>
                  <div>{fileInput("Gallery picture", "gallery", cur.gallery.length >= 8)}<p className="mt-2 text-xs text-muted">{cur.gallery.length} of 8 added</p></div></div>
                {cur.gallery.length > 0 && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{cur.gallery.map((g, i) => <div key={g.id} className="rounded-lg border border-line p-3"><img src={url(g.id)} alt={g.caption || `Gallery picture ${i + 1}`} className="aspect-video w-full rounded object-cover" /><label className="mt-2 block text-xs">Caption<input className={field} maxLength={200} value={g.caption} onChange={(e) => set({ gallery: cur.gallery.map((x) => x.id === g.id ? { ...x, caption: e.target.value } : x) })} /></label><div className="mt-2 flex gap-4 text-xs"><button type="button" className="underline" onClick={() => set({ cover_image_id: g.id })}>Use as cover</button><button type="button" className="text-brand-red underline" onClick={() => set({ gallery: cur.gallery.filter((x) => x.id !== g.id) })}>Remove</button></div></div>)}</div>}
                <label className="block text-sm font-semibold">Video link <span className="font-normal text-muted">(optional, https://… opens in a new tab)</span><input className={field} maxLength={500} value={cur.video_url} onChange={(e) => set({ video_url: e.target.value })} /></label>
              </Block>
              <Block n={6} title="Publish" hint="Publishing puts it on the website straight away. You can take it down at any time.">
                <label className="flex items-start gap-3 rounded-lg bg-paper p-4 text-sm"><input className="mt-1" type="checkbox" checked={cur.featured} onChange={(e) => set({ featured: e.target.checked })} /><span><b>Feature this case study.</b> Featured case studies appear first, in the large banner at the top of the page.</span></label>
                {need.length > 0 && cur.status !== "published" && <Notice tone="warn">Still needed to publish: {need.join(", ")}.</Notice>}
                <div className="flex flex-wrap items-center gap-3">
                  <Button disabled={busy || (need.length > 0 && cur.status !== "published")} onClick={() => void run(async () => { await save(); setCur(await call<Study>(`/${cur.id}/publish`, "POST")); await load(); setMessage("Published. It’s live on the website."); })}>{cur.status === "published" ? "Save and update the live page" : "Publish"}</Button>
                  {cur.status === "published" && <Button variant="secondary" disabled={busy} onClick={() => void run(async () => { setCur(await call<Study>(`/${cur.id}/unpublish`, "POST")); await load(); setMessage("Taken down. It’s no longer on the website."); })}>Take down</Button>}
                </div>
              </Block>
            </fieldset>
          </div>
        )}
      </div>
    </div>
  );
}

export function CaseStudiesAdmin() {
  const [tab, setTab] = useState<"cases" | "blog">("cases");
  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="Content" className="flex gap-2">
        {([["cases", "Case studies"], ["blog", "Blog content"]] as const).map(([k, l]) => <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-11 rounded-full border px-5 text-sm font-bold ${tab === k ? "border-ink bg-brand-green" : "border-line bg-white hover:border-ink"}`}>{l}</button>)}
      </div>
      {tab === "cases" ? <CaseStudiesList /> : <BlogPostsAdmin />}
    </div>
  );
}
