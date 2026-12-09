import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { exportStatsJson, importStats } from "../stats";
import styles from "./StatsScreen.module.css";

export function BackupPanel({ onChanged }: { onChanged: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<PendingFile | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);

  async function onExport() {
    setBusy(true);
    try {
      const json = await exportStatsJson();
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = exportFileName();
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      queueMicrotask(() => URL.revokeObjectURL(url));
      setStatus({ tone: "good", text: "Backup downloaded." });
    } catch (caught) {
      setStatus({ tone: "bad", text: messageFrom(caught, "Couldn't export the log.") });
    } finally {
      setBusy(false);
    }
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    setConfirmReplace(false);
    if (!file) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text()) as unknown;
    } catch {
      setPending(null);
      setStatus({ tone: "bad", text: "That file isn't JSON." });
      return;
    }
    const preview = previewArchive(parsed);
    if (!preview) {
      setPending(null);
      setStatus({ tone: "bad", text: "That file isn't an Aloft backup." });
      return;
    }
    setPending({ name: file.name, data: parsed, ...preview });
    setStatus(null);
  }

  async function runImport(mode: "merge" | "replace") {
    if (!pending) return;
    setBusy(true);
    try {
      const result = await importStats(pending.data, { mode });
      const text =
        mode === "replace"
          ? `Replaced this device with ${tally(result.sessions, "session")} and ${tally(result.moves, "move")}.`
          : `Merged ${tally(result.sessions, "session")} and ${tally(result.moves, "move")}.`;
      setPending(null);
      setConfirmReplace(false);
      setStatus({ tone: "good", text });
      onChanged();
    } catch (caught) {
      setStatus({ tone: "bad", text: messageFrom(caught, "Couldn't import that file.") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="stats-backup">
      <h2 id="stats-backup">Backup</h2>
      <p className={styles.sectionLead}>
        Download the log, or bring a file back. The format is aloft-stats.
      </p>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={busy} onClick={() => void onExport()}>
          Export backup
        </button>
        <button
          type="button"
          className={styles.quiet}
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          Import backup
        </button>
        <input
          ref={fileRef}
          className={styles.srOnly}
          type="file"
          accept="application/json,.json"
          aria-label="Backup file"
          onChange={(event) => void onFile(event)}
        />
      </div>
      {pending ? (
        <div className={styles.preview}>
          <p>
            {pending.name}: {tally(pending.sessions, "session")}, {tally(pending.moves, "move")}.
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primary}
              disabled={busy}
              onClick={() => void runImport("merge")}
            >
              Merge into this device
            </button>
            {confirmReplace ? (
              <button
                type="button"
                className={styles.danger}
                disabled={busy}
                onClick={() => void runImport("replace")}
              >
                Yes, replace saved games
              </button>
            ) : (
              <button
                type="button"
                className={styles.quiet}
                disabled={busy}
                onClick={() => setConfirmReplace(true)}
              >
                Replace everything on this device
              </button>
            )}
            <button
              type="button"
              className={styles.quiet}
              disabled={busy}
              onClick={() => {
                setPending(null);
                setConfirmReplace(false);
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {status ? (
        <p role="status" className={status.tone === "bad" ? styles.bad : styles.good}>
          {status.text}
        </p>
      ) : null}
    </section>
  );
}

interface PendingFile {
  name: string;
  data: unknown;
  sessions: number;
  moves: number;
}

interface Status {
  tone: "good" | "bad";
  text: string;
}

function previewArchive(data: unknown): { sessions: number; moves: number } | null {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const record = data as Record<string, unknown>;
  if (!Array.isArray(record.sessions) || !Array.isArray(record.moves)) return null;
  return { sessions: record.sessions.length, moves: record.moves.length };
}

function exportFileName(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `aloft-stats-${year}-${month}-${day}.json`;
}

function messageFrom(caught: unknown, fallback: string): string {
  return caught instanceof Error && caught.message ? caught.message : fallback;
}

function tally(count: number, singular: string): string {
  return `${count} ${count === 1 ? singular : `${singular}s`}`;
}
