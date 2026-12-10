import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, Share, StyleSheet, View } from 'react-native';

import { toApiError } from '../../../api/client';
import {
  UbActionSheet,
  UbBadge,
  UbButton,
  UbChips,
  UbEmptyState,
  UbFab,
  UbField,
  UbListRow,
  UbScreen,
  UbSearchInput,
  UbSkeleton,
  UbText,
  UbToggleRow,
} from '../../../design-system';
import type { TextInputRef } from '../../../design-system/UbField';
import { usePermissions } from '../../../hooks/usePermissions';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND } from '../../../theme';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import {
  categoriesCsv,
  categoryExists,
  createCategory,
  createUnit,
  filterCategories,
  filterUnits,
  listCategories,
  listMasterUnits,
  splitUnits,
  UNIT_CODE,
  unitCodeExists,
  unitSeed,
  usualGstLabel,
  type Category,
  type MasterUnit,
} from '../api/mastersService';

type Tab = 'categories' | 'units';
type Adding = { kind: 'category' | 'unit'; seed: string } | null;

/** Nothing matched: say so, and offer to add exactly what was typed (09 §8.5, find → add). */
function NoMatch({ query, label, canWrite, onAdd, testID }: Readonly<{ query: string; label: string; canWrite: boolean; onAdd: () => void; testID: string }>): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <View testID={testID} style={styles.noMatch}>
      <UbText variant="body" tone="ink2">{t('inventory.masters.noMatch', { query: query.trim() })}</UbText>
      {canWrite ? <UbButton testID="masters-add-named" variant="outline" onPress={onAdd}>{label}</UbButton> : null}
    </View>
  );
}

/**
 * Categories & units, dev's `/items/masters` (INV-04): the two short lists
 * items depend on, laid out for "find → add". Chips switch between them as on
 * a phone on the website; each has its own search, and a search that finds
 * nothing offers to add what was typed. Categories show a parent's children
 * beneath it with their item count, stock value and usual GST; units list the
 * standard GST codes first, locked, then the shop's own. Create-only.
 */
