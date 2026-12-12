import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { dateText, fetchJson, fromApi, parseBody, POSTS, postPath, type ApiCard } from "../lib/blogPosts";
import { CoverTile } from "./Blog";
import { SiteShell } from "./Landing";

export function BlogPost() {
  const { slug } = useParams();
  const fixed = POSTS.find((p) => p.slug === slug);
  const remote = useQuery({ queryKey: ["blog-post", slug], queryFn: () => fetchJson<ApiCard & { body: string }>(`/v1/public/blog-posts/${encodeURIComponent(slug ?? "")}`), enabled: !fixed && !!slug, retry: false, staleTime: 300000 });
  const post = fixed ?? (remote.data ? fromApi(remote.data, parseBody(remote.data.body)) : undefined);
  useEffect(() => { if (post) document.title = `${post.title} | Cover Founder`; }, [post]);
  if (!post && remote.isLoading) return <SiteShell><main className="mx-auto max-w-3xl px-4 py-24" aria-busy="true"><div className="h-64 animate-pulse rounded-2xl bg-[#222]/10" /></main></SiteShell>;
  if (!post) return (
    <SiteShell><main className="mx-auto max-w-2xl px-4 py-24 text-center"><h1 className="text-3xl font-extrabold text-white">We could not find that article.</h1><p className="mt-3 text-white/75">It may have moved.</p><Link to="/blog" className="mt-6 inline-flex min-h-12 items-center rounded-full border-2 border-[#222] bg-[#c0fe73] px-6 text-sm font-bold text-[#222]">See all resources</Link></main></SiteShell>
  );
  const more = POSTS.filter((p) => p.slug !== post.slug && p.category === post.category).slice(0, 3);
  return (
    <SiteShell>
      <main className="px-4 pb-24 pt-10 md:px-8 md:pt-14">
        <article className="mx-auto max-w-3xl">
          <nav aria-label="Breadcrumb" className="text-sm text-white/65"><Link to="/" className="hover:underline">Home</Link> <span aria-hidden="true">/</span> <Link to="/blog" className="hover:underline">Resources</Link></nav>
          <p className="mt-6 font-mono text-[11px] font-bold uppercase tracking-[0.18em]"><span className="bg-[#c0fe73] px-1.5 py-0.5 text-[#222]">{post.category}</span></p>
          <h1 className="mt-4 text-4xl font-extrabold leading-[1.08] tracking-tight text-white md:text-6xl">{post.title}</h1>
          <p className="mt-4 text-sm text-white/65">{post.date ? `${dateText(post.date)} · ` : ""}{post.mins} min read · Cover Founder team</p>
          <div className="mt-8 overflow-hidden rounded-2xl border-[1.5px] border-[#222]"><CoverTile label={post.category} title={post.title} cover={post.cover} ratio="aspect-[16/6]" /></div>
          <div className="mt-10 space-y-5 text-lg leading-relaxed text-white/85">
            {post.body.map((b, i) => "h" in b ? <h2 key={i} className="pt-4 text-2xl font-bold tracking-tight text-white md:text-3xl">{b.h}</h2>
              : "p" in b ? <p key={i}>{b.p}</p>
              : <ul key={i} className="list-disc space-y-2 pl-6">{b.ul.map((x) => <li key={x}>{x}</li>)}</ul>)}
          </div>
          <div className="keep-dark mt-14 rounded-3xl bg-[#222] p-8 text-white" style={{ backgroundImage: "radial-gradient(ellipse 50% 140% at 95% 50%, rgba(192,254,115,0.4), transparent 70%)" }}>
            <h2 className="text-2xl font-bold text-white">Ready to go on air?</h2>
            <p className="mt-2 max-w-md text-white/85">Ten minutes with our AI interviewer becomes your news video and press release.</p>
            <Link to="/signup" className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-[#c0fe73] bg-[#c0fe73] px-6 text-sm font-bold text-[#222]">Get started <span aria-hidden="true">→</span></Link>
          </div>
        </article>
        {more.length > 0 && (
          <section className="mx-auto mt-16 max-w-5xl" aria-labelledby="more-h">
            <h2 id="more-h" className="text-2xl font-bold text-white">More to read</h2>
            <ul className="mt-6 grid gap-5 md:grid-cols-3">
              {more.map((p) => (
                <li key={p.slug} className="relative overflow-hidden rounded-2xl border-[1.5px] border-[#222]/20 bg-[#fff] text-[#222] transition hover:border-[#222] hover:shadow-[4px_4px_0_#222]">
                  <CoverTile label={p.category} title={p.title} cover={p.cover} />
                  <p className="p-4 text-sm font-bold"><Link to={postPath(p.slug)} className="after:absolute after:inset-0">{p.title}</Link></p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </SiteShell>
  );
}
