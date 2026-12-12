import { canPrint } from '../../native/media';
import { PrintLabelsScreen } from '../items/screens/PrintLabelsScreen';
import { StyleSheet, View } from 'react-native';

import { UbListRow, UbSection, type IconName } from '../../design-system';
import { useTranslation } from '../../i18n/useTranslation';
import { FlowListScreen } from '../flows/screens/FlowListScreen';
import { FlowScreen } from '../flows/screens/FlowScreen';
import { useAppSelector } from '../../store/hooks';
import { PurchaseScreen } from '../purchases/screens/PurchaseScreen';
import { PurchasesScreen } from '../purchases/screens/PurchasesScreen';
import { LowStockScreen } from '../stock/screens/LowStockScreen';
import { MoveStockScreen } from '../stock/screens/MoveStockScreen';
import { PriceListScreen } from '../stock/screens/PriceListScreen';
import { MastersScreen } from '../items/screens/MastersScreen';
import { TagsScreen } from '../parties/screens/TagsScreen';
import { PartsFitScreen } from '../sales/screens/PartsFitScreen';
import { PriceListsScreen } from '../stock/screens/PriceListsScreen';
import { StockCountScreen } from '../stock/screens/StockCountScreen';
import { StockSummaryScreen } from '../stock/screens/StockSummaryScreen';
import { PaymentScreen } from '../payments/screens/PaymentScreen';
import { PaymentsScreen } from '../payments/screens/PaymentsScreen';
import { DataScreen } from '../settings/screens/DataScreen';
import { BusinessDaysScreen } from '../settings/screens/BusinessDaysScreen';
import { MyProfileScreen } from '../settings/screens/MyProfileScreen';
import { BusinessProfileScreen } from '../settings/screens/BusinessProfileScreen';
import { ShopFeaturesScreen } from '../settings/screens/ShopFeaturesScreen';
import { DevicesScreen } from '../settings/screens/DevicesScreen';
import { ActivityScreen } from '../settings/screens/ActivityScreen';
import { BrandingScreen } from '../settings/screens/BrandingScreen';
import { MessagesScreen } from '../settings/screens/MessagesScreen';
import { RatesScreen } from '../stock/screens/RatesScreen';
import { CustomOrdersScreen } from '../jewel/screens/CustomOrdersScreen';
import { OldGoldScreen } from '../jewel/screens/OldGoldScreen';
import { PhoneOrdersScreen } from '../sales/screens/PhoneOrdersScreen';
import { SiteScreen, SitesScreen } from '../sales/screens/SitesScreen';
import { RepairsScreen } from '../sales/screens/RepairsScreen';
import { CafeOrdersScreen } from '../sales/screens/CafeOrdersScreen';
import { SchemesScreen } from '../sales/screens/SchemesScreen';
import { VehicleScreen, VehiclesScreen } from '../sales/screens/VehiclesScreen';
import { ExpiryScreen } from '../stock/screens/ExpiryScreen';
import { ShortBookScreen } from '../stock/screens/ShortBookScreen';
import { FindImeiScreen } from '../stock/screens/FindImeiScreen';
import { PlanScreen } from '../settings/screens/PlanScreen';
import { AgingScreen } from '../aging/screens/AgingScreen';
import { DayBookScreen } from '../reports/screens/DayBookScreen';
import { RegisterScreen } from '../reports/screens/RegisterScreen';
import { ProfitScreen } from '../reports/screens/ProfitScreen';
import { GstScreen } from '../reports/screens/GstScreen';
import { ReportsScreen } from '../reports/screens/ReportsScreen';
import { StatementScreen } from '../statement/screens/StatementScreen';
import { TeamScreen } from '../team/screens/TeamScreen';
import { CashbookScreen } from '../cashbook/screens/CashbookScreen';
import { ExpenseFormScreen } from '../expenses/screens/ExpenseFormScreen';
import { ExpenseScreen } from '../expenses/screens/ExpenseScreen';
import { ExpensesScreen } from '../expenses/screens/ExpensesScreen';
import { ItemFormScreen } from '../items/screens/ItemFormScreen';
import { ItemScreen } from '../items/screens/ItemScreen';
import { ItemsScreen } from '../items/screens/ItemsScreen';
import { StockAdjustScreen } from '../items/screens/StockAdjustScreen';
import { MoreScreen } from '../moneybook/screens/MoreScreen';
import { PartiesScreen } from '../parties/screens/PartiesScreen';
import { PartyFormScreen } from '../parties/screens/PartyFormScreen';
import { PartyEntryScreen } from '../parties/screens/PartyEntryScreen';
import { PartyScreen } from '../parties/screens/PartyScreen';
import { BillPayScreen } from '../sales/screens/BillPayScreen';
import { BillScreen } from '../sales/screens/BillScreen';
import { NewBillScreen } from '../sales/screens/NewBillScreen';
import { SalesScreen } from '../sales/screens/SalesScreen';