export function MastersScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const { can } = usePermissions();
  const canWrite = can('inventory.item.write');
  const [tab, setTab] = useState<Tab>('categories');
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [units, setUnits] = useState<MasterUnit[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [catQuery, setCatQuery] = useState('');
  const [unitQuery, setUnitQuery] = useState('');
  const [adding, setAdding] = useState<Adding>(null);

  const load = useCallback((signal?: AbortSignal) => {
    setLoading(true);
    Promise.all([listCategories(signal), listMasterUnits(signal)])
      .then(([c, u]) => {
        setCategories(c);
        setUnits(u);
        setFailed(false);
      })
      .catch(() => !signal?.aborted && setFailed(true))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (categories && units) markReady('masters');
  }, [categories, units]);

  const shownCats = useMemo(() => filterCategories(categories ?? [], catQuery), [categories, catQuery]);
  const shownUnits = useMemo(() => splitUnits(filterUnits(units ?? [], unitQuery)), [units, unitQuery]);
  const catCount = (categories ?? []).reduce((n, r) => n + 1 + r.children.length, 0);

  const exportCats = () => void Share.share({ title: 'categories.csv', message: categoriesCsv(categories ?? [], t) });

  const categoryBody = (() => {
    if (!categories) return null;
    if (!categories.length)
      return <UbEmptyState testID="masters-categories-empty" icon="box" tone="muted" title={t('inventory.masters.category.empty.title')} description={t('inventory.masters.category.empty.body')} />;
    const flat = shownCats.flatMap((p) => [{ row: p, child: false }, ...p.children.map((row) => ({ row, child: true }))]);
    return (
      <>
        <UbSearchInput testID="masters-category-search" value={catQuery} onChange={setCatQuery} placeholder={t('inventory.masters.category.search')} clearLabel={t('moneybook.common.close')} />
        <UbText testID="masters-category-count" variant="caption" tone="ink2">{t('inventory.masters.category.count', { count: catCount })}</UbText>
        {flat.length ? (
          <View testID="category-list">
            {flat.map(({ row, child }, i) => (
              <UbListRow
                key={row.id}
                testID={child ? 'category-child' : 'category-row'}
                leading={child ? <View style={styles.indent} /> : undefined}
                title={row.name}
                sub={[t('inventory.masters.itemCount', { count: row.itemCount }), row.stockValue ? rupees(row.stockValue) : null].filter(Boolean).join(' · ')}
                trailing={<UbText testID="category-gst" variant="body" tone="ink2">{usualGstLabel(row.taxCode, t)}</UbText>}
                first={i === 0}
                last={i === flat.length - 1}
              />
            ))}
          </View>
        ) : (
          <NoMatch testID="masters-no-match" query={catQuery} canWrite={canWrite} label={t('inventory.masters.category.addThis')} onAdd={() => setAdding({ kind: 'category', seed: catQuery.trim() })} />
        )}
      </>
    );
  })();

  const unitRows = (rows: readonly MasterUnit[], testID: string) => (
    <View testID={testID}>
      {rows.map((u, i) => (
        <UbListRow
          key={u.id}
          testID="unit-row"
          title={u.code}
          sub={`${u.name} · ${t(u.allowDecimal ? 'inventory.masters.unit.decimalsOn' : 'inventory.masters.unit.decimalsOff')}`}
          trailing={u.isSystem ? <UbBadge label={t('inventory.masters.unit.standard')} /> : undefined}
          accessibilityLabel={u.isSystem ? `${u.code}, ${t('inventory.masters.unit.locked')}` : undefined}
          first={i === 0}
          last={i === rows.length - 1}
        />
      ))}
    </View>
  );
  const unitBody = !units ? null : (
    <>
      <UbSearchInput testID="masters-unit-search" value={unitQuery} onChange={setUnitQuery} placeholder={t('inventory.masters.unit.search')} clearLabel={t('moneybook.common.close')} />
      {shownUnits.standard.length + shownUnits.own.length === 0 ? (
        <NoMatch testID="masters-no-match" query={unitQuery} canWrite={canWrite} label={t('inventory.masters.unit.addThis')} onAdd={() => setAdding({ kind: 'unit', seed: unitQuery.trim() })} />
      ) : (
        <>
          {shownUnits.standard.length ? (
            <>
              <UbText variant="sectionHead">{t('inventory.masters.unit.standardGroup')}</UbText>
              {unitRows(shownUnits.standard, 'unit-list-standard')}
            </>
          ) : null}
          <UbText variant="sectionHead">{t('inventory.masters.unit.ownGroup')}</UbText>
          {shownUnits.own.length ? unitRows(shownUnits.own, 'unit-list-own') : <UbText testID="unit-own-empty" variant="body" tone="ink2">{t('inventory.masters.unit.ownEmpty')}</UbText>}
        </>
      )}
    </>
  );

  const onCats = tab === 'categories';
  return (
    <UbScreen
      testID="screen-masters"
      kind="pushed"
      title={t('inventory.masters.title')}
      back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'masters-back' }}
      endIcon={onCats && categories?.length ? { icon: 'share', label: t('inventory.masters.export'), onPress: exportCats, testID: 'masters-export' } : undefined}
      overlay={canWrite && categories && units ? (
        <UbFab testID={onCats ? 'masters-add-category' : 'masters-add-unit'} label={t(onCats ? 'inventory.masters.category.add' : 'inventory.masters.unit.add')} onPress={() => setAdding({ kind: onCats ? 'category' : 'unit', seed: '' })} />
      ) : null}
    >
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={!!categories && loading} onRefresh={() => load()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbChips<Tab> testID="masters-tabs" chips={[{ value: 'categories', label: t('inventory.masters.categories') }, { value: 'units', label: t('inventory.masters.units') }]} selected={tab} onSelect={setTab} />
        {onCats ? <UbText variant="body" tone="ink2">{t('inventory.masters.category.subtitle')}</UbText> : null}
        {failed && !categories ? (
          <UbEmptyState testID="masters-error" icon="wifi" tone="give" alert title={t('app.common.error')} description={t('app.common.errorBody')} action={<UbButton testID="masters-retry" fullWidth onPress={() => load()}>{t('app.common.tryAgain')}</UbButton>} />
        ) : !categories || !units ? (
          <UbSkeleton count={5} label={t('app.common.loading')} />
        ) : onCats ? categoryBody : unitBody}
      </ScrollView>
      {adding && categories && units ? (
        <MasterSheet
          adding={adding}
          categories={categories}
          units={units}
          onClose={() => setAdding(null)}
          onSaved={(kind) => {
            setAdding(null);
            setCatQuery('');
            setUnitQuery('');
            setTab(kind === 'unit' ? 'units' : 'categories');
            load();
          }}
          onError={(message) => dispatch(snackbarShown({ message }))}
        />
      ) : null}
    </UbScreen>
  );
}

