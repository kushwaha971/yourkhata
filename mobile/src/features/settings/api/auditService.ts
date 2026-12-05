import { api } from '../../../api/client';
import type { TranslateFn } from '../../../i18n/useTranslation';

/** Dev's `auditLogService.ts` and `auditDisplay.ts`: the business's activity, labelled in its words. */
type Wire = Readonly<Record<string, unknown>>;
const s = (v: unknown): string => (v == null ? '' : String(v));

export const AUDIT_GROUPS = ['parties', 'ledger', 'bills', 'payments', 'stock', 'team', 'settings', 'auth'] as const;
export type AuditPeriod = 'today' | 'last7' | 'last30';

export interface AuditRow {
  readonly id: string;
  readonly createdAt: string;
  readonly actorName: string | null;
  readonly actorType: string;
  readonly action: string;
  readonly entityType: string;
  readonly entityLabel: string;
  readonly before: Record<string, unknown> | null;
  readonly after: Record<string, unknown> | null;
  readonly changedKeys: string[];
  readonly reason: string | null;
}

export const listAudit = async (f: { dateFrom: string; dateTo: string; group: string | null; q: string; page: number }, signal?: AbortSignal): Promise<{ rows: AuditRow[]; total: number }> => {
  const { data } = await api.get('/audit-logs', {
    signal,
    params: { page: f.page, page_size: 50, date_from: f.dateFrom, date_to: f.dateTo, ...(f.group ? { group: f.group } : {}), ...(f.q.trim() ? { q: f.q.trim() } : {}) },
  });
  return {
    rows: ((data.data ?? []) as Wire[]).map((r) => {
      const actor = r.actor as Wire | null;
      const meta = (r.metadata ?? {}) as Wire;
      return {
        id: s(r.id),
        createdAt: s(r.created_at),
        actorName: actor ? s(actor.name) || null : null,
        actorType: s(r.actor_type),
        action: s(r.action),
        entityType: s(r.entity_type),
        entityLabel: s(r.entity_label),
        before: (r.before as Record<string, unknown>) ?? null,
        after: (r.after as Record<string, unknown>) ?? null,
        changedKeys: Array.isArray(r.changed_keys) ? (r.changed_keys as string[]) : [],
        reason: meta.reason ? s(meta.reason) : null,
      };
    }),
    total: Number((data.meta as Wire | undefined)?.total ?? 0),
  };
};

export const periodRange = (p: AuditPeriod, today: string): { from: string; to: string } => {
  const days = p === 'today' ? 0 : p === 'last7' ? 6 : 29;
  return { from: new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10), to: today };
};

export const humanise = (code: string): string => {
  const words = code.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};
const known = (t: TranslateFn, id: string): string | null => {
  const x = t(id);
  return x !== id ? x : null;
};
export const actionLabel = (action: string, t: TranslateFn): string => {
  const own = known(t, `audit.action.${action}`);
  if (own) return own;
  const [domain, ...rest] = action.split('.');
  const tail = rest.join('.');
  return humanise(tail.includes('_') || rest.length > 1 ? tail : action || domain || '');
};
export const entityTypeLabel = (entityType: string, t: TranslateFn): string =>
  known(t, `audit.entity.${entityType}`) ?? humanise(entityType.replace(/^(platform|parties|ledger|sales|inventory|expenses|imports)_/, ''));
export const fieldLabel = (key: string, t: TranslateFn): string =>
  key
    .split('.')
    .map((seg) => known(t, `audit.field.${seg}`) ?? humanise(seg))
    .join(' › ');
export const actorLabel = (r: AuditRow, t: TranslateFn): string =>
  r.actorName ?? (r.actorType === 'system' ? t('audit.actor.system') : r.actorType === 'super_admin' ? t('audit.actor.support') : t('audit.actor.unknown'));

export const flatten = (value: unknown, prefix = ''): Record<string, unknown> => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return prefix ? { [prefix]: {} } : {};
    return entries.reduce<Record<string, unknown>>((acc, [k, inner]) => ({ ...acc, ...flatten(inner, prefix ? `${prefix}.${k}` : k) }), {});
  }
  return prefix ? { [prefix]: value } : {};
};
const empty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length === 0);
export const formatValue = (v: unknown, t: TranslateFn): string => {
  if (empty(v)) return '—';
  if (typeof v === 'boolean') return t(v ? 'audit.value.on' : 'audit.value.off');
  const text = typeof v === 'string' ? v : JSON.stringify(v);
  return text.length > 60 ? `${text.slice(0, 59)}…` : text;
};
/** Dev's `fullDiff`: every field either side, before and after, the empty pairs left out. */
export const fullDiff = (r: AuditRow, t: TranslateFn): { key: string; label: string; before: string; after: string }[] => {
  const before = flatten(r.before ?? {});
  const after = flatten(r.after ?? {});
  return Array.from(new Set([...Object.keys(before), ...Object.keys(after)]))
    .sort()
    .map((key) => ({ key, label: fieldLabel(key, t), before: formatValue(before[key], t), after: formatValue(after[key], t) }))
    .filter((l) => !(l.before === '—' && l.after === '—'));
};
