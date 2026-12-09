import { useEffect, useRef, useState } from 'react';

import {
  UbActionSheet,
  UbButton,
  UbField,
  UbFormBody,
  UbFormTitle,
  UbPillTabs,
  UbScreen,
  UbSelectField,
  UbSheetOption,
  UbToggleRow,
} from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { taxRateLabel } from '../../../utils/taxRateLabel';
import { useBusinessNav } from '../../business/navigation';
import { newKey } from '../../sales/api/salesService';
import { listTaxRates, listUnits } from '../api/itemService';
import { saveItem, selectItems } from '../redux/itemsSlice';
import type { ItemFormValues, TaxRate, Unit } from '../types';

const PRICE = /^\d{0,10}(\.\d{0,2})?$/;
const QTY = /^\d{0,10}(\.\d{0,3})?$/;

/**
 * New item / Edit item, the web's `ItemFormDrawer` on a phone: the same
 * fields in the same order (Item name, Type, Unit, Selling price, GST rate,
 * Selling price includes GST, Purchase price, Track stock, Opening quantity
 * on create, Reorder point), the same messages, and the same save — POST
 * with an idempotency key, or PATCH with the version it was opened at.
 */
export function ItemFormScreen({
  id,
}: Readonly<{ id?: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const { item } = useAppSelector(selectItems);
  const editing = id && item?.id === id ? item : null;
  const [v, setV] = useState<ItemFormValues>(() => ({
    name: editing?.name ?? '',
    itemType: editing?.itemType ?? 'goods',
    unitId: editing?.unit.id ?? '',
    sellingPrice: editing ? String(Number(editing.sellingPrice)) : '',
    purchasePrice: editing?.purchasePrice
      ? String(Number(editing.purchasePrice))
      : '',
    taxCode: editing?.taxCode ?? '',
    taxInclusiveSelling: editing?.taxInclusiveSelling ?? false,
    trackStock: editing?.trackStock ?? true,
    reorderPoint: editing?.reorderPoint
      ? String(Number(editing.reorderPoint))
      : '',
    openingQty: '',
  }));
  const [units, setUnits] = useState<Unit[]>([]);
  const [rates, setRates] = useState<TaxRate[]>([]);
  const [sheet, setSheet] = useState<'unit' | 'tax' | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);
  const key = useRef(newKey());

  useEffect(() => {
    listUnits()
      .then(u => {
        setUnits(u);
        setV(s =>
          s.unitId
            ? s
            : {
                ...s,
                unitId: u.find(x => x.code === 'NOS')?.id ?? u[0]?.id ?? '',
              },
        );
      })
      .catch(() => undefined);
    listTaxRates()
      .then(setRates)
      .catch(() => undefined);
  }, []);

  const set = <K extends keyof ItemFormValues>(
    k: K,
    value: ItemFormValues[K],
  ) => {
    setV(s => ({ ...s, [k]: value }));
    setErrors(e => ({ ...e, [k]: undefined }));
  };
  const unit = units.find(u => u.id === v.unitId);
  const rate = rates.find(r => r.code === v.taxCode);
  const goods = v.itemType === 'goods';

  const save = async (): Promise<void> => {
    const next: Record<string, string> = {};
    if (!v.name.trim()) next.name = t('items.form.name.required');
    if (!v.unitId) next.unitId = t('items.form.unit.required');
    if (!v.taxCode) next.taxCode = t('items.form.tax.required');
    if (Object.keys(next).length) return setErrors(next);
    setSaving(true);
    const result = await dispatch(
      saveItem({
        id: editing?.id ?? null,
        values: v,
        version: editing?.version ?? 1,
        key: key.current,
      }),
    );
    setSaving(false);
    if (saveItem.fulfilled.match(result)) {
      dispatch(
        snackbarShown({
          message: t('items.form.saved', { sku: result.payload.sku }),
        }),
      );
      if (editing) nav.pop();
      else nav.replace({ name: 'item', id: result.payload.id });
      return;
    }
    if (result.payload?.code === 'stale_version')
      return setErrors({ name: t('items.form.stale.body') });
    const fields = result.payload?.details as
      | Record<string, string[]>
      | undefined;
    setErrors({
      name:
        fields?.name?.[0] ??
        (fields
          ? undefined
          : result.payload?.status === 0
          ? t('common.network.offline')
          : result.payload?.message ?? t('app.common.errorBody')),
      sellingPrice: fields?.selling_price?.[0],
      purchasePrice: fields?.purchase_price?.[0],
      unitId: fields?.unit_id?.[0],
      taxCode: fields?.tax_code?.[0],
      openingQty: (fields?.opening_stock ?? fields?.['opening_stock.qty'])?.[0],
      reorderPoint: fields?.reorder_point?.[0],
    });
  };

  return (
    <UbScreen
      testID="screen-item-form"
      kind="form"
      back={{
        label: t('moneybook.common.close'),
        onPress: nav.pop,
        close: true,
        testID: 'item-form-close',
      }}
    >
      <UbFormBody
        footer={
          <UbButton
            testID="item-form-save"
            fullWidth
            busy={saving}
            onPress={() => void save()}
          >
            {t(saving ? 'items.form.saving' : 'items.form.save')}
          </UbButton>
        }
      >
        <UbFormTitle
          title={t(editing ? 'items.form.title.edit' : 'items.form.title.new')}
        />
        <UbField
          testID="item-form-name"
          label={t('items.form.name.label')}
          placeholder={t('items.form.name.placeholder')}
          value={v.name}
          onChangeText={x => set('name', x)}
          error={errors.name}
          autoFocus={!editing}
          maxLength={120}
        />
        <UbPillTabs<'goods' | 'service'>
          testID="item-form-type"
          tabs={[
            { value: 'goods', label: t('items.form.type.goods') },
            { value: 'service', label: t('items.form.type.service') },
          ]}
          value={v.itemType}
          onChange={x => set('itemType', x)}
        />
        <UbSelectField
          testID="item-form-unit"
          label={t('items.form.unit.label')}
          value={unit ? `${unit.code} — ${unit.name}` : undefined}
          placeholder={t('items.form.unit.placeholder')}
          error={errors.unitId}
          onPress={() => setSheet('unit')}
        />
        <UbField
          testID="item-form-selling"
          label={t('items.form.sellingPrice.label')}
          placeholder={t('items.form.price.placeholder')}
          prefix="₹"
          value={v.sellingPrice}
          onChangeText={x => PRICE.test(x) && set('sellingPrice', x)}
          error={errors.sellingPrice}
          keyboardType="decimal-pad"
        />
        <UbSelectField
          testID="item-form-tax"
          label={t('items.form.tax.label')}
          value={rate ? taxRateLabel(rate, t) : undefined}
          placeholder={t('items.form.tax.required')}
          error={errors.taxCode}
          onPress={() => setSheet('tax')}
        />
        <UbToggleRow
          testID="item-form-inclusive"
          label={t('items.form.taxInclusive.label')}
          value={v.taxInclusiveSelling}
          onChange={x => set('taxInclusiveSelling', x)}
        />
        <UbField
          testID="item-form-purchase"
          label={t('items.form.purchasePrice.label')}
          hint={t('items.form.purchasePrice.hint')}
          placeholder={t('items.form.price.placeholder')}
          prefix="₹"
          value={v.purchasePrice}
          onChangeText={x => PRICE.test(x) && set('purchasePrice', x)}
          error={errors.purchasePrice}
          keyboardType="decimal-pad"
        />
        {goods ? (
          <UbToggleRow
            testID="item-form-track"
            label={t('items.form.trackStock.label')}
            hint={t('items.form.trackStock.hint')}
            value={v.trackStock}
            onChange={x => set('trackStock', x)}
          />
        ) : null}
        {goods && v.trackStock && !editing ? (
          <UbField
            testID="item-form-opening"
            label={t('items.form.opening.qty')}
            placeholder={t('items.form.qty.placeholder')}
            value={v.openingQty}
            onChangeText={x => QTY.test(x) && set('openingQty', x)}
            error={errors.openingQty}
            keyboardType="decimal-pad"
          />
        ) : null}
        {goods && v.trackStock ? (
          <UbField
            testID="item-form-reorder"
            label={t('items.form.reorderPoint.label')}
            hint={t('items.form.reorderPoint.hint')}
            placeholder={t('items.form.qty.placeholder')}
            value={v.reorderPoint}
            onChangeText={x => QTY.test(x) && set('reorderPoint', x)}
            error={errors.reorderPoint}
            keyboardType="decimal-pad"
          />
        ) : null}
      </UbFormBody>
      <UbActionSheet
        open={sheet === 'unit'}
        onClose={() => setSheet(null)}
        title={t('items.form.unit.label')}
        closeLabel={t('moneybook.common.close')}
      >
        {units.map(u => (
          <UbSheetOption
            key={u.id}
            testID={`item-form-unit-${u.code}`}
            label={`${u.code} — ${u.name}`}
            selected={u.id === v.unitId}
            onPress={() => {
              set('unitId', u.id);
              setSheet(null);
            }}
          />
        ))}
      </UbActionSheet>
      <UbActionSheet
        open={sheet === 'tax'}
        onClose={() => setSheet(null)}
        title={t('items.form.tax.label')}
        closeLabel={t('moneybook.common.close')}
      >
        {rates.map(r => (
          <UbSheetOption
            key={r.code}
            testID={`item-form-tax-${r.code}`}
            label={taxRateLabel(r, t)}
            selected={r.code === v.taxCode}
            onPress={() => {
              set('taxCode', r.code);
              setSheet(null);
            }}
          />
        ))}
      </UbActionSheet>
    </UbScreen>
  );
}