import { BusinessTabs } from './components/BusinessTabs';
import { BusinessNavProvider, useBusinessNav, type BusinessRoute } from './navigation';
import { HomeScreen } from './screens/HomeScreen';
import { NewPurchaseScreen } from '../purchases/screens/NewPurchaseScreen';
import { ScheduleHScreen } from '../reports/screens/ScheduleHScreen';
import { ExchangeScreen } from '../sales/screens/ExchangeScreen';
import { NotificationsScreen } from '../notifications/screens/NotificationsScreen';
import { WebPartScreen } from './screens/WebPartScreen';
import { usePathOpener } from './usePathOpener';
import { usePermissions } from '../../hooks/usePermissions';

/** Each More row's permission, as dev's Shop nav (`shop/app.ts`) gives it; account rows follow their own rules. */
const MORE_PERMISSION: Readonly<Record<string, string>> = {
  'custom-orders': 'sales.invoice.read', sites: 'sales.invoice.read', 'phone-orders': 'sales.invoice.read',
  'open-orders': 'sales.invoice.read', schemes: 'sales.invoice.read', vehicles: 'sales.invoice.read',
  repairs: 'sales.invoice.read', 'old-gold': 'sales.invoice.read', estimates: 'sales.estimate.read',
  'sales-orders': 'sales.estimate.read', challans: 'sales.invoice.read', 'credit-notes': 'sales.invoice.read',
  suppliers: 'parties.party.read', purchases: 'purchases.bill.read', 'purchase-orders': 'purchases.bill.read',
  'debit-notes': 'purchases.bill.read', expenses: 'expenses.expense.read', cashbook: 'expenses.expense.read',
  reports: 'reports.basic.read', rates: 'inventory.item.read', expiry: 'inventory.stock.read',
  'short-book': 'inventory.item.read', 'find-imei': 'inventory.stock.read', 'stock-summary': 'inventory.stock.read',
  'low-stock': 'inventory.stock.read', 'price-lists': 'inventory.item.read', 'move-stock': 'inventory.stock.adjust',
  'stock-count': 'inventory.stock.read', 'print-labels': 'inventory.item.read', payments: 'payments.payment.read',
};

