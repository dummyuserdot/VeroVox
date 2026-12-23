import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Plus,
  Search,
  Star,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { LANGUAGES, SPEECH_LANG_MAP, getLanguageByCode } from '../data/languages';
import type { PhraseCategory, PhraseItem } from '../types';

const CATEGORIES: Array<'All' | 'Favorites' | PhraseCategory> = [
  'All',
  'Favorites',
  'Essentials',
  'Travel',
  'Dining',
  'Medical',
  'Work',
  'Custom',
];

interface PhrasebookViewProps {
  phrases: PhraseItem[];
  defaultTargetLanguage: string;
  onAddPhrase: (phrase: Omit<PhraseItem, 'id' | 'createdAt' | 'favorite'>) => void;
  onUpdatePhrase: (id: string, patch: Partial<PhraseItem>) => void;
  onDeletePhrase: (id: string) => void;
  onNotify: (msg: string) => void;
}

export function PhrasebookView({
  phrases,
  defaultTargetLanguage,
  onAddPhrase,
  onUpdatePhrase,
  onDeletePhrase,
  onNotify,
}: PhrasebookViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | 'Favorites' | PhraseCategory>('All');
  const [langFilter, setLangFilter] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [sourceText, setSourceText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [pronunciation, setPronunciation] = useState('');
  const [targetLanguageCode, setTargetLanguageCode] = useState(defaultTargetLanguage);
  const [category, setCategory] = useState<PhraseCategory>('Custom');

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  const availableLanguages = useMemo(() => {
    const codes = Array.from(new Set(phrases.map((p) => p.targetLanguageCode)));
    return codes.map(getLanguageByCode).sort((a, b) => a.name.localeCompare(b.name));
  }, [phrases]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return phrases
      .filter((item) => {
        if (categoryFilter === 'Favorites' && !item.favorite) return false;
        if (
          categoryFilter !== 'All' &&
          categoryFilter !== 'Favorites' &&
          item.category !== categoryFilter
        ) {
          return false;
        }
        if (langFilter !== 'all' && item.targetLanguageCode !== langFilter) return false;
        if (q) {
          const hay = `${item.sourceText} ${item.translatedText} ${item.pronunciation ?? ''} ${
            item.category
          }`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      })
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.createdAt - a.createdAt);
  }, [phrases, categoryFilter, langFilter, search]);

  const openNewModal = () => {
    setEditingId(null);
    setSourceText('');
    setTranslatedText('');
    setPronunciation('');
    setTargetLanguageCode(defaultTargetLanguage);
    setCategory('Custom');
    setModalOpen(true);
  };

  const openEditModal = (item: PhraseItem) => {
    setEditingId(item.id);
    setSourceText(item.sourceText);
    setTranslatedText(item.translatedText);
    setPronunciation(item.pronunciation ?? '');
    setTargetLanguageCode(item.targetLanguageCode);
    setCategory(item.category);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!translatedText.trim()) return;
    if (editingId) {
      onUpdatePhrase(editingId, {
        sourceText: sourceText.trim(),
        translatedText: translatedText.trim(),
        pronunciation: pronunciation.trim() || undefined,
        targetLanguageCode,
        category,
      });
      onNotify('Phrase updated.');
    } else {
      onAddPhrase({
        sourceText: sourceText.trim(),
        translatedText: translatedText.trim(),
        pronunciation: pronunciation.trim() || undefined,
        targetLanguageCode,
        category,
      });
      onNotify('Phrase saved locally.');
    }
    setModalOpen(false);
  };

  const handleSpeak = (item: PhraseItem) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onNotify('Device speech playback is unavailable in this browser.');
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(item.translatedText);
    utterance.lang = SPEECH_LANG_MAP[item.targetLanguageCode] ?? item.targetLanguageCode;
    utterance.onstart = () => setSpeakingId(item.id);
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    window.speechSynthesis.speak(utterance);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      onNotify('Unable to copy phrase.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6 md:pb-12 md:pt-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Offline Phrasebook
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Stored on this device for instant access anywhere ·{' '}
            <span className="font-mono-tabular">{phrases.length}</span> phrases
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Phrase
        </button>
      </div>

      {/* Filters */}
      <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search phrases, translations, or pronunciation..."
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-2.5 pl-10 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition-colors focus:border-[var(--accent)] min-h-[44px]"
          />
        </div>
        <select
          value={langFilter}
          onChange={(e) => setLangFilter(e.target.value)}
          aria-label="Filter by language"
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm font-medium text-[var(--text-primary)] outline-none transition-colors focus:border-[var(--accent)] min-h-[44px]"
        >
          <option value="all">All languages</option>
          {availableLanguages.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </select>
      </div>

      {/* Category Segmented Tabs */}
      <div className="mt-4 flex items-center gap-1 overflow-x-auto pb-1">
        {CATEGORIES.map((cat) => {
          const active = categoryFilter === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[36px] ${
                active
                  ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-secondary)]'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Phrase List */}
      {filtered.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-14 text-center">
          <p className="text-sm font-medium text-[var(--text-primary)]">No matching phrases</p>
          <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
            Adjust your filters or add a new phrase for offline use.
          </p>
          <button
            type="button"
            onClick={openNewModal}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] cursor-pointer min-h-[40px]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Phrase
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((item) => {
            const lang = getLanguageByCode(item.targetLanguageCode);
            const isCopied = copiedId === item.id;
            const isSpeaking = speakingId === item.id;

            return (
              <article
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 transition-colors hover:border-[var(--border-strong)]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-xs text-[var(--text-muted)]">
                      {item.category} · {lang.name}
                    </p>
                    <button
                      type="button"
                      onClick={() => onUpdatePhrase(item.id, { favorite: !item.favorite })}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-amber-400 cursor-pointer"
                      aria-label={item.favorite ? 'Remove favorite' : 'Mark favorite'}
                    >
                      <Star
                        className={`h-4 w-4 ${item.favorite ? 'fill-amber-400 text-amber-400' : ''}`}
                      />
                    </button>
                  </div>

                  <p className="mt-2 text-lg font-medium leading-snug text-[var(--text-primary)]">
                    {item.translatedText}
                  </p>
                  {item.pronunciation && (
                    <p className="mt-1.5 text-xs italic text-[var(--accent)]">
                      {item.pronunciation}
                    </p>
                  )}
                  {item.sourceText && (
                    <p className="mt-2 text-sm text-[var(--text-secondary)]">{item.sourceText}</p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[var(--border-hairline)] pt-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleSpeak(item)}
                      className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer min-h-[36px] ${
                        isSpeaking
                          ? 'text-[var(--accent)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {isSpeaking ? 'Speaking' : 'Listen'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy(item.id, item.translatedText)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer min-h-[36px]"
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                      aria-label="Edit phrase"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeletePhrase(item.id);
                        onNotify('Phrase removed.');
                      }}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-400 cursor-pointer"
                      aria-label="Delete phrase"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="phrase-modal-title"
        >
          <div className="w-full max-w-lg rounded-t-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between gap-4">
              <h2
                id="phrase-modal-title"
                className="text-lg font-semibold text-[var(--text-primary)]"
              >
                {editingId ? 'Edit Phrase' : 'New Offline Phrase'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="phrase-lang"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Language
                  </label>
                  <select
                    id="phrase-lang"
                    value={targetLanguageCode}
                    onChange={(e) => setTargetLanguageCode(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] min-h-[44px]"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="phrase-category"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Category
                  </label>
                  <select
                    id="phrase-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as PhraseCategory)}
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] min-h-[44px]"
                  >
                    {(['Essentials', 'Travel', 'Dining', 'Medical', 'Work', 'Custom'] as PhraseCategory[]).map(
                      (c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="phrase-translated"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Translated phrase *
                </label>
                <textarea
                  id="phrase-translated"
                  required
                  rows={2}
                  value={translatedText}
                  onChange={(e) => setTranslatedText(e.target.value)}
                  placeholder="Enter the phrase in the target language"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="phrase-source"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Meaning / original phrase
                </label>
                <input
                  id="phrase-source"
                  type="text"
                  value={sourceText}
                  onChange={(e) => setSourceText(e.target.value)}
                  placeholder="What it means in your language"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)] min-h-[44px]"
                />
              </div>

              <div>
                <label
                  htmlFor="phrase-pronunciation"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Pronunciation hint (optional)
                </label>
                <input
                  id="phrase-pronunciation"
                  type="text"
                  value={pronunciation}
                  onChange={(e) => setPronunciation(e.target.value)}
                  placeholder="Phonetic guide to speak aloud"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)] min-h-[44px]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-[var(--border-strong)] px-4 py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] cursor-pointer min-h-[44px]"
                >
                  {editingId ? 'Save Changes' : 'Save Phrase'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
