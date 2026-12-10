import { api } from '../../../api/client';

/**
 * Dev's `parties/api/tagService.ts` (PTY-05) for the tag manager: every tag
 * with how many contacts carry it, create (idempotent: 200 hands back the tag
 * that already has the name), rename / recolour, the dry-run count a delete
 * confirmation states, delete, and merge into another tag.
 */
type Wire = Readonly<Record<string, unknown>>;

export interface TagWithCount {
  readonly id: string;
  readonly name: string;
  /** A palette TOKEN (`viz-1`…`viz-8`), never a hex: dev stores tokens so a theme can answer. */
  readonly color: string | null;
  readonly partyCount: number;
}

/** FR-13: a business keeps at most two hundred tags. */
export const MAX_TAGS = 200;
export const TAG_COLORS = ['viz-1', 'viz-2', 'viz-3', 'viz-4', 'viz-5', 'viz-6', 'viz-7', 'viz-8'] as const;
export type TagColor = (typeof TAG_COLORS)[number];
export const isTagColor = (v: string | null): v is TagColor => v != null && (TAG_COLORS as readonly string[]).includes(v);

/** Dev's `--viz-*` tokens, resolved (light.css / dark.css). */
export const TAG_HEX: Readonly<Record<'light' | 'dark', Record<TagColor, string>>> = {
  light: { 'viz-1': '#0e7c86', 'viz-2': '#2ba694', 'viz-3': '#d9850a', 'viz-4': '#e39815', 'viz-5': '#7fd168', 'viz-6': '#e73f3f', 'viz-7': '#6fb2f7', 'viz-8': '#8a94a0' },
  dark: { 'viz-1': '#2ba3ae', 'viz-2': '#2ba694', 'viz-3': '#d9850a', 'viz-4': '#d9942a', 'viz-5': '#7fd168', 'viz-6': '#dc4d5c', 'viz-7': '#6fb2f7', 'viz-8': '#8a94a0' },
};

const toTag = (w: Wire): TagWithCount => ({
  id: String(w.id),
  name: String(w.name ?? ''),
  color: w.color == null ? null : String(w.color),
  partyCount: Number(w.party_count) || 0,
});

export const listTags = async (signal?: AbortSignal): Promise<TagWithCount[]> =>
  (((await api.get('/parties/tags', { signal })).data.data ?? []) as Wire[]).map(toTag);

/** POST — 201 a new tag, 200 the one that already had the name. */
export const createTag = async (name: string, color: string | null): Promise<{ tag: TagWithCount; created: boolean }> => {
  const res = await api.post('/parties/tags', { name, ...(color ? { color } : {}) });
  return { tag: toTag(res.data.data as Wire), created: res.status === 201 };
};
/** PATCH — a name another tag has answers 409 `tag_name_taken` with `existing_tag_id`. */
export const updateTag = async (id: string, changes: { name: string; color: string | null }): Promise<TagWithCount> =>
  toTag((await api.patch(`/parties/tags/${encodeURIComponent(id)}`, changes)).data.data as Wire);
/** `DELETE ?dry_run=true` — how many contacts the delete would take it off, from the server. */
export const countTagParties = async (id: string, signal?: AbortSignal): Promise<number> =>
  Number((await api.delete(`/parties/tags/${encodeURIComponent(id)}?dry_run=true`, { signal })).data.data?.party_count) || 0;
export const deleteTag = async (id: string): Promise<void> => {
  await api.delete(`/parties/tags/${encodeURIComponent(id)}`);
};
export const mergeTags = async (id: string, intoId: string): Promise<{ tag: TagWithCount; moved: number; skipped: number }> => {
  const { data } = await api.post(`/parties/tags/${encodeURIComponent(id)}/merge`, { into_tag_id: intoId });
  const meta = (data.meta ?? {}) as Wire;
  return { tag: toTag(data.data as Wire), moved: Number(meta.moved) || 0, skipped: Number(meta.skipped_duplicates) || 0 };
};

/** EC-14: the filter carries tags as `?tag=A,B`, so a comma (or semicolon) in a name would split it. */
export const tagNameIllegal = (name: string): boolean => /[,;]/.test(name);

/** Dev's sort: by name, case-blind; by count, ties broken by name so the list never reshuffles. */
export const sortTags = (tags: readonly TagWithCount[], by: 'name' | 'count'): TagWithCount[] =>
  [...tags].sort((a, b) =>
    by === 'count'
      ? b.partyCount - a.partyCount || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      : a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