/** The web's live menu, on the phone's More: the parts with no tab of their own. */
function BusinessParts(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  // B2 — rows the server's features turn on; screens never read the kind of business.
  const features = useAppSelector((s) => s.auth.session?.business?.features ?? []);
  const orders = features.includes('orders');
  // Dev's settingsLinks: Data is the owner's alone.
  const myRole = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.role);
  // Dev's settings access: staff do not open the business pages.
  const canViewSettings = myRole !== 'staff';
  const owner = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.role === 'owner');
  const { can } = usePermissions();
  type Row = { id: string; title: string; icon: IconName; go: BusinessRoute; show?: boolean };
  // Dev's Shop sections, in its order, so a row sits where the website puts it.
  const sections: { head: string; rows: Row[] }[] = [
    {
      head: 'nav.section.sales',
      rows: [
        // Dev's nav: a jeweller's made-to-order pieces, with the karigars below them.
        { id: 'custom-orders', title: t('nav.customOrders'), icon: 'star', go: { name: 'customOrders' }, show: features.includes('jewellery') },
        { id: 'sites', title: t('nav.sites'), icon: 'route', go: { name: 'sites' }, show: features.includes('sites') },
        { id: 'phone-orders', title: t('nav.phoneOrders'), icon: 'phone', go: { name: 'phoneOrders' }, show: features.includes('phone_orders') },
        { id: 'open-orders', title: t('nav.openOrders'), icon: 'bill', go: { name: 'cafeOrders' }, show: features.includes('cafe_orders') },
        { id: 'schemes', title: t('nav.schemes'), icon: 'star', go: { name: 'schemes' }, show: features.includes('schemes') },
        { id: 'vehicles', title: t('nav.vehicles'), icon: 'truck', go: { name: 'vehicles' }, show: features.includes('part_numbers') },
        { id: 'repairs', title: t('nav.repairs'), icon: 'wrench', go: { name: 'repairs' }, show: features.includes('serials') },
        { id: 'old-gold', title: t('nav.oldGold'), icon: 'star', go: { name: 'oldGold' }, show: features.includes('jewellery') },
        { id: 'estimates', title: t('nav.estimates'), icon: 'bill', go: { name: 'flows', kind: 'estimate' } },
        { id: 'sales-orders', title: t('nav.salesOrders'), icon: 'bill', go: { name: 'flows', kind: 'sales_order' }, show: orders },
        { id: 'challans', title: t('nav.challans'), icon: 'truck', go: { name: 'flows', kind: 'delivery_challan' }, show: orders },
        { id: 'credit-notes', title: t('nav.creditNotes'), icon: 'bill', go: { name: 'flows', kind: 'credit_note' } },
      ],
    },
    {
      head: 'nav.section.purchases',
      rows: [
        { id: 'suppliers', title: t('nav.suppliers'), icon: 'users', go: { name: 'suppliers' } },
        { id: 'purchases', title: t('nav.purchases'), icon: 'truck', go: { name: 'purchases', kind: 'purchase_bill' } },
        { id: 'purchase-orders', title: t('nav.purchaseOrders'), icon: 'truck', go: { name: 'purchases', kind: 'purchase_order' }, show: orders },
        { id: 'debit-notes', title: t('nav.debitNotes'), icon: 'truck', go: { name: 'purchases', kind: 'debit_note' } },
        { id: 'expenses', title: t('expenses.title'), icon: 'cash', go: { name: 'expenses' } },
      ],
    },
    {
      head: 'nav.section.stock',
      rows: [
        // Dev's nav: a jeweller's rate per gram, first in Items & stock, only with the `rates` feature.
        { id: 'rates', title: t('nav.rates'), icon: 'chart', go: { name: 'rates' }, show: features.includes('rates') },
        // Dev's nav: a medical store's batches by expiry, only with `batches`.
        { id: 'expiry', title: t('nav.expiry'), icon: 'box', go: { name: 'expiry' }, show: features.includes('batches') },
        { id: 'short-book', title: t('nav.shortBook'), icon: 'bill', go: { name: 'shortBook' }, show: features.includes('batches') },
        { id: 'find-imei', title: t('nav.findImei'), icon: 'search', go: { name: 'findImei' }, show: features.includes('serials') },
        { id: 'stock-summary', title: t('nav.stockSummary'), icon: 'box', go: { name: 'stockSummary' } },
        { id: 'low-stock', title: t('nav.lowStock'), icon: 'box', go: { name: 'lowStock' } },
        { id: 'price-lists', title: t('nav.priceLists'), icon: 'bill', go: { name: 'priceLists' } },
        { id: 'move-stock', title: t('nav.stockTransfer'), icon: 'truck', go: { name: 'moveStock' } },
        { id: 'stock-count', title: t('nav.stockCount'), icon: 'box', go: { name: 'stockCount' } },
        // Android's own print service (any printer the phone knows, or Save as PDF).
        { id: 'print-labels', title: t('nav.printLabels'), icon: 'bill', go: canPrint() ? { name: 'printLabels' } : { name: 'web', path: '/items/labels', part: t('nav.printLabels') } },
      ],
    },
    {
      head: 'nav.section.money',
      rows: [
        { id: 'payments', title: t('nav.payments'), icon: 'cash', go: { name: 'payments' } },
        { id: 'cashbook', title: t('cashbook.title'), icon: 'book', go: { name: 'cashbook' } },
      ],
    },
    { head: 'nav.section.insight', rows: [{ id: 'reports', title: t('nav.reports'), icon: 'chart', go: { name: 'reports' } }] },
    {
      head: 'nav.section.account',
      rows: [
        { id: 'me', title: t('settings.me.title'), icon: 'users', go: { name: 'myProfile' } },
        { id: 'profile', title: t('settings.profile.title'), icon: 'shield', go: { name: 'businessProfile' } },
        { id: 'branding', title: t('branding.title'), icon: 'star', go: { name: 'branding' }, show: canViewSettings },
        // Dev's settings links: only a kind whose features add messages of their own.
        { id: 'messages', title: t('settings.messages.title'), icon: 'bell', go: { name: 'messages' }, show: canViewSettings && features.includes('jewellery') },
        { id: 'shop-features', title: t('settings.shop.title'), icon: 'apps', go: { name: 'shopFeatures' } },
        { id: 'team', title: t('nav.team'), icon: 'users', go: { name: 'team' } },
        { id: 'business-days', title: t('calendar.page.title'), icon: 'today', go: { name: 'businessDays' }, show: canViewSettings },
        { id: 'devices', title: t('sessions.nav'), icon: 'phone', go: { name: 'devices' } },
        { id: 'activity', title: t('audit.title'), icon: 'today', go: { name: 'activity' } },
        { id: 'plan', title: t('plan.card.title'), icon: 'star', go: { name: 'plan' } },
        { id: 'data', title: t('data.title'), icon: 'box', go: { name: 'data' }, show: owner },
      ],
    },
  ];
  return (
    <View style={partStyles.sections}>
      {sections.map((sec) => {
        // Dev's nav hides a part the role may not read (each entry's `permission`), Move stock included.
        const rows = sec.rows.filter((r) => r.show !== false && (!MORE_PERMISSION[r.id] || can(MORE_PERMISSION[r.id])));
        if (!rows.length) return null;
        return (
          <UbSection key={sec.head} head={t(sec.head)}>
            <View>
              {rows.map((r, i) => (
                <UbListRow key={r.id} testID={`more-${r.id}`} title={r.title} icon={r.icon} chevron first={i === 0} last={i === rows.length - 1} onPress={() => nav.push(r.go)} />
              ))}
            </View>
          </UbSection>
        );
      })}
    </View>
  );
}

