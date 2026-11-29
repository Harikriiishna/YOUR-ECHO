import type { MediaMeta } from '../types/echo';

export interface MemoryEntryDraft {
  version: 1;
  updatedAt: string;
  editingId: string | null;
  title: string;
  content: string;
  memoryDate: string;
  locationName: string;
  latitude: string;
  longitude: string;
  mood: string;
  category: string;
  customCategory: string;
  editorTags: string[];
  editorTagDraft: string;
  peopleInput: string;
  collectionId: string;
  aiExcluded: boolean;
  aiSummary: string;
  sentimentTone: string;
  emotionalImpact: string;
  sentimentScore: number | null;
  sentimentRationale: string;
  attachedMedia: MediaMeta[];
}

export interface DreamEntryDraft {
  version: 1;
  updatedAt: string;
  editingId: string | null;
  title: string;
  content: string;
  dreamDate: string;
  emotion: string;
  location: string;
  category: string;
  vividness: number;
  isRecurring: boolean;
  tagsInput: string;
  imageMediaId: string | null;
  voiceMediaId: string | null;
  aiReflection: string;
}

export function buildEntryDraftKey(
  kind: 'memory' | 'dream',
  userId?: string | null,
  entryId?: string | null
): string {
  const scope = userId && userId.trim() ? userId.trim() : 'guest';
  const target = entryId && entryId.trim() ? entryId.trim() : 'new';
  return `echo.draft.${kind}.${scope}.${target}`;
}

export function readEntryDraft<T extends { version?: number; updatedAt?: string }>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T | null;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeEntryDraft<T>(key: string, draft: T): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearEntryDraft(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors
  }
}

export function hasMeaningfulMemoryDraft(
  draft: Partial<Omit<MemoryEntryDraft, 'version' | 'updatedAt'>> | null | undefined
): boolean {
  if (!draft) return false;
  return Boolean(
    draft.title?.trim() ||
      draft.content?.trim() ||
      draft.locationName?.trim() ||
      draft.latitude?.trim() ||
      draft.longitude?.trim() ||
      draft.customCategory?.trim() ||
      (Array.isArray(draft.editorTags) && draft.editorTags.length > 0) ||
      draft.editorTagDraft?.trim() ||
      draft.peopleInput?.trim() ||
      draft.collectionId ||
      draft.aiSummary?.trim() ||
      draft.emotionalImpact?.trim() ||
      (Array.isArray(draft.attachedMedia) && draft.attachedMedia.length > 0)
  );
}

export function hasMeaningfulDreamDraft(
  draft: Partial<Omit<DreamEntryDraft, 'version' | 'updatedAt'>> | null | undefined
): boolean {
  if (!draft) return false;
  return Boolean(
    draft.title?.trim() ||
      draft.content?.trim() ||
      draft.location?.trim() ||
      draft.tagsInput?.trim() ||
      draft.imageMediaId ||
      draft.voiceMediaId ||
      draft.aiReflection?.trim() ||
      draft.isRecurring
  );
}

export function formatDraftSavedTime(iso?: string | null): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 15) return 'just now';
  return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
