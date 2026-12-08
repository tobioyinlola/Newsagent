import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, NavLink, useParams } from "react-router-dom";
import { api, unwrap } from "../api/client";
import { Button, Card, ErrorBox } from "../components/ui";
import { MARKETING, ToastProvider, useToast } from "../components/marketingUi";
import { num } from "../lib/format";
import { useCan } from "../lib/can";
import { ActivityTab } from "./MarketingActivity";
import { CampaignsTab } from "./MarketingCampaigns";
import { CopiesTab } from "./MarketingCopies";
import { OptoutsTab } from "./MarketingOptouts";
import { OverviewTab } from "./MarketingOverview";
import { SegmentsTab } from "./MarketingSegments";
import { WorkflowsTab } from "./MarketingWorkflows";
import { AnnouncementsTab } from "./MarketingAnnouncements";
import { NewsletterTab } from "./MarketingNewsletter";
import { ProspectsTab } from "./Prospects";
import { OutreachTab, TemplatesTab } from "./ProspectOutreach";

export type Status = { engine: "off" | "on" | "dry_run"; config: { paused: boolean; min_gap_days: number; daily_cap: number; per_minute: number; track: boolean }; sent_today: number; opted_out: number; suppressed: number; bounce_events: boolean };

// The sections, in the order you'd use them: look around, build, send, then check how it went.
const NAV: { group: string | null; items: { to: string; label: string; hint: string }[] }[] = [
  { group: null, items: [{ to: "", label: "Start here", hint: "Where to begin, and what to do next" }] },
  { group: "Build", items: [{ to: "segments", label: "Segments", hint: "Saved groups of people to email" }, { to: "copies", label: "Email copy", hint: "The emails you write" }] },
  { group: "Outreach", items: [{ to: "prospects", label: "Prospects", hint: "Companies and people to reach out to: add them by typing or CSV" }, { to: "outreach-templates", label: "Templates", hint: "The emails sent to prospects, written by you or the agent" }, { to: "outreach", label: "Outreach sends", hint: "Send a template to your contacts from Gmail, a few at a time" }] },
  { group: "Send", items: [{ to: "campaigns", label: "Campaigns", hint: "Send one email to a segment, once" }, { to: "workflows", label: "Workflows", hint: "Emails sent over time, automatically" }, { to: "newsletter", label: "Newsletter", hint: "Your subscriber list and the issues you send" }, { to: "announcements", label: "Announcements", hint: "A pop-up for customers after sign-in, and an email to everyone" }] },
  { group: "Review", items: [{ to: "activity", label: "Activity", hint: "Every email sent or held back, and why" }, { to: "optouts", label: "Unsubscribed", hint: "People and addresses we never email" }] },
];
const TABS = new Set(NAV.flatMap((g) => g.items.map((i) => i.to)));

