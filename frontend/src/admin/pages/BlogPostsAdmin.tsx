import { useEffect, useState } from "react";
import { Pager } from "../../components/Pager";
import { Button, ErrorBox, Notice } from "../components/ui";
import { getToken } from "../lib/auth";

type Post = { id: string; slug: string; status: string; category: "Blog" | "Knowledge Base"; cover: "green" | "dark" | "white"; title: string; excerpt: string; body: string; updated_by: string };
type Row = { id: string; title: string; category: string; status: string; slug: string; updated_by: string };
type Page = { items: Row[]; total: number };

async function call<T>(path = "", method = "GET", data?: unknown): Promise<T> {
  const r = await fetch(`${import.meta.env.VITE_API_URL ?? ""}/v1/admin/blog-posts${path}`, { method, headers: { Authorization: `Bearer ${getToken() ?? ""}`, "Content-Type": "application/json" }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof body.detail === "string" ? body.detail : Array.isArray(body.detail) ? "Check the fields and try again." : "Something went wrong. Please try again.");
  return body as T;
}

const field = "mt-1.5 min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm focus:border-ink";
const pick = (p: Post) => ({ title: p.title, excerpt: p.excerpt, category: p.category, cover: p.cover, body: p.body });
const Badge = ({ status }: { status: string }) => <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${status === "published" ? "bg-brand-green" : "border border-line bg-paper text-muted"}`}>{status}</span>;
const COVERS: { key: Post["cover"]; label: string; cls: string }[] = [{ key: "green", label: "Green", cls: "bg-[#c0fe73]" }, { key: "dark", label: "Dark", cls: "bg-[#222]" }, { key: "white", label: "Light", cls: "bg-[#f3f3ee]" }];

export function BlogPostsAdmin() {
  const [rows, setRows] = useState<Page>({ items: [], total: 0 });
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [cur, setCur] = useState<Post | null>(null);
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
  const set = (patch: Partial<Post>) => { setCur((s) => s && { ...s, ...patch }); setDirty(true); };
  const open = (id: string) => run(async () => { if (dirty && !window.confirm("Discard unsaved changes and open another article?")) return; setCur(await call<Post>(`/${id}`)); setDirty(false); });
  const create = () => run(async () => { if (dirty && !window.confirm("Discard unsaved changes?")) return; setCur(await call<Post>("", "POST")); setDirty(false); await load(0, ""); setPage(0); setSearch(""); });
  const save = async () => { if (!cur) throw new Error("Open an article first"); const saved = await call<Post>(`/${cur.id}`, "PUT", pick(cur)); setCur(saved); setDirty(false); await load(); };
  const remove = () => run(async () => { if (!cur || !window.confirm(`Delete “${cur.title || "this article"}”? This can’t be undone.`)) return; await call(`/${cur.id}`, "DELETE"); setCur(null); setDirty(false); await load(); setMessage("Article deleted."); });
  const need = cur ? [[cur.title, "a title"], [cur.excerpt, "a short summary"], [cur.body.trim(), "the article text"]].filter(([v]) => !v).map(([, l]) => l) : [];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-2xl font-bold">Blog content</h2><p className="mt-2 text-sm text-muted">Write blog posts and knowledge-base articles. Published ones appear on the website at /blog.</p></div><Button disabled={busy} onClick={() => void create()}>New article</Button></div>
      <ErrorBox error={error} />{message && <p role="status" className="rounded-lg bg-lime-tint p-3 text-sm">{message}</p>}
      <div className="grid items-start gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="rounded-xl border border-line bg-white p-4 xl:sticky xl:top-4">
          <h3 className="font-bold">All articles</h3>
          <input aria-label="Search articles" type="search" placeholder="Search…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} className="mt-3 min-h-10 w-full rounded-lg border border-line bg-paper px-3 text-sm" />
          <div className="mt-3 max-h-[32rem] space-y-2 overflow-y-auto pr-1">
            {rows.items.map((r) => <button type="button" key={r.id} disabled={busy} aria-pressed={cur?.id === r.id} onClick={() => void open(r.id)} className={`w-full rounded-lg border p-3 text-left ${cur?.id === r.id ? "border-brand-purple bg-lilac" : "border-line hover:border-ink"}`}><span className="line-clamp-2 block text-sm font-semibold">{r.title || "Untitled article"}</span><span className="mt-1 block truncate text-xs text-muted">{r.category}</span><span className="mt-2 flex items-center gap-2"><Badge status={r.status} /></span></button>)}
            {!rows.items.length && <p className="rounded-lg bg-paper p-3 text-sm text-muted">{search ? "No articles match." : "No articles yet. Write the first one."}</p>}
          </div>
          <Pager total={rows.total} page={page} size={SIZE} onPage={setPage} noun="articles" />
        </aside>
        {!cur ? <section className="rounded-xl border border-dashed border-line bg-white p-10 text-center"><h3 className="text-xl font-bold">Write something useful.</h3><p className="mx-auto mt-3 max-w-md text-sm text-muted">Create an article or open one from the list.</p><Button className="mt-6" disabled={busy} onClick={() => void create()}>New article</Button></section> : (
          <div className="min-w-0 space-y-5">
            <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white/95 p-3 shadow-sm backdrop-blur sm:p-4">
              <div className="min-w-0"><h3 className="truncate font-bold">{cur.title || "Untitled article"}</h3><p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted"><Badge status={cur.status} /><span className={dirty ? "font-bold text-brand-red" : ""}>{dirty ? "● Unsaved changes" : "✓ Saved"}</span><span>Last edited by {cur.updated_by}</span>{cur.status === "published" && <a className="underline" href={`/blog/${cur.slug}`} target="_blank" rel="noopener noreferrer">View on the site</a>}</p></div>
              <div className="flex flex-wrap items-center gap-2"><Button disabled={busy} onClick={() => void run(async () => { await save(); setMessage("Saved."); })}>Save</Button>
                <details className="relative"><summary className="flex min-h-11 cursor-pointer list-none items-center rounded-lg border border-line px-3 text-sm font-bold hover:border-ink">More ⋯</summary><div className="absolute right-0 z-30 mt-2 w-48 rounded-lg border border-line bg-white p-2 shadow-lg"><Button className="w-full" variant="danger" disabled={busy} onClick={() => void remove()}>Delete</Button></div></details></div>
            </div>
            <fieldset disabled={busy} className="min-w-0 space-y-5 disabled:opacity-70">
              <section className="space-y-4 rounded-xl border border-line bg-white p-5 sm:p-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-semibold">Type<select className={field} value={cur.category} onChange={(e) => set({ category: e.target.value as Post["category"] })}><option>Blog</option><option>Knowledge Base</option></select></label>
                  <fieldset><legend className="text-sm font-semibold">Card colour</legend><div className="mt-2 flex gap-2">{COVERS.map((c) => <label key={c.key} className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm ${cur.cover === c.key ? "border-ink font-bold" : "border-line"}`}><input type="radio" name="cover" className="sr-only" checked={cur.cover === c.key} onChange={() => set({ cover: c.key })} /><span aria-hidden="true" className={`h-4 w-4 rounded-full border border-ink ${c.cls}`} />{c.label}</label>)}</div></fieldset>
                </div>
                <label className="block text-sm font-semibold">Title<input className={field} maxLength={200} value={cur.title} onChange={(e) => set({ title: e.target.value })} /></label>
                <label className="block text-sm font-semibold">Short summary <span className="font-normal text-muted">(shown on cards and in search)</span><textarea className={field} rows={2} maxLength={400} value={cur.excerpt} onChange={(e) => set({ excerpt: e.target.value })} /><span className="mt-1 block text-xs text-muted">{cur.excerpt.length}/400</span></label>
                <label className="block text-sm font-semibold">Article text<textarea className={`${field} font-mono`} rows={16} maxLength={30000} value={cur.body} onChange={(e) => set({ body: e.target.value })} /><span className="mt-1 block text-xs font-normal text-muted">Leave a blank line between paragraphs. Start a line with “## ” for a heading and “- ” for a bullet.</span></label>
              </section>
              <section className="space-y-4 rounded-xl border border-line bg-white p-5 sm:p-6">
                <h3 className="text-lg font-bold">Publish</h3>
                {need.length > 0 && cur.status !== "published" && <Notice tone="warn">Still needed to publish: {need.join(", ")}.</Notice>}
                <div className="flex flex-wrap items-center gap-3">
                  <Button disabled={busy || (need.length > 0 && cur.status !== "published")} onClick={() => void run(async () => { await save(); setCur(await call<Post>(`/${cur.id}/publish`, "POST")); await load(); setMessage("Published. It’s live on the website."); })}>{cur.status === "published" ? "Save and update the live page" : "Publish"}</Button>
                  {cur.status === "published" && <Button variant="secondary" disabled={busy} onClick={() => void run(async () => { setCur(await call<Post>(`/${cur.id}/unpublish`, "POST")); await load(); setMessage("Taken down. It’s no longer on the website."); })}>Take down</Button>}
                </div>
              </section>
            </fieldset>
          </div>
        )}
      </div>
    </div>
  );
}
