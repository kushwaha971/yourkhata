import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { ContactPickButton } from '../../../components/ContactPickButton';

import {
  UbActionSheet,
  UbBadge,
  UbButton,
  UbChips,
  UbEmptyState,
  UbField,
  UbListRow,
  UbScreen,
  UbSheetOption,
  UbSkeleton,
  UbText,
} from '../../../design-system';
import { usePermissions } from '../../../hooks/usePermissions';
import { toApiError } from '../../../api/client';
import { useTranslation, type TranslateFn } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { markReady } from '../../../utils/perf';
import { formatMobile } from '../../auth/view-model/authDisplay';
import { useBusinessNav } from '../../business/navigation';
import { newKey } from '../../sales/api/salesService';
import {
  addMember,
  changeRole,
  listMembers,
  listRoles,
  memberAction,
  type Member,
  type RoleOption,
} from '../api/teamService';

/** Dev's `roleLabel`: the server's label, then the tenant role, then `<module>.role.<x>`, else "Feature role". */
const roleLabel = (t: TranslateFn, code: string, labelId: string): string => {
  const ids = [
    labelId,
    `tenant.role.${code}`,
    code.includes('_')
      ? `${code.slice(0, code.indexOf('_'))}.role.${code.slice(
          code.indexOf('_') + 1,
        )}`
      : '',
  ].filter(Boolean);
  for (const id of ids) {
    const text = t(id);
    if (text && text !== id) return text;
  }
  return t('tenant.role.moduleFallback');
};
const MOBILE = /^\d{0,10}$/;

type Sheet =
  | { kind: 'add' }
  | { kind: 'member'; member: Member }
  | { kind: 'confirm'; member: Member; action: 'block' | 'remove' }
  | { kind: 'added'; name: string; mobile: string }
  | null;

/**
 * Team, dev's `/settings/team`: everybody on the business with their role
 * and whether they are blocked; Add member by name, mobile and role (they
 * sign in with that number and a WhatsApp code — nothing is sent and there
 * is no password); and for each person, change role, Block / Unblock, or
 * Remove from team, each confirmed in dev's own words.
 */