// Is email going out? Said in plain words. Full on the Start here page; a slim one-line bar everywhere else, so the page itself stays in view.
function StatusBanner({ s, full }: { s: Status; full: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const manage = useCan()("marketing.manage");
  const change = useMutation({
    mutationFn: (c: Partial<Status["config"]>) => unwrap(api.PUT("/v1/admin/marketing/config", { body: { ...s.config, ...c } })),
    onSuccess: async (_r, c) => { await qc.invalidateQueries({ queryKey: ["marketing-status"] }); toast("paused" in c ? (c.paused ? "All marketing email is paused." : "Sending has resumed.") : "Setting saved."); },
  });
  const paused = s.engine !== "off" && s.config.paused;
  const [, title, desc, short] = s.engine === "off" ? ["border-line bg-paper", "Sending is switched off", "You can build segments, emails and drafts, but nothing will be emailed until it’s switched on by whoever manages the server.", "nothing can be sent yet"]
    : paused ? ["border-brand-red bg-red-tint", "All marketing email is paused", "Nothing is going out. Campaigns are waiting and workflows are frozen where they are, until you resume.", "everything is on hold"]
    : s.engine === "dry_run" ? ["border-brand-purple bg-lilac", "Test mode: nothing is really emailed", "Everything works as normal and is recorded in Activity, but no email leaves. Good for trying things out.", "no email leaves"]
    : ["border-ink bg-lime-tint", "Sending is on", `${num(s.sent_today)} of ${num(s.config.daily_cap)} emails sent today.`, `${num(s.sent_today)} of ${num(s.config.daily_cap)} sent today`];
  const needsBounces = s.engine === "on" && !s.bounce_events; // only matters once real email goes out
  const accent = s.engine === "off" ? "border-l-muted" : paused ? "border-l-brand-red" : s.engine === "dry_run" ? "border-l-brand-purple" : "border-l-brand-green";
  const dot = s.engine === "off" ? "bg-muted" : paused ? "bg-brand-red" : s.engine === "dry_run" ? "bg-brand-purple" : "bg-brand-green";
  const pct = Math.min(100, Math.round((s.sent_today / Math.max(1, s.config.daily_cap)) * 100));
  return (
    <section aria-label="Sending status" className={`rounded-xl border border-l-4 border-line bg-white shadow-sm ${accent} ${full ? "p-5" : "px-4 py-2.5"}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden="true" className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${dot}`} />
          <div className="min-w-0">
            <p className="font-bold">{title}{!full && <span className="text-sm font-normal text-muted"> · {short}</span>}</p>
            {full && <p className="mt-0.5 text-sm text-muted">{desc}</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {needsBounces && <Link to={`${MARKETING}#setup-help`} className="rounded-full bg-peach-tint px-3 py-1 text-xs font-bold"><span aria-hidden="true">⚠ </span>Bounces not reported yet</Link>}
          {manage && s.engine !== "off" && <Button variant={paused ? "primary" : "secondary"} className="!px-3 !py-1.5" disabled={change.isPending} onClick={() => change.mutate({ paused: !s.config.paused })} title={paused ? "Start sending again" : "Stops every campaign and workflow within a minute"}>{paused ? "Resume sending" : "Pause all sending"}</Button>}
        </div>
      </div>
      {full && s.engine === "on" && <div className="mt-4"><div className="flex items-center justify-between text-xs text-muted"><span>Today’s sending</span><span>{num(s.sent_today)} of {num(s.config.daily_cap)} · {pct}%</span></div><div className="mt-1.5 h-2 overflow-hidden rounded-full bg-paper"><div className="h-full rounded-full bg-brand-green" style={{ width: `${pct}%` }} /></div></div>}
      <ErrorBox error={change.error} />
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold underline underline-offset-2">{full ? "Sending rules and settings" : "Details and settings"}</summary>
        <div className="mt-2 space-y-3">
          {!full && <p>{desc}</p>}
          <ul className="list-disc space-y-1 pl-5">
            <li>Nobody gets more than one marketing email every <b>{s.config.min_gap_days} days</b>, so people aren’t flooded.</li>
            <li>At most <b>{num(s.config.daily_cap)}</b> emails a day, and about <b>{num(s.config.per_minute)}</b> a minute, so a big send is spread out.</li>
            <li>People who unsubscribed, bounced or marked us as spam ({num(s.opted_out)} unsubscribed, {num(s.suppressed)} blocked) are never emailed.</li>
            <li>Account emails like sign-in codes and receipts are never held back by any of this.</li>
          </ul>
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={s.config.track} disabled={!manage || change.isPending} onChange={(e) => change.mutate({ track: e.target.checked })} /><span><b>Count opens and clicks.</b> Adds a tiny invisible picture to each email and sends the button through our site, so you can see how many people opened and clicked. Opens are approximate; clicks are the number to trust.</span></label>
        </div>
      </details>
    </section>
  );
}

export function MarketingAdmin() {
  const tab = useParams()["*"] ?? "";
  const status = useQuery({ queryKey: ["marketing-status"], queryFn: () => unwrap(api.GET("/v1/admin/marketing/status")) as unknown as Promise<Status> });
  const s = status.data;
  if (!TABS.has(tab)) return <Navigate to={MARKETING} replace />;
  const engine = s?.engine ?? "off";
  return (
    <ToastProvider>
      <div className="space-y-5">
        <div><h1 className="text-2xl font-bold">Marketing</h1><p className="mt-1 text-sm text-muted">Email your customers and tell them what’s new: who to reach, what to say, and when.</p></div>
        <ErrorBox error={status.error} />
        {s ? <StatusBanner s={s} full={tab === ""} /> : !status.error && <Card><p aria-busy="true" className="text-sm text-muted">Loading…</p></Card>}
        <nav aria-label="Marketing sections" className="sticky top-0 z-10 -mx-1 flex gap-x-5 gap-y-2 overflow-x-auto border-b border-line bg-paper/95 px-1 py-2 backdrop-blur [scrollbar-width:thin]">
          {NAV.map((g) => (
            <div key={g.group ?? "start"} className="flex shrink-0 items-center gap-2">
              {g.group && <span className="text-[11px] font-bold uppercase tracking-widest text-muted">{g.group}</span>}
              {g.items.map((i) => (
                <NavLink key={i.to} end to={i.to ? `${MARKETING}/${i.to}` : MARKETING} title={i.hint} className={({ isActive }) => `whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-semibold ${isActive ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-ink"}`}>{i.label}</NavLink>
              ))}
            </div>
          ))}
        </nav>
        <main className="space-y-5" aria-live="polite">
          {tab === "" && <OverviewTab status={s} />}
          {tab === "segments" && <SegmentsTab />}
          {tab === "copies" && <CopiesTab />}
          {tab === "campaigns" && <CampaignsTab engine={engine} />}
          {tab === "workflows" && <WorkflowsTab engine={engine} />}
          {tab === "prospects" && <ProspectsTab />}
          {tab === "outreach-templates" && <TemplatesTab />}
          {tab === "outreach" && <OutreachTab />}
          {tab === "newsletter" && <NewsletterTab />}
          {tab === "announcements" && <AnnouncementsTab engine={engine} />}
          {tab === "activity" && <ActivityTab />}
          {tab === "optouts" && <OptoutsTab />}
        </main>
      </div>
    </ToastProvider>
  );
}
