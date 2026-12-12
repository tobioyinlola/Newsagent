// The articles on /blog. Written by the Cover Founder team and kept in the app, so they load with the page and need no setup.
// "Blog" posts are opinion and how-to; "Knowledge Base" posts explain how the product works. Articles written in the back office are added on top of these.
export type Block = { h: string } | { p: string } | { ul: string[] };
export type Post = { slug: string; title: string; excerpt: string; category: "Blog" | "Knowledge Base"; date: string; mins: number; cover: "green" | "dark" | "white"; body: Block[] };

export const POSTS: Post[] = [
  {
    slug: "how-to-write-a-press-release-journalists-read", category: "Blog", date: "2026-12-10", mins: 4, cover: "green",
    title: "How to write a press release journalists actually read",
    excerpt: "Most releases are ignored in the first line. Here is how to open with the news, back it up and make it easy to cover.",
    body: [
      { p: "A journalist decides in seconds whether a release is worth their time. The ones that survive tell the story straight away, in plain words, with the proof close behind." },
      { h: "Lead with the news, not the company" },
      { p: "Start with what happened and why it matters to the reader. \"Lagos start-up raises $2m to bring cheaper logistics to 40 cities\" beats \"Acme is proud to announce a new chapter\"." },
      { h: "Give the three facts every story needs" },
      { ul: ["The number, the date or the change that makes it news.", "One quote from a named person, saying something a human would say.", "What happens next, so the reader knows what to do or watch for."] },
      { h: "Keep it short and easy to lift" },
      { p: "Aim for 400 to 700 words. Short paragraphs, no jargon and a link to your website. If a journalist can copy a paragraph straight into their piece, you have saved them an hour." },
      { h: "Add a face" },
      { p: "A short video of the founder explaining the news gives editors something to embed and readers something to remember. It is also the fastest way to sound like yourself." },
    ],
  },
  {
    slug: "press-release-vs-news-story", category: "Blog", date: "2026-12-08", mins: 3, cover: "dark",
    title: "Press release or news story: which do you need?",
    excerpt: "They look similar but do different jobs. One is sent to journalists, the other is read by your customers.",
    body: [
      { p: "A press release is a document written for newsrooms. A news story is written for readers. Most announcements are better with both." },
      { h: "A press release" },
      { ul: ["Written in a fixed shape: headline, summary, details, quote, contact.", "Sent to editors and publishers who decide whether to cover you.", "Judged on clarity and how quickly it shows the news."] },
      { h: "A news story" },
      { ul: ["Reads like an article, with your own answers and context.", "Lives on your site and in your social posts.", "Judged on whether people finish it and share it."] },
      { h: "Using them together" },
      { p: "Publish the story where your customers are, and distribute the release to the outlets that reach the audience you want. Cover Founder produces both from one interview, so you are not writing the same thing twice." },
    ],
  },
  {
    slug: "do-press-releases-help-seo", category: "Blog", date: "2026-12-05", mins: 4, cover: "white",
    title: "Do press releases help SEO?",
    excerpt: "Not as a ranking trick. But a well-placed release can bring real readers, brand searches and mentions.",
    body: [
      { p: "Search engines do not give a ranking boost just because a page is a press release. Many distribution sites also mark links as no-follow, which tells search engines not to pass ranking credit." },
      { h: "Where the value actually comes from" },
      { ul: ["Readers who find the story and visit your site.", "People searching for your name after they see it, which is a useful signal in itself.", "Journalists and bloggers who pick the story up and write about you.", "A trusted, indexed page that confirms who you are and what you announced."] },
      { h: "What to do about it" },
      { p: "Write for people first. Use your company name and the real topic in the headline, include one link to the page you want people to land on, and choose outlets your audience actually reads. Publication always depends on each outlet." },
    ],
  },
  {
    slug: "what-to-say-in-your-first-founder-video", category: "Blog", date: "2026-12-02", mins: 3, cover: "green",
    title: "What to say in your first founder video",
    excerpt: "You do not need a script. You need four honest answers, and an interviewer who asks the right questions.",
    body: [
      { p: "Most founders freeze when a camera appears, then talk easily once someone asks them a question. That is why the interview format works." },
      { h: "The four answers that make a good segment" },
      { ul: ["What are you announcing, in one sentence?", "Why now? What changed that made this possible?", "Who is it for, and what does it change for them?", "What happens next, and how can people follow it?"] },
      { h: "Small things that help" },
      { ul: ["Speak to a person, not the lens.", "Use real numbers and names.", "It is fine to pause. Your answers are cut together afterwards."] },
    ],
  },
  {
    slug: "why-distribution-matters", category: "Blog", date: "2026-11-28", mins: 3, cover: "dark",
    title: "A great release nobody sees is still unseen",
    excerpt: "Writing the announcement is half the work. Getting it in front of the right readers is the other half.",
    body: [
      { p: "Many founders put a lot into the announcement and then post it on their own page. The people who see it are the people who already know them." },
      { h: "Distribution puts you where new readers are" },
      { p: "Outlets already have audiences who trust them. When your story appears there, you borrow some of that trust, and you reach people who were not looking for you." },
      { h: "Choose by audience, not by size" },
      { ul: ["Match the topic: finance news for a fintech, tech sites for a product launch.", "Match the place: local outlets for local customers.", "Check what each outlet costs before you submit."] },
    ],
  },
  {
    slug: "how-cover-founder-works", category: "Knowledge Base", date: "2026-11-24", mins: 3, cover: "white",
    title: "How Cover Founder works, step by step",
    excerpt: "From a ten minute interview to a news video, a press release and a path to the media.",
    body: [
      { h: "1. Tell us your news" },
      { p: "Add your company, website and what you are announcing. It takes a couple of minutes." },
      { h: "2. Answer a few questions" },
      { p: "An AI interviewer asks four questions you would expect from a reporter. You answer on camera in your browser. No studio and no equipment are needed." },
      { h: "3. We produce your story" },
      { p: "We write the feature and the social post from what you said, and an AI presenter opens and closes your segment. You check it and can ask for changes." },
      { h: "4. Share it or distribute it" },
      { p: "Publish your story, then choose the outlets and regions you want to reach." },
    ],
  },
  {
    slug: "how-credits-work", category: "Knowledge Base", date: "2026-11-20", mins: 2, cover: "green",
    title: "How credits and outlet prices work",
    excerpt: "Credits pay for the video and for distribution. You see the cost before you confirm anything.",
    body: [
      { p: "Cover Founder uses credits rather than a subscription. You buy credits when you need them and spend them on a video or on distribution." },
      { ul: ["Each outlet shows its price in credits before you choose it.", "Packages bundle a set of outlets for one price, shown in your currency where we have it.", "Nothing is charged until you confirm your request."] },
      { p: "If you are unsure what to pick, start with the region where your customers are and add outlets from there." },
    ],
  },
  {
    slug: "what-happens-after-you-submit", category: "Knowledge Base", date: "2026-11-18", mins: 3, cover: "dark",
    title: "What happens after you submit to outlets",
    excerpt: "How your request is handled, what you can track, and why publication depends on each outlet.",
    body: [
      { p: "After you submit, your video and press release are sent to the outlets you chose. Each outlet is independent and decides whether and when to publish." },
      { h: "What you can follow" },
      { ul: ["The status of every outlet in your request.", "Links to published coverage once they are live.", "Messages from our team if an outlet needs something from you."] },
      { h: "If an outlet does not publish" },
      { p: "Outlets can decline or ask for changes. If we need anything from you we will tell you, and your request page keeps the full history." },
    ],
  },
];

