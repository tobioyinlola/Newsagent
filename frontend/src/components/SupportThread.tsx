import { useEffect, useRef, useState } from "react";
import { Button, ErrorBox } from "./ui";
import { type Msg, when } from "../lib/support";

export function Bubble({ m, mine }: { m: Msg; mine: "customer" | "staff" }) {
  const own = m.kind === mine;
  return (
    <li className={`flex ${own ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm sm:max-w-[75%] ${m.internal ? "border-2 border-dashed border-brand-peach bg-peach-tint" : own ? "bg-brand-green text-ink" : "border border-line bg-white"}`}>
        <p className="mb-1 flex flex-wrap items-center gap-x-2 text-xs font-bold opacity-70">
          <span>{m.internal ? "Internal note" : m.kind === "staff" ? m.name || "Cover Founder support" : m.name || "Customer"}</span>
          <span className="font-normal">{when(m.created_at)}</span>
        </p>
        <p className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>
        {m.attachments.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{m.attachments.map((a) => <a key={a.id} href={a.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${a.filename}`}><img src={a.url} alt={a.filename} className="h-24 w-24 rounded-lg border border-line object-cover" /></a>)}</div>}
      </div>
    </li>
  );
}

// The box a person types their message in, with room for a few screenshots.
export function Composer({ onSend, upload, busy, label = "Send", placeholder = "Write your message…", internalToggle = false, disabledText, prefill }: {
  onSend: (body: string, ids: string[], internal: boolean) => Promise<void>;
  upload?: (file: File) => Promise<string>;
  busy?: boolean; label?: string; placeholder?: string; internalToggle?: boolean; disabledText?: string; prefill?: { text: string; key: number };
}) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<{ id: string; name: string }[]>([]);
  const [note, setNote] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (prefill) setText(prefill.text); }, [prefill?.key]);
  const add = async (list: FileList | null) => {
    if (!list || !upload) return;
    setError(null); setUploading(true);
    try {
      for (const f of Array.from(list).slice(0, 4 - files.length)) {
        const id = await upload(f);
        setFiles((x) => [...x, { id, name: f.name }]);
      }
    } catch (e) { setError(e); } finally { setUploading(false); if (input.current) input.current.value = ""; }
  };
  const send = async () => { setError(null); try { await onSend(text.trim(), files.map((f) => f.id).filter(Boolean), note); setText(""); setFiles([]); setNote(false); } catch (e) { setError(e); } };
  if (disabledText) return <p className="rounded-lg bg-paper p-3 text-sm text-muted">{disabledText}</p>;
  return (
    <div className={`rounded-xl border-2 p-3 ${note ? "border-dashed border-brand-peach bg-peach-tint" : "border-line bg-white"}`}>
      <ErrorBox error={error} />
      <textarea aria-label={placeholder} className="min-h-24 w-full resize-y rounded-lg border border-line bg-white p-3 text-sm focus:border-ink" placeholder={note ? "Write a note for the team. The customer won’t see it." : placeholder} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} />
      {files.length > 0 && <ul className="mt-2 flex flex-wrap gap-2 text-xs">{files.map((f) => <li key={f.id || f.name} className="flex items-center gap-2 rounded-full bg-paper px-3 py-1">{f.name}{f.id && <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((x) => x.filter((y) => y !== f))} className="font-bold">×</button>}</li>)}</ul>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-sm">
          {upload && <><input ref={input} type="file" accept="image/png,image/jpeg" multiple className="sr-only" id="support-file" onChange={(e) => void add(e.target.files)} disabled={files.length >= 4 || uploading} /><label htmlFor="support-file" className={`cursor-pointer font-semibold underline ${files.length >= 4 ? "opacity-40" : ""}`}>{uploading ? "Uploading…" : "Attach a screenshot"}</label></>}
          {internalToggle && <label className="flex items-center gap-2"><input type="checkbox" checked={note} onChange={(e) => setNote(e.target.checked)} /> Internal note</label>}
        </div>
        <Button disabled={busy || uploading || text.trim().length < 1} onClick={() => void send()}>{busy ? "Sending…" : note ? "Add note" : label}</Button>
      </div>
    </div>
  );
}
