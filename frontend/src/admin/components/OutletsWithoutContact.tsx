import { useQuery } from "@tanstack/react-query";
import { distributionApi } from "../../lib/distribution";
import { Button, Card } from "./ui";
import { getToken } from "../lib/auth";

type Out = { total: number; missing: number; outlets: { id: string; name: string; country: string; topic: string }[] };

export function OutletsWithoutContact() {
  const q = useQuery({ queryKey: ["outlets-without-contact"], queryFn: () => distributionApi<Out>("admin/outreach/outlets-without-contact", getToken()) });
  const download = () => {
    if (!q.data) return;
    const cell = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v); // an outlet name can't turn into a spreadsheet formula
    const rows = [["Outlet", "Country", "Topic"], ...q.data.outlets.map((o) => [o.name, o.country, o.topic])];
    const csv = rows.map((r) => r.map((v) => `"${cell(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "outlets-without-contact.csv"; a.click(); URL.revokeObjectURL(a.href);
  };
  return (
    <Card title="Outlets with no contact email">
      {q.isLoading && <p className="text-sm text-muted">Loading…</p>}
      {q.data && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">{q.data.missing} of {q.data.total} outlets have no contact email yet.</p>
            {q.data.missing > 0 && <Button type="button" variant="secondary" onClick={download}>Download CSV</Button>}
          </div>
          {q.data.missing > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer font-semibold">Show the list</summary>
              <ul className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">{q.data.outlets.map((o) => <li key={o.id}>{o.name}{o.country && <span className="text-muted"> · {o.country}</span>}</li>)}</ul>
            </details>
          )}
        </>
      )}
    </Card>
  );
}
