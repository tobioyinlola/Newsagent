import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api, unwrap } from "../api/client";
import { StoryTile, type StoryCard } from "../components/StoryCards";
import { Reveal } from "../components/Motion";
import { Cta, SiteShell } from "./Landing";

// Stories shown at first and added by each "See more". One extra is asked for, only to know whether older stories remain.
export const CF_NEWS_PAGE = 20;

export function CFNews() {
  const q = useInfiniteQuery({
    queryKey: ["cf-news-page"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      unwrap(api.GET("/v1/public/cf-news", { params: { query: { limit: CF_NEWS_PAGE + 1, offset: pageParam } } })) as Promise<StoryCard[]>,
    getNextPageParam: (last, all) => (last.length > CF_NEWS_PAGE ? all.length * CF_NEWS_PAGE : undefined),
    staleTime: 60_000,
  });
  // a story published while someone is reading shifts the pages by one: never show the same story twice
  const seen = new Set<string>();
  const cards = (q.data?.pages ?? []).flatMap((p) => p.slice(0, CF_NEWS_PAGE)).filter((c) => !seen.has(c.slug) && seen.add(c.slug));
  return (
    <SiteShell>
      <main className="px-4 py-10 md:px-8">
        <div className="mx-auto max-w-6xl">
          <Reveal y={20}>
            <div className="flex flex-wrap items-end justify-between gap-5">
              <div className="max-w-2xl">
                <h1 className="text-3xl tracking-tight text-white md:text-5xl">CF News</h1>
                <p className="mt-3 text-white/70">Breaking news produced by the Cover Founder News Desk.</p>
              </div>
              <nav aria-label="Story sections" className="flex gap-2">
                <Link to="/latest-stories" className="rounded-full border-[1.5px] border-[#222] bg-[#fff] px-4 py-2 text-sm font-bold text-[#222] transition hover:bg-[#c0fe73]">Featured Stories</Link>
                <span aria-current="page" className="rounded-full border-[1.5px] border-[#222] bg-[#c0fe73] px-4 py-2 text-sm font-bold text-[#222]">News</span>
              </nav>
            </div>
          </Reveal>
          {q.isLoading ? (
            <p className="mt-8 text-white/70" aria-busy="true">Loading CF News…</p>
          ) : q.isError && !cards.length ? (
            <p className="mt-8 text-white/70" role="alert">We couldn't load CF News just now. Please refresh the page.</p>
          ) : cards.length ? (
            <section aria-label="CF News stories" className="mt-10">
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {cards.map((c) => <li key={c.slug}><StoryTile card={c} fluid /></li>)}
              </ul>
              {q.hasNextPage && (
                <div className="mt-8 flex justify-center">
                  <button type="button" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage} className="rounded-full border-[1.5px] border-[#222] bg-[#fff] px-6 py-2.5 text-sm font-bold text-[#222] transition hover:bg-[#c0fe73] disabled:opacity-60">
                    {q.isFetchingNextPage ? "Loading…" : "See more"}
                  </button>
                </div>
              )}
              {q.isFetchNextPageError && <p className="mt-3 text-center text-sm text-white/70" role="alert">Couldn't load more stories. Please try again.</p>}
            </section>
          ) : (
            <div className="mt-8 rounded-3xl border-[1.5px] border-[#222] p-10 text-center">
              <h2 className="text-2xl font-bold text-white">CF News is coming soon.</h2>
              <p className="mx-auto mt-2 max-w-md text-white/70">Breaking news from the Cover Founder News Desk will appear here.</p>
              <div className="mt-6 flex justify-center"><Cta to="/signup" primary>Sign up here</Cta></div>
            </div>
          )}
          <Link to="/latest-stories" className="mt-10 inline-flex text-sm font-bold text-[#222] underline underline-offset-4 hover:bg-[#c0fe73]">Browse CF Featured Stories →</Link>
        </div>
      </main>
    </SiteShell>
  );
}
