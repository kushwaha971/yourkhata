import { useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, ScrollView, StyleSheet, View } from 'react-native';

import { UbActionSheet, UbButton, UbChips, UbField, UbListRow, UbSearchInput, UbText } from '../../../design-system';
import { toApiError } from '../../../api/client';
import type { TextInputRef } from '../../../design-system/UbField';
import { useTranslation } from '../../../i18n/useTranslation';
import { searchItems } from '../../sales/api/salesService';
import type { SellItem } from '../../sales/types';
import { makeLotTag, PURITIES, PURITY_SHORT, type KarigarLot, type TagValues } from '../api/jewelService';

const GRAMS = /^\d{0,5}(\.\d{0,3})?$/;
const MONEY = /^\d{0,8}(\.\d{0,2})?$/;
/** Server field → this sheet's field, so a refusal lands under what it is about (dev's TAG_FIELD). */
const FIELD: Readonly<Record<string, string>> = { tag_no: 'tagNo', purity: 'purity', gross_g: 'grossG', stone_g: 'stoneG', net_g: 'netG', making_value: 'makingValue', wastage_pct: 'wastagePct', huid: 'huid', item_id: 'item', labour_per_g: 'labour' };

/**
 * Dev's MakeTagDialog (G3c, design D6): a piece made from gold a karigar
 * brought back — the item it belongs to, the same tag details as adding a
 * jeweller's item, and the labour paid per gram. After each piece, make
 * another (the item, purity, making and labour stay) or close.
 */
