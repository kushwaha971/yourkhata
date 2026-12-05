import { View } from 'react-native';

import { UbListRow } from '../../design-system';
import { useTranslation } from '../../i18n/useTranslation';
import { FlowListScreen } from '../flows/screens/FlowListScreen';
import { FlowScreen } from '../flows/screens/FlowScreen';
import { useAppSelector } from '../../store/hooks';
import { PurchaseScreen } from '../purchases/screens/PurchaseScreen';
import { PurchasesScreen } from '../purchases/screens/PurchasesScreen';
import { LowStockScreen } from '../stock/screens/LowStockScreen';
import { StockSummaryScreen } from '../stock/screens/StockSummaryScreen';
import { PaymentScreen } from '../payments/screens/PaymentScreen';
import { PaymentsScreen } from '../payments/screens/PaymentsScreen';
import { BusinessProfileScreen } from '../settings/screens/BusinessProfileScreen';
import { ShopFeaturesScreen } from '../settings/screens/ShopFeaturesScreen';
import { DevicesScreen } from '../settings/screens/DevicesScreen';
import { ActivityScreen } from '../settings/screens/ActivityScreen';
import { PlanScreen } from '../settings/screens/PlanScreen';
import { AgingScreen } from '../aging/screens/AgingScreen';
import { DayBookScreen } from '../reports/screens/DayBookScreen';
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
import { BusinessNavProvider, useBusinessNav } from './navigation';
import { HomeScreen } from './screens/HomeScreen';
import { WebPartScreen } from './screens/WebPartScreen';

/** The web's live menu, on the phone's More: the parts with no tab of their own. */
function BusinessParts(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  // B2 — rows the server's features turn on; screens never read the kind of business.
  const features = useAppSelector((s) => s.auth.session?.business?.features ?? []);
  const orders = features.includes('orders');
  return (
    <View>
      <UbListRow testID="more-estimates" title={t('nav.estimates')} icon="bill" first chevron onPress={() => nav.push({ name: 'flows', kind: 'estimate' })} />
      {orders ? <UbListRow testID="more-sales-orders" title={t('nav.salesOrders')} icon="bill" chevron onPress={() => nav.push({ name: 'flows', kind: 'sales_order' })} /> : null}
      {orders ? <UbListRow testID="more-challans" title={t('nav.challans')} icon="truck" chevron onPress={() => nav.push({ name: 'flows', kind: 'delivery_challan' })} /> : null}
      <UbListRow testID="more-credit-notes" title={t('nav.creditNotes')} icon="bill" chevron onPress={() => nav.push({ name: 'flows', kind: 'credit_note' })} />
      <UbListRow testID="more-purchases" title={t('nav.purchases')} icon="truck" chevron onPress={() => nav.push({ name: 'purchases', kind: 'purchase_bill' })} />
      {orders ? <UbListRow testID="more-purchase-orders" title={t('nav.purchaseOrders')} icon="truck" chevron onPress={() => nav.push({ name: 'purchases', kind: 'purchase_order' })} /> : null}
      <UbListRow testID="more-debit-notes" title={t('nav.debitNotes')} icon="truck" chevron onPress={() => nav.push({ name: 'purchases', kind: 'debit_note' })} />
      <UbListRow testID="more-stock-summary" title={t('nav.stockSummary')} icon="box" chevron onPress={() => nav.push({ name: 'stockSummary' })} />
      <UbListRow testID="more-low-stock" title={t('nav.lowStock')} icon="box" chevron onPress={() => nav.push({ name: 'lowStock' })} />
      <UbListRow testID="more-expenses" title={t('expenses.title')} icon="cash" chevron onPress={() => nav.push({ name: 'expenses' })} />
      <UbListRow testID="more-payments" title={t('nav.payments')} icon="cash" chevron onPress={() => nav.push({ name: 'payments' })} />
      <UbListRow testID="more-cashbook" title={t('cashbook.title')} icon="book" chevron onPress={() => nav.push({ name: 'cashbook' })} />
      <UbListRow testID="more-reports" title={t('nav.reports')} icon="chart" chevron onPress={() => nav.push({ name: 'reports' })} />
      <UbListRow testID="more-profile" title={t('settings.profile.title')} icon="shield" chevron onPress={() => nav.push({ name: 'businessProfile' })} />
      <UbListRow testID="more-shop-features" title={t('settings.shop.title')} icon="apps" chevron onPress={() => nav.push({ name: 'shopFeatures' })} />
      <UbListRow testID="more-team" title={t('nav.team')} icon="users" chevron onPress={() => nav.push({ name: 'team' })} />
      <UbListRow testID="more-devices" title={t('sessions.nav')} icon="phone" chevron onPress={() => nav.push({ name: 'devices' })} />
      <UbListRow testID="more-activity" title={t('audit.title')} icon="today" chevron onPress={() => nav.push({ name: 'activity' })} />
      <UbListRow testID="more-plan" title={t('plan.card.title')} icon="star" last chevron onPress={() => nav.push({ name: 'plan' })} />
    </View>
  );
}

/** The screen on top: the last pushed one, else the current tab. */
function Current(): React.JSX.Element {
  const { tab, stack, pop } = useBusinessNav();
  const top = stack[stack.length - 1];
  if (top?.name === 'party') return <PartyScreen key={top.id} id={top.id} />;
  if (top?.name === 'partyEntry') return <PartyEntryScreen key={top.id} id={top.id} />;
  if (top?.name === 'bill') return <BillScreen key={top.id} id={top.id} />;
  if (top?.name === 'newBill') return <NewBillScreen key={top.partyId ?? 'walk-in'} partyId={top.partyId} partyName={top.partyName} />;
  if (top?.name === 'billPay') return <BillPayScreen key={top.id} id={top.id} />;
  if (top?.name === 'partyForm') return <PartyFormScreen key={top.id ?? 'new'} id={top.id} isSupplier={top.isSupplier} />;
  if (top?.name === 'flows') return <FlowListScreen key={top.kind} kind={top.kind} />;
  if (top?.name === 'flow') return <FlowScreen key={top.id} kind={top.kind} id={top.id} />;
  if (top?.name === 'purchases') return <PurchasesScreen key={top.kind} kind={top.kind} />;
  if (top?.name === 'purchase') return <PurchaseScreen key={top.id} kind={top.kind} id={top.id} />;
  if (top?.name === 'stockSummary') return <StockSummaryScreen />;
  if (top?.name === 'lowStock') return <LowStockScreen />;
  if (top?.name === 'payments') return <PaymentsScreen />;
  if (top?.name === 'payment') return <PaymentScreen key={top.id} id={top.id} />;
  if (top?.name === 'businessProfile') return <BusinessProfileScreen />;
  if (top?.name === 'shopFeatures') return <ShopFeaturesScreen />;
  if (top?.name === 'devices') return <DevicesScreen />;
  if (top?.name === 'activity') return <ActivityScreen />;
  if (top?.name === 'plan') return <PlanScreen />;
  if (top?.name === 'reports') return <ReportsScreen />;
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
  if (tab === 'parties') return <PartiesScreen />;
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