const partStyles = StyleSheet.create({ sections: { gap: 4 } });

/** The screen on top: the last pushed one, else the current tab. */
function Current(): React.JSX.Element {
  const { tab, stack, pop } = useBusinessNav();
  const openPath = usePathOpener();
  const top = stack[stack.length - 1];
  if (top?.name === 'party') return <PartyScreen key={top.id} id={top.id} />;
  if (top?.name === 'partyEntry') return <PartyEntryScreen key={top.id} id={top.id} partyName={top.partyName} out={top.out} />;
  if (top?.name === 'suppliers') return <PartiesScreen type="supplier" onBack={pop} />;
  if (top?.name === 'bill') return <BillScreen key={top.id} id={top.id} />;
  if (top?.name === 'newBill') return <NewBillScreen key={`${top.docKind ?? 'bill'}-${top.editId ?? top.order?.id ?? top.partyId ?? 'walk-in'}`} docKind={top.docKind} editId={top.editId} partyId={top.partyId} partyName={top.partyName} order={top.order} siteId={top.siteId} vehicle={top.vehicle} />;
  if (top?.name === 'billPay') return <BillPayScreen key={top.id} id={top.id} />;
  if (top?.name === 'partyForm') return <PartyFormScreen key={top.id ?? 'new'} id={top.id} isSupplier={top.isSupplier} />;
  if (top?.name === 'flows') return <FlowListScreen key={top.kind} kind={top.kind} />;
  if (top?.name === 'flow') return <FlowScreen key={top.id} kind={top.kind} id={top.id} />;
  if (top?.name === 'newPurchase') return <NewPurchaseScreen key={top.kind} kind={top.kind} />;
  if (top?.name === 'purchases') return <PurchasesScreen key={top.kind} kind={top.kind} />;
  if (top?.name === 'purchase') return <PurchaseScreen key={top.id} kind={top.kind} id={top.id} returnGoods={top.returnGoods} />;
  if (top?.name === 'stockSummary') return <StockSummaryScreen />;
  if (top?.name === 'priceLists') return <PriceListsScreen />;
  if (top?.name === 'masters') return <MastersScreen />;
  if (top?.name === 'tags') return <TagsScreen />;
  if (top?.name === 'partsFit') return <PartsFitScreen fits={top.fits} />;
  if (top?.name === 'printLabels') return <PrintLabelsScreen />;
  if (top?.name === 'priceList') return <PriceListScreen key={top.id} id={top.id} />;
  if (top?.name === 'moveStock') return <MoveStockScreen />;
  if (top?.name === 'stockCount') return <StockCountScreen />;
  if (top?.name === 'lowStock') return <LowStockScreen />;
  if (top?.name === 'payments') return <PaymentsScreen />;
  if (top?.name === 'payment') return <PaymentScreen key={top.id} id={top.id} />;
  if (top?.name === 'data') return <DataScreen />;
  if (top?.name === 'myProfile') return <MyProfileScreen onBack={pop} />;
  if (top?.name === 'businessProfile') return <BusinessProfileScreen />;
  if (top?.name === 'shopFeatures') return <ShopFeaturesScreen />;
  if (top?.name === 'devices') return <DevicesScreen />;
  if (top?.name === 'businessDays') return <BusinessDaysScreen />;
  if (top?.name === 'activity') return <ActivityScreen />;
  if (top?.name === 'plan') return <PlanScreen />;
  if (top?.name === 'branding') return <BrandingScreen />;
  if (top?.name === 'messages') return <MessagesScreen />;
  if (top?.name === 'rates') return <RatesScreen />;
  if (top?.name === 'customOrders') return <CustomOrdersScreen />;
  if (top?.name === 'oldGold') return <OldGoldScreen />;
  if (top?.name === 'phoneOrders') return <PhoneOrdersScreen />;
  if (top?.name === 'sites') return <SitesScreen />;
  if (top?.name === 'repairs') return <RepairsScreen />;
  if (top?.name === 'cafeOrders') return <CafeOrdersScreen />;
  if (top?.name === 'schemes') return <SchemesScreen />;
  if (top?.name === 'vehicles') return <VehiclesScreen />;
  if (top?.name === 'expiry') return <ExpiryScreen />;
  if (top?.name === 'shortBook') return <ShortBookScreen />;
  if (top?.name === 'findImei') return <FindImeiScreen />;
  if (top?.name === 'vehicle') return <VehicleScreen key={top.number} number={top.number} />;
  if (top?.name === 'site') return <SiteScreen key={top.id} id={top.id} />;
  if (top?.name === 'reports') return <ReportsScreen />;
  if (top?.name === 'register') return <RegisterScreen key={top.book} book={top.book} />;
  if (top?.name === 'gst') return <GstScreen />;
  if (top?.name === 'notifications') return <NotificationsScreen onBack={pop} onOpen={openPath} />;
  if (top?.name === 'exchange') return <ExchangeScreen key={top.id} id={top.id} />;
  if (top?.name === 'scheduleH') return <ScheduleHScreen />;
  if (top?.name === 'profit') return <ProfitScreen />;
  if (top?.name === 'dayBook') return <DayBookScreen />;
  if (top?.name === 'aging') return <AgingScreen key={top.kind ?? 'receivable'} kind={top.kind} />;
  if (top?.name === 'statement') return <StatementScreen key={top.id} id={top.id} />;
  if (top?.name === 'team') return <TeamScreen />;
  if (top?.name === 'cashbook') return <CashbookScreen />;
  if (top?.name === 'expenses') return <ExpensesScreen />;
  if (top?.name === 'expense') return <ExpenseScreen key={top.id} id={top.id} />;
  if (top?.name === 'expenseForm') return <ExpenseFormScreen key={top.amount ?? 'new'} amount={top.amount} />;
  if (top?.name === 'item') return <ItemScreen key={top.id} id={top.id} />;
  if (top?.name === 'itemForm') return <ItemFormScreen key={top.id ?? 'new'} id={top.id} />;
  if (top?.name === 'stockAdjust') return <StockAdjustScreen key={top.id} id={top.id} />;
  if (top) return <WebPartScreen key={top.path} part={top.part} path={top.path} onBack={pop} />;
  if (tab === 'sales') return <SalesScreen />;
  if (tab === 'items') return <ItemsScreen />;
  if (tab === 'parties') return <PartiesScreen type="customer" />;
  if (tab === 'more') return <MoreScreen footer={<BusinessTabs />} parts={<BusinessParts />} />;
  return <HomeScreen />;
}

/**
 * The Business app: Home first, with the canvas's five tabs. Sales, Items and
 * Parties used to say honestly that they open on the website until each is built here.
 */
export function BusinessApp(): React.JSX.Element {
  return (
    <BusinessNavProvider>
      <Current />
    </BusinessNavProvider>
  );
}