export function MakeTagSheet({ lot, onClose, onMade }: Readonly<{ lot: KarigarLot | null; onClose: () => void; onMade: () => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const blank = (purity: string): TagValues => ({ tagNo: '', purity, grossG: '', stoneG: '', netG: '', makingType: 'pct', makingValue: '', wastagePct: '', huid: '' });
  const [tag, setTag] = useState<TagValues>(blank(lot?.purity ?? 'gold_22k'));
  const [item, setItem] = useState<SellItem | null>(null);
  const [labour, setLabour] = useState('');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<SellItem[]>([]);
  const [made, setMade] = useState<string[]>([]);
  const [between, setBetween] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // The keyboard's Next walks the fields, so each one scrolls up above the keyboard.
  const refs = useRef<Record<string, TextInputRef | null>>({});
  const next = (id: string) => ({ returnKeyType: 'next' as const, blurOnSubmit: false, onSubmitEditing: () => refs.current[id]?.focus() });
  const maxHeight = useMemo(() => Dimensions.get('window').height * 0.66, []);

  useEffect(() => {
    if (!lot) return;
    setTag(blank(lot.purity));
    setItem(null);
    setLabour('');
    setMade([]);
    setBetween(false);
    setErrors({});
  }, [lot?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!lot || item) return;
    const c = new AbortController();
    const timer = setTimeout(() => searchItems(q.trim(), c.signal).then((rows) => setFound(rows.slice(0, 5)), () => undefined), q ? 300 : 0);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [q, lot, item]);

  const set = (k: keyof TagValues, re?: RegExp) => (x: string) => {
    if (re && !re.test(x)) return;
    setTag((v) => ({ ...v, [k]: k === 'huid' || k === 'tagNo' ? x.toUpperCase() : x }));
    setErrors((e) => ({ ...e, [k]: '' }));
  };
  const save = async () => {
    if (!lot || busy) return;
    const local: Record<string, string> = {};
    if (!item) local.item = t('sales.karigar.chooseItem');
    if (!tag.grossG.trim()) local.grossG = t('items.form.tag.grossRequired');
    if (Object.keys(local).length) return setErrors(local);
    setBusy(true);
    try {
      await makeLotTag(lot.id, { item_id: item?.id ?? '', labour_per_g: labour, tag });
      setMade((m) => [...m, tag.tagNo.trim().toUpperCase()].filter(Boolean));
      setBetween(true);
      onMade();
    } catch (thrown) {
      const e = toApiError(thrown);
      const details = (e.details ?? {}) as Record<string, unknown>;
      const flat: Record<string, string> = {};
      for (const [k, v] of Object.entries(details)) {
        if (k === 'tag' && v && typeof v === 'object') for (const [kk, vv] of Object.entries(v)) flat[FIELD[kk] ?? kk] = String(Array.isArray(vv) ? vv[0] : vv);
        else flat[FIELD[k] ?? k] = String(Array.isArray(v) ? v[0] : v);
      }
      setErrors(Object.keys(flat).length ? flat : { form: e.status === 0 ? t('common.network.offline') : e.message || t('app.common.errorBody') });
    } finally {
      setBusy(false);
    }
  };

  const title = lot ? (between ? t('sales.karigar.tagsMade', { count: made.length }) : t('sales.karigar.makeTagTitle', { name: lot.karigar.name })) : '';
  return (
    <UbActionSheet open={!!lot} onClose={onClose} title={title} closeLabel={t('moneybook.common.close')}>
      {between ? (
        <View style={styles.body}>
          <UbText testID="tags-made" variant="body" tabular>{made.join(', ')}</UbText>
          <UbButton testID="make-another" fullWidth onPress={() => { setTag((v) => ({ ...v, tagNo: '', grossG: '', stoneG: '', netG: '', huid: '' })); setBetween(false); }}>
            {t('sales.karigar.makeAnother')}
          </UbButton>
          <UbButton testID="make-tag-close" variant="text" fullWidth onPress={onClose}>{t('moneybook.common.close')}</UbButton>
        </View>
      ) : (
        <ScrollView style={{ maxHeight }} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
          <UbText variant="fieldLabel" tone="ink2">{t('sales.karigar.item')}</UbText>
          {item ? (
            <UbListRow testID="make-tag-item" icon="box" title={item.name} first last chevron onPress={() => setItem(null)} />
          ) : (
            <>
              <UbSearchInput testID="make-tag-find" value={q} onChange={setQ} placeholder={t('sales.karigar.chooseItem')} clearLabel={t('moneybook.common.close')} />
              {found.map((row, i) => (
                <UbListRow key={row.id} testID="make-tag-option" icon="box" title={row.name} first={i === 0} last={i === found.length - 1} onPress={() => { setItem(row); setErrors((e) => ({ ...e, item: '' })); }} />
              ))}
              {errors.item ? <UbText variant="caption" tone="give">{errors.item}</UbText> : null}
            </>
          )}
          <UbText variant="sectionHead">{t('items.form.tag.title')}</UbText>
          <UbField testID="make-tag-no" ref={(r) => { refs.current.no = r; }} {...next('gross')} label={t('items.form.tag.no')} value={tag.tagNo} onChangeText={set('tagNo')} maxLength={20} autoCapitalize="characters" error={errors.tagNo || undefined} />
          <UbText variant="fieldLabel" tone="ink2">{t('items.form.tag.purity')}</UbText>
          <UbChips<string> testID="make-tag-purity" chips={PURITIES.map((p) => ({ value: p, label: PURITY_SHORT[p] ?? p }))} selected={tag.purity} onSelect={(p) => setTag((v) => ({ ...v, purity: p }))} />
          <UbField testID="make-tag-gross" ref={(r) => { refs.current.gross = r; }} {...next('stone')} label={`${t('items.form.tag.gross')} (g)`} value={tag.grossG} onChangeText={set('grossG', GRAMS)} keyboardType="decimal-pad" error={errors.grossG || undefined} />
          <UbField testID="make-tag-stone" ref={(r) => { refs.current.stone = r; }} {...next('net')} label={`${t('items.form.tag.stone')} (g)`} value={tag.stoneG} onChangeText={set('stoneG', GRAMS)} keyboardType="decimal-pad" error={errors.stoneG || undefined} />
          <UbField testID="make-tag-net" ref={(r) => { refs.current.net = r; }} {...next('making')} label={`${t('items.form.tag.net')} (g)`} value={tag.netG} onChangeText={set('netG', GRAMS)} keyboardType="decimal-pad" error={errors.netG || undefined} />
          <UbField testID="make-tag-making" ref={(r) => { refs.current.making = r; }} {...next('wastage')} label={t('items.form.tag.making')} prefix={tag.makingType === 'per_g' ? '₹' : undefined} value={tag.makingValue} onChangeText={set('makingValue', MONEY)} keyboardType="decimal-pad" error={errors.makingValue || undefined} />
          <UbChips<'pct' | 'per_g'> testID="make-tag-making-type" chips={[{ value: 'pct', label: '%' }, { value: 'per_g', label: t('items.form.tag.perGram') }]} selected={tag.makingType} onSelect={(m) => setTag((v) => ({ ...v, makingType: m }))} />
          <UbField testID="make-tag-wastage" ref={(r) => { refs.current.wastage = r; }} {...next('huid')} label={`${t('items.form.tag.wastage')} (%)`} value={tag.wastagePct} onChangeText={set('wastagePct', MONEY)} keyboardType="decimal-pad" error={errors.wastagePct || undefined} />
          <UbField testID="make-tag-huid" ref={(r) => { refs.current.huid = r; }} {...next('labour')} label={t('items.form.tag.huid')} hint={t('items.form.tag.huidHint')} value={tag.huid} onChangeText={set('huid')} maxLength={6} autoCapitalize="characters" error={errors.huid || undefined} />
          <UbField testID="make-tag-labour" ref={(r) => { refs.current.labour = r; }} returnKeyType="done" onSubmitEditing={() => void save()} label={`${t('sales.karigar.labour')} (₹/g)`} prefix="₹" value={labour} onChangeText={(x) => MONEY.test(x) && setLabour(x)} keyboardType="decimal-pad" error={errors.labour || undefined} />
          {errors.form ? <UbText testID="make-tag-error" variant="caption" tone="give">{errors.form}</UbText> : null}
          <UbButton testID="make-tag-save" fullWidth busy={busy} onPress={() => void save()}>{t('sales.karigar.makeTag')}</UbButton>
        </ScrollView>
      )}
    </UbActionSheet>
  );
}

const styles = StyleSheet.create({ body: { paddingVertical: 8, gap: 12 } });