export const postPath = (slug: string) => `/blog/${slug}`;
export const dateText = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Articles written in the back office (Case studies > Blog content), fetched from the API.
export type ApiCard = { slug: string; title: string; excerpt: string; category: Post["category"]; cover: Post["cover"]; published_at: string | null; mins: number };

export function parseBody(text: string): Block[] {
  const out: Block[] = [];
  for (const chunk of text.split(/\n{2,}/)) {
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
    let list: string[] = [];
    const flush = () => { if (list.length) out.push({ ul: list }); list = []; };
    let para: string[] = [];
    const flushP = () => { if (para.length) out.push({ p: para.join(" ") }); para = []; };
    for (const l of lines) {
      if (l.startsWith("## ")) { flush(); flushP(); out.push({ h: l.slice(3).trim() }); }
      else if (/^[-*] /.test(l)) { flushP(); list.push(l.slice(2).trim()); }
      else { flush(); para.push(l); }
    }
    flush(); flushP();
  }
  return out;
}

export const fromApi = (c: ApiCard, body: Block[] = []): Post => ({ slug: c.slug, title: c.title, excerpt: c.excerpt, category: c.category, date: (c.published_at ?? "").slice(0, 10), mins: c.mins, cover: c.cover, body });

export async function fetchJson<T>(path: string): Promise<T> {
  const r = await fetch(`${import.meta.env.VITE_API_URL ?? ""}${path}`);
  if (!r.ok) throw new Error(r.status === 404 ? "not-found" : "failed");
  return r.json() as Promise<T>;
}
