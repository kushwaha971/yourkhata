import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  UbActionSheet,
  UbButton,
  UbChips,
  UbText,
} from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { countParties, listTagNames } from '../api/partyService';
import { DEFAULT_PARTY_QUERY } from '../redux/partiesSlice';
import type {
  PartyBalanceFilter,
  PartyLateFilter,
  PartyQuery,
  PartyStatus,
  PartyType,
} from '../types';

/** The website's phone sort sheet (`SHOP_SORT_CHOICES`); a supplier's amounts sort by size, as its list does. */
const SORTS = [
  { ordering: 'oldest_due_on', key: 'parties.list.shop.sortLate' },
  { ordering: '-last_activity_at', key: 'parties.list.sort.activity' },
  { ordering: '-balance', key: 'parties.list.sort.balanceDesc' },
  { ordering: 'balance', key: 'parties.list.sort.balanceAsc' },
  { ordering: 'name', key: 'parties.list.sort.name' },
] as const;
const flip = (o: string) =>
  o === '-balance' ? 'balance' : o === 'balance' ? '-balance' : o;

/**
 * Filter customers / suppliers — the website's `ShopPartyFilterDrawer`: a
 * DRAFT. Closing never applies it and Reset edits only the draft; "Show 12
 * customers" applies it, the 12 being the server's count for the draft
 * (one-row page, `meta.total`), asked 250 ms after the last change.
 */
export function PartyFilterSheet({
  type,
  query,
  onApply,
  onClose,
}: Readonly<{
  type: PartyType;
  query: PartyQuery;
  onApply: (next: Partial<PartyQuery>) => void;
  onClose: () => void;
}>): React.JSX.Element {
  const { t } = useTranslation();
  const supplier = type === 'supplier';
  const [draft, setDraft] = useState(query);
  const [count, setCount] = useState<{ key: string; n: number } | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const key = JSON.stringify(draft);

  useEffect(() => {
    const c = new AbortController();
    listTagNames(c.signal).then(setTags, () => undefined);
    return () => c.abort();
  }, []);
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(() => {
      countParties(type, draft, c.signal).then(
        n => setCount({ key, n }),
        () => undefined,
      );
    }, 250);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
    // `key` is the draft, spelled once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, type]);

  const n = count?.key === key ? count.n : null;
  const picked = draft.tag ? draft.tag.split(',') : [];
  const toggleTag = (name: string) => {
    const next = picked.includes(name)
      ? picked.filter(x => x !== name)
      : [...picked, name];
    setDraft({ ...draft, tag: next.join(',') });
  };
  const head = (k: string) => (
    <UbText variant="fieldLabel" tone="ink2" style={styles.head}>
      {t(k)}
    </UbText>
  );

  return (
    <UbActionSheet
      open
      onClose={onClose}
      title={t(
        supplier
          ? 'parties.list.supplier.filters'
          : 'parties.list.shop.filters',
      )}
      closeLabel={t('common.action.close')}
      footer={
        <View style={styles.footer}>
          <View style={styles.reset}>
            <UbButton
              testID="filters-reset"
              variant="outline"
              fullWidth
              onPress={() =>
                setDraft({
                  ...DEFAULT_PARTY_QUERY,
                  q: draft.q,
                  ordering: supplier
                    ? flip(DEFAULT_PARTY_QUERY.ordering)
                    : DEFAULT_PARTY_QUERY.ordering,
                })
              }
            >
              {t('common.action.reset')}
            </UbButton>
          </View>
          <View style={styles.apply}>
            <UbButton
              testID="filters-apply"
              fullWidth
              onPress={() => {
                onApply({
                  balance: draft.balance,
                  late: draft.late,
                  tag: draft.tag,
                  status: draft.status,
                  ordering: draft.ordering,
                });
                onClose();
              }}
            >
              {n === null
                ? t(
                    supplier
                      ? 'parties.list.supplier.show'
                      : 'parties.list.shop.show',
                  )
                : t(
                    supplier
                      ? 'parties.list.supplier.showCount'
                      : 'parties.list.shop.showCount',
                    { count: n },
                  )}
            </UbButton>
          </View>
        </View>
      }
    >
      <View style={styles.body}>
        {head('parties.list.filter.balance.label')}
        <UbChips<PartyBalanceFilter>
          testID="filter-balance"
          selected={draft.balance}
          onSelect={balance => setDraft({ ...draft, balance })}
          chips={[
            { value: '', label: t('parties.list.filter.any') },
            {
              value: supplier ? 'i_owe' : 'owes_me',
              label: t(
                supplier
                  ? 'parties.list.supplier.owes'
                  : 'parties.list.shop.owes',
              ),
            },
            {
              value: supplier ? 'owes_me' : 'i_owe',
              label: t(
                supplier
                  ? 'parties.list.supplier.advance'
                  : 'parties.list.shop.credit',
              ),
            },
            { value: 'settled', label: t('parties.list.balance.settled') },
          ]}
        />
        {head('parties.list.shop.lateBy')}
        <UbChips<PartyLateFilter>
          testID="filter-late"
          selected={draft.late === 'overdue' ? '' : draft.late}
          onSelect={late => setDraft({ ...draft, late })}
          chips={[
            { value: '', label: t('parties.list.filter.any') },
            { value: 'not_due', label: t('parties.list.shop.notDue') },
            { value: '1_30', label: t('parties.list.shop.late1to30') },
            { value: 'over_30', label: t('parties.list.shop.lateOver30') },
          ]}
        />
        {head('parties.tags.filter.label')}
        {tags.length ? (
          <UbChips<string>
            testID="filter-tag"
            selected={picked}
            onSelect={toggleTag}
            chips={tags.map(name => ({ value: name, label: name }))}
          />
        ) : (
          <UbText variant="caption" tone="muted" style={styles.head}>
            {t('parties.tags.filter.empty')}
          </UbText>
        )}
        {head('parties.list.column.status')}
        <UbChips<PartyStatus>
          testID="filter-status"
          selected={draft.status}
          onSelect={status => setDraft({ ...draft, status })}
          chips={[
            { value: 'active', label: t('parties.list.status.active') },
            { value: 'archived', label: t('parties.list.status.archived') },
          ]}
        />
        {head('parties.list.sort.label')}
        <UbChips<string>
          testID="filter-sort"
          selected={draft.ordering}
          onSelect={ordering => setDraft({ ...draft, ordering })}
          chips={SORTS.map(s => ({
            value: supplier ? flip(s.ordering) : s.ordering,
            label: t(s.key),
          }))}
        />
        <UbText variant="caption" tone="muted" style={styles.head}>
          {t(
            supplier
              ? 'parties.list.supplier.draft'
              : 'parties.list.shop.draft',
          )}
        </UbText>
      </View>
    </UbActionSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 10, paddingBottom: 8 },
  head: { marginTop: 6, marginHorizontal: 4 },
  footer: { flexDirection: 'row', gap: 12 },
  reset: { flex: 1 },
  apply: { flex: 2 },
});
