import { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Clock,
  Copy,
  Download,
  Edit3,
  FileJson,
  Pin,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { getLanguageByCode, isRtlLanguage } from '../data/languages';
import type { TranslationSession } from '../types';

interface HistoryViewProps {
  sessions: TranslationSession[];
  onDeleteSession: (id: string) => void;
  onUpdateSession: (id: string, patch: Partial<TranslationSession>) => void;
  onSaveToPhrasebook: (sourceText: string, translatedText: string, targetLanguageCode: string) => void;
  onStartTranslate: () => void;
  onNotify: (msg: string) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function HistoryView({
  sessions,
  onDeleteSession,
  onUpdateSession,
  onSaveToPhrasebook,
  onStartTranslate,
  onNotify,
}: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'calls' | 'solo'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(sessions[0]?.id ?? null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...sessions]
      .filter((s) => {
        if (kindFilter === 'calls' && s.kind !== 'audio-call' && s.kind !== 'video-call') {
          return false;
        }
        if (kindFilter === 'solo' && (s.kind === 'audio-call' || s.kind === 'video-call')) {
          return false;
        }
        if (!q) return true;
        const lang = getLanguageByCode(s.targetLanguageCode).name;
        const body = s.entries.map((e) => `${e.sourceText} ${e.translatedText}`).join(' ');
        const participants = (s.participants ?? []).join(' ');
        return `${s.title} ${lang} ${participants} ${body}`.toLowerCase().includes(q);
      })
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.createdAt - a.createdAt);
  }, [sessions, search, kindFilter]);

  const activeSession = filtered.find((s) => s.id === selectedId) ?? filtered[0] ?? null;

  const handleExportTxt = (session: TranslationSession) => {
    const lang = getLanguageByCode(session.targetLanguageCode);
    const lines = [
      `# ${session.title}`,
      `Type: ${session.kind || 'solo'}`,
      `Date: ${new Date(session.createdAt).toLocaleString()}`,
      session.participants?.length ? `Participants: ${session.participants.join(', ')}` : '',
      `Target Language: ${lang.name}`,
      `Duration: ${formatDuration(session.durationSec)}`,
      '',
      ...session.entries.flatMap((entry) => [
        entry.speakerName ? `[${entry.speakerName}]` : '',
        entry.sourceText ? `Original: ${entry.sourceText}` : '',
        entry.translatedText ? `Translated: ${entry.translatedText}` : '',
        '',
      ]),
    ].filter((line, i, arr) => !(line === '' && arr[i - 1] === ''));

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${session.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'session'}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Session exported as TXT.');
  };

  const handleExportJson = (session: TranslationSession) => {
    const blob = new Blob([JSON.stringify(session, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${session.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'session'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Session exported as JSON.');
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      onNotify('Unable to copy text.');
    }
  };

  const commitRename = (id: string) => {
    if (titleDraft.trim()) {
      onUpdateSession(id, { title: titleDraft.trim() });
      onNotify('Session renamed.');
    }
    setRenamingId(null);
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6 md:pb-12 md:pt-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Call & Translation History
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Stored in IndexedDB on this device ·{' '}
            <span className="font-mono-tabular">{sessions.length}</span> sessions
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1 self-start sm:self-auto">
          {([
            ['all', 'All'],
            ['calls', 'Calls'],
            ['solo', 'Solo'],
          ] as const).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setKindFilter(val)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer min-h-[34px] ${
                kindFilter === val
                  ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {sessions.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-16 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-elevated)] text-[var(--text-muted)]">
            <Clock className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="mt-4 text-sm font-medium text-[var(--text-primary)]">
            No saved sessions yet
          </p>
          <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-[var(--text-secondary)]">
            Completed audio calls, video calls, and live translation sessions are stored locally in
            IndexedDB for offline review.
          </p>
          <button
            type="button"
            onClick={onStartTranslate}
            className="mt-6 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] cursor-pointer min-h-[44px]"
          >
            Go to Live Translator
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <div className="space-y-3 lg:col-span-5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search call and translation history"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search titles, participants, or text..."
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-2.5 pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)] min-h-[44px]"
              />
            </div>

            <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
              {filtered.length === 0 ? (
                <p className="p-6 text-center text-xs text-[var(--text-muted)]">
                  No sessions match your filter.
                </p>
              ) : (
                filtered.map((session) => {
                  const lang = getLanguageByCode(session.targetLanguageCode);
                  const isActive = activeSession?.id === session.id;
                  const kindLabel =
                    session.kind === 'video-call'
                      ? 'Video'
                      : session.kind === 'audio-call'
                      ? 'Audio'
                      : 'Solo';
                  return (
                    <button
                      key={session.id}
                      type="button"
                      onClick={() => setSelectedId(session.id)}
                      className={`block w-full border-b border-[var(--border-hairline)] px-4 py-4 text-left transition-colors last:border-b-0 cursor-pointer ${
                        isActive ? 'bg-[var(--bg-elevated)]' : 'hover:bg-[var(--bg-elevated)]/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {session.title}
                        </p>
                        {session.pinned && (
                          <Pin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-label="Pinned" />
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[var(--text-muted)] font-mono-tabular">
                        {kindLabel} · {lang.name} · {formatDate(session.createdAt)} ·{' '}
                        {formatDuration(session.durationSec)}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:col-span-7">
            {activeSession ? (
              <>
                <div className="flex flex-col gap-3 border-b border-[var(--border-hairline)] p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    {renamingId === activeSession.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          commitRename(activeSession.id);
                        }}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <input
                          type="text"
                          autoFocus
                          aria-label="Session title"
                          value={titleDraft}
                          onChange={(e) => setTitleDraft(e.target.value)}
                          className="min-w-[160px] flex-1 rounded-lg border border-[var(--accent)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-sm font-semibold text-[var(--text-primary)] outline-none min-h-[36px]"
                        />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] cursor-pointer min-h-[36px]"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingId(null)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-strong)] text-[var(--text-secondary)] cursor-pointer"
                          aria-label="Cancel rename"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-2">
                        <h2 className="truncate text-base font-semibold text-[var(--text-primary)]">
                          {activeSession.title}
                        </h2>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(activeSession.id);
                            setTitleDraft(activeSession.title);
                          }}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--accent)] cursor-pointer"
                          aria-label="Rename session"
                          title="Rename session"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                    <p className="mt-1 text-xs text-[var(--text-muted)] font-mono-tabular">
                      {getLanguageByCode(activeSession.targetLanguageCode).name} ·{' '}
                      {activeSession.entries.length}{' '}
                      {activeSession.entries.length === 1 ? 'utterance' : 'utterances'} ·{' '}
                      {formatDuration(activeSession.durationSec)}
                      {activeSession.status ? ` · ${activeSession.status}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSession(activeSession.id, { pinned: !activeSession.pinned })
                      }
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--accent)] cursor-pointer"
                      aria-label={activeSession.pinned ? 'Unpin session' : 'Pin session'}
                    >
                      <Pin
                        className={`h-4 w-4 ${activeSession.pinned ? 'fill-current text-[var(--accent)]' : ''}`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportTxt(activeSession)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                      aria-label="Export TXT"
                      title="Export TXT"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportJson(activeSession)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                      aria-label="Export JSON"
                      title="Export JSON"
                    >
                      <FileJson className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteSession(activeSession.id);
                        setSelectedId(null);
                        onNotify('Session deleted.');
                      }}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-rose-500/10 hover:text-rose-400 cursor-pointer"
                      aria-label="Delete session"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="max-h-[520px] space-y-5 overflow-y-auto p-5">
                  {activeSession.entries.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                      No transcript entries recorded for this call.
                    </p>
                  ) : (
                    activeSession.entries.map((entry) => {
                      const isCopied = copiedId === entry.id;
                      const isSaved = savedIds.has(entry.id);
                      const rtl = isRtlLanguage(entry.targetLanguageCode);
                      return (
                        <div
                          key={entry.id}
                          className="border-b border-[var(--border-hairline)] pb-5 last:border-b-0 last:pb-0"
                        >
                          {entry.speakerName && (
                            <p className="text-[11px] font-medium text-[var(--text-muted)]">
                              {entry.speakerName}
                            </p>
                          )}
                          {entry.sourceText && (
                            <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
                              {entry.sourceText}
                            </p>
                          )}
                          {entry.translatedText && (
                            <p
                              dir={rtl ? 'rtl' : 'ltr'}
                              className="mt-1.5 text-base font-medium leading-relaxed text-[var(--text-primary)]"
                            >
                              {entry.translatedText}
                            </p>
                          )}
                          {entry.translatedText && (
                            <div className="mt-2.5 flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => void handleCopy(entry.id, entry.translatedText)}
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer min-h-[32px]"
                              >
                                {isCopied ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5" />
                                    Copy
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onSaveToPhrasebook(
                                    entry.sourceText,
                                    entry.translatedText,
                                    entry.targetLanguageCode
                                  );
                                  setSavedIds((prev) => new Set(prev).add(entry.id));
                                  onNotify('Saved to offline Phrasebook.');
                                }}
                                disabled={isSaved}
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--accent)] disabled:text-[var(--accent)] cursor-pointer min-h-[32px]"
                              >
                                {isSaved ? (
                                  <>
                                    <Check className="h-3.5 w-3.5" />
                                    Saved
                                  </>
                                ) : (
                                  <>
                                    <BookmarkPlus className="h-3.5 w-3.5" />
                                    Save phrase
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <div className="p-10 text-center text-sm text-[var(--text-muted)]">
                Select a session to view its transcript.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