/** Dev's MasterFormDialog: Add category (name, Inside) and Add unit (code, name, decimals), checked as dev checks them. */
function MasterSheet({ adding, categories, units, onClose, onSaved, onError }: Readonly<{
  adding: NonNullable<Adding>;
  categories: readonly Category[];
  units: readonly MasterUnit[];
  onClose: () => void;
  onSaved: (kind: 'category' | 'unit') => void;
  onError: (message: string) => void;
}>): React.JSX.Element {
  const { t } = useTranslation();
  const isUnit = adding.kind === 'unit';
  const seed = isUnit ? unitSeed(adding.seed) : { code: '', name: adding.seed };
  const [name, setName] = useState(seed.name);
  const [parentId, setParentId] = useState('');
  const [code, setCode] = useState(seed.code);
  const [decimals, setDecimals] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; code?: string }>({});
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<TextInputRef>(null);

  const check = (): typeof errors => {
    const e: typeof errors = {};
    if (isUnit) {
      if (!code.trim()) e.code = t('inventory.masters.unit.code.required');
      else if (!UNIT_CODE.test(code)) e.code = t('inventory.masters.unit.code.format');
      else if (unitCodeExists(units, code)) e.code = t('inventory.masters.exists');
      if (!name.trim()) e.name = t('inventory.masters.unit.name.required');
    } else if (!name.trim()) e.name = t('inventory.masters.category.name.required');
    else if (categoryExists(categories, name, parentId || null)) e.name = t('inventory.masters.exists');
    return e;
  };

  const save = async () => {
    const e = check();
    setErrors(e);
    if (Object.keys(e).length || busy) return;
    setBusy(true);
    try {
      if (isUnit) await createUnit({ code: code.toUpperCase(), name: name.trim(), allowDecimal: decimals });
      else await createCategory(name.trim(), parentId || null);
      onSaved(adding.kind);
    } catch (thrown) {
      const err = toApiError(thrown);
      const f = err.details as Record<string, string[]> | undefined;
      if (f?.name?.[0] || f?.code?.[0]) setErrors({ name: f?.name?.[0], code: f?.code?.[0] });
      else onError(err.status === 0 ? t('common.network.offline') : err.message || t('app.common.errorBody'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <UbActionSheet open onClose={onClose} title={t(isUnit ? 'inventory.masters.unit.add' : 'inventory.masters.category.add')} closeLabel={t('moneybook.common.close')}>
      <View style={styles.sheet}>
        {isUnit ? (
          <>
            <UbField testID="master-unit-code" label={t('inventory.masters.unit.code')} placeholder={t('inventory.masters.unit.code.placeholder')} hint={t('inventory.masters.unit.code.hint')} value={code} onChangeText={(x) => { setCode(x.replace(/[^A-Za-z0-9]/g, '').toUpperCase()); setErrors((p) => ({ ...p, code: undefined })); }} autoCapitalize="characters" autoCorrect={false} maxLength={8} error={errors.code}
              // A short phone's keyboard covers the name and Add (emulator, 10 Dec): Next goes on, Done adds.
              returnKeyType="next" onSubmitEditing={() => nameRef.current?.focus()} />
            <UbField testID="master-unit-name" ref={nameRef} returnKeyType="done" onSubmitEditing={() => void save()} label={t('inventory.masters.unit.name')} placeholder={t('inventory.masters.unit.name.placeholder')} value={name} onChangeText={(x) => { setName(x); setErrors((p) => ({ ...p, name: undefined })); }} maxLength={40} error={errors.name} />
            <UbToggleRow testID="master-unit-decimals" label={t('inventory.masters.unit.decimals')} hint={t('inventory.masters.unit.decimals.hint')} value={decimals} onChange={setDecimals} />
          </>
        ) : (
          <>
            <UbField testID="master-category-name" autoCorrect={false} returnKeyType="done" label={t('inventory.masters.category.name')} placeholder={t('inventory.masters.category.placeholder')} value={name} onChangeText={(x) => { setName(x); setErrors((p) => ({ ...p, name: undefined })); }} maxLength={60} error={errors.name} />
            {categories.length ? (
              <>
                <UbText variant="fieldLabel" tone="ink2">{t('inventory.masters.category.parent')}</UbText>
                <UbChips<string>
                  testID="master-category-parent"
                  chips={[{ value: '', label: t('inventory.masters.category.topLevel') }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
                  selected={parentId}
                  onSelect={(v) => { setParentId(v); setErrors((p) => ({ ...p, name: undefined })); }}
                />
              </>
            ) : null}
          </>
        )}
        <UbButton testID="master-save" fullWidth busy={busy} onPress={() => void save()}>
          {busy ? t('items.form.saving') : t(isUnit ? 'inventory.masters.unit.add' : 'inventory.masters.category.add')}
        </UbButton>
      </View>
    </UbActionSheet>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 120, gap: 12 },
  sheet: { padding: 16, gap: 12 },
  noMatch: { gap: 10, alignItems: 'flex-start' },
  indent: { width: 16 },
});