export function TeamScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const canManage = usePermissions().can('platform.members.manage');
  const [members, setMembers] = useState<Member[] | null>(null);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [failed, setFailed] = useState<'offline' | 'error' | 'denied' | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [role, setRole] = useState('');
  const [errors, setErrors] = useState<{
    name?: string;
    mobile?: string;
    role?: string;
    form?: string;
  }>({});
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());

  const load = useCallback((signal?: AbortSignal) => {
    setLoading(true);
    listMembers(signal)
      .then(m => {
        setMembers(m);
        setFailed(null);
      })
      .catch(thrown => {
        if (signal?.aborted) return;
        const e = toApiError(thrown);
        setFailed(
          e.status === 403 ? 'denied' : e.status === 0 ? 'offline' : 'error',
        );
      })
      .finally(() => setLoading(false));
    listRoles(signal).then(setRoles, () => undefined);
  }, []);
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (members) markReady('team');
  }, [members]);

  const add = async () => {
    const next: typeof errors = {};
    if (!name.trim()) next.name = t('team.member.name.placeholder');
    if (mobile.length !== 10) next.mobile = t('team.member.mobile.placeholder');
    if (!role) next.role = t('team.member.role.placeholder');
    if (Object.keys(next).length) return setErrors(next);
    setBusy(true);
    try {
      const r = await addMember(
        { fullName: name, mobile: `+91${mobile}`, role },
        key.current,
      );
      key.current = newKey();
      setSheet({
        kind: 'added',
        name: r.member.fullName,
        mobile: formatMobile(r.mobile ?? `+91${mobile}`),
      });
      load();
    } catch (thrown) {
      const e = toApiError(thrown);
      const f = e.details as Record<string, string[]> | undefined;
      setErrors({
        name: f?.full_name?.[0],
        mobile: f?.mobile?.[0],
        role: f?.role?.[0],
        form: f
          ? undefined
          : e.status === 0
          ? t('common.network.offline')
          : e.message || t('team.member.add.error'),
      });
    } finally {
      setBusy(false);
    }
  };
  const act = async (m: Member, action: 'block' | 'unblock' | 'remove') => {
    setBusy(true);
    try {
      await memberAction(m.id, action);
      setSheet(null);
      dispatch(
        snackbarShown({
          message: t(`team.member.${action}.done`, { name: m.fullName }),
        }),
      );
      load();
    } catch (thrown) {
      const e = toApiError(thrown);
      dispatch(
        snackbarShown({
          message:
            e.status === 0
              ? t('common.network.offline')
              : e.message || t(`team.member.${action}.error`),
        }),
      );
    } finally {
      setBusy(false);
    }
  };
  const setMemberRole = async (m: Member, code: string) => {
    setBusy(true);
    try {
      await changeRole(m.id, code);
      setSheet(null);
      dispatch(
        snackbarShown({
          message: t('team.member.edit.done', { name: m.fullName }),
        }),
      );
      load();
    } catch (thrown) {
      dispatch(
        snackbarShown({
          message: toApiError(thrown).message || t('team.member.edit.error'),
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const body = (() => {
    if (failed === 'denied')
      return (
        <UbEmptyState
          testID="team-denied"
          icon="shield"
          tone="muted"
          title={t('team.denied.title')}
          description={t('team.denied.body')}
        />
      );
    if (!members && failed)
      return (
        <UbEmptyState
          testID="team-error"
          icon="wifi"
          tone="give"
          alert
          title={t('team.members.error.title')}
          description={t(
            failed === 'offline'
              ? 'common.network.offline'
              : 'team.members.error.body',
          )}
          action={
            <UbButton testID="team-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!members)
      return <UbSkeleton count={4} label={t('team.list.loading')} />;
    const others = members.filter(m => m.role !== 'owner');
    return (
      <>
        <UbText testID="team-count" variant="sectionHead">
          {t('team.members.count', { count: members.length })}
        </UbText>
        <View>
          {members.map((m, i) => {
            const blocked = m.status === 'blocked';
            const isMe = m.role === 'owner';
            return (
              <UbListRow
                key={m.id}
                testID="team-member"
                title={m.fullName}
                sub={[
                  roleLabel(t, m.role, m.roleLabelId),
                  m.mobile ? formatMobile(m.mobile) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                trailing={
                  blocked ? (
                    <UbBadge
                      label={t('team.member.block.action')}
                      tone="give"
                    />
                  ) : undefined
                }
                first={i === 0}
                last={i === members.length - 1}
                chevron={!isMe && canManage}
                onPress={
                  isMe || !canManage
                    ? undefined
                    : () => setSheet({ kind: 'member', member: m })
                }
              />
            );
          })}
        </View>
        {others.length === 0 ? (
          <UbEmptyState
            testID="team-empty"
            icon="users"
            tone="muted"
            title={t('team.members.empty.title')}
            description={t('team.members.empty.body')}
          />
        ) : null}
      </>
    );
  })();

  const openAdd = () => {
    setName('');
    setMobile('');
    setRole(roles[0]?.code ?? '');
    setErrors({});
    setSheet({ kind: 'add' });
  };

  return (
    <UbScreen
      testID="screen-team"
      kind="pushed"
      title={t('team.title')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'team-back',
      }}
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={!!members && loading}
            onRefresh={() => load()}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      >
        {failed !== 'denied' && canManage ? (
          <UbButton testID="team-add" fullWidth onPress={openAdd}>
            {t('team.member.add.action')}
          </UbButton>
        ) : null}
        {body}
      </ScrollView>
      <UbActionSheet
        open={!!sheet}
        onClose={() => setSheet(null)}
        title={
          sheet?.kind === 'add'
            ? t('team.member.add.title')
            : sheet?.kind === 'member'
            ? sheet.member.fullName
            : sheet?.kind === 'confirm'
            ? t(`team.member.${sheet.action}.title`, {
                name: sheet.member.fullName,
              })
            : sheet?.kind === 'added'
            ? t('team.credentials.otp.title', { name: sheet.name })
            : ''
        }
        closeLabel={t('moneybook.common.close')}
      >
        {sheet?.kind === 'add' ? (
          <View style={styles.sheet}>
            <UbText variant="body" tone="ink2">
              {t('team.member.add.body')}
            </UbText>
            <ContactPickButton
              testID="team-contacts"
              onPick={c => {
                if (c.name) setName(c.name);
                setMobile(c.mobile);
              }}
            />
            <UbField
              testID="team-name"
              label={t('team.member.name.label')}
              placeholder={t('team.member.name.placeholder')}
              hint={t('team.member.name.hint')}
              value={name}
              onChangeText={setName}
              error={errors.name}
              maxLength={80}
            />
            <UbField
              testID="team-mobile"
              label={t('team.member.mobile.label')}
              placeholder={t('team.member.mobile.placeholder')}
              hint={t('team.member.mobile.hint')}
              prefix="+91"
              value={mobile}
              onChangeText={x => MOBILE.test(x) && setMobile(x)}
              keyboardType="number-pad"
              error={errors.mobile}
            />
            <UbText variant="rowTitle">{t('team.member.role.label')}</UbText>
            <UbChips<string>
              testID="team-role"
              chips={roles.map(r => ({
                value: r.code,
                label: roleLabel(t, r.code, r.labelId),
              }))}
              selected={role}
              onSelect={setRole}
            />
            {errors.role || errors.form ? (
              <UbText variant="caption" tone="give">
                {errors.role ?? errors.form}
              </UbText>
            ) : null}
            <UbButton
              testID="team-add-submit"
              fullWidth
              busy={busy}
              onPress={() => void add()}
            >
              {busy
                ? t('team.member.add.submitting')
                : t('team.member.add.submit')}
            </UbButton>
          </View>
        ) : null}
        {sheet?.kind === 'member' ? (
          <>
            {roles.map(r => (
              <UbSheetOption
                key={r.code}
                testID={`team-role-${r.code}`}
                label={roleLabel(t, r.code, r.labelId)}
                selected={sheet.member.role === r.code}
                onPress={() => void setMemberRole(sheet.member, r.code)}
              />
            ))}
            {sheet.member.status === 'blocked' ? (
              <UbSheetOption
                testID="team-unblock"
                label={t('team.member.unblock.action')}
                selected={false}
                onPress={() => void act(sheet.member, 'unblock')}
              />
            ) : (
              <UbSheetOption
                testID="team-block"
                label={t('team.member.block.action')}
                selected={false}
                onPress={() =>
                  setSheet({
                    kind: 'confirm',
                    member: sheet.member,
                    action: 'block',
                  })
                }
              />
            )}
            <UbSheetOption
              testID="team-remove"
              label={t('team.member.remove.action')}
              selected={false}
              onPress={() =>
                setSheet({
                  kind: 'confirm',
                  member: sheet.member,
                  action: 'remove',
                })
              }
            />
          </>
        ) : null}
        {sheet?.kind === 'confirm' ? (
          <View style={styles.sheet}>
            <UbText variant="body" tone="ink2">
              {t(`team.member.${sheet.action}.body`, {
                name: sheet.member.fullName,
              })}
            </UbText>
            <UbButton
              testID="team-confirm"
              variant="give"
              fullWidth
              busy={busy}
              onPress={() => void act(sheet.member, sheet.action)}
            >
              {busy
                ? t(`team.member.${sheet.action}.working`)
                : t(`team.member.${sheet.action}.confirm`)}
            </UbButton>
          </View>
        ) : null}
        {sheet?.kind === 'added' ? (
          <View style={[styles.sheet, { backgroundColor: colours.surface }]}>
            <UbText testID="team-added" variant="body">
              {t('team.credentials.otp.body', {
                name: sheet.name,
                mobile: sheet.mobile,
              })}
            </UbText>
            <UbButton
              testID="team-added-done"
              fullWidth
              onPress={() => setSheet(null)}
            >
              {t('team.credentials.done')}
            </UbButton>
          </View>
        ) : null}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  sheet: { padding: 16, gap: 12 },
});
