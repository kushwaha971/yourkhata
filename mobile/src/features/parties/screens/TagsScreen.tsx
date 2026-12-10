import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, useColorScheme, View } from 'react-native';

import { toApiError } from '../../../api/client';
import {
  UbActionSheet,
  UbButton,
  UbChips,
  UbEmptyState,
  UbField,
  UbIcon,
  UbListRow,
  UbScreen,
  UbSearchInput,
  UbSheetOption,
  UbSkeleton,
  UbStatusBanner,
  UbText,
} from '../../../design-system';
import { usePermissions } from '../../../hooks/usePermissions';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import {
  countTagParties,
  createTag,
  deleteTag,
  isTagColor,
  listTags,
  MAX_TAGS,
  mergeTags,
  sortTags,
  TAG_COLORS,
  TAG_HEX,
  tagNameIllegal,
  updateTag,
  type TagWithCount,
} from '../api/tagService';
import { partyQueryChanged } from '../redux/partiesSlice';

type Sheet =
  | { kind: 'menu' | 'merge' | 'delete'; tag: TagWithCount }
  | { kind: 'form'; tag: TagWithCount | null }
  | null;

/** A tag's colour as a dot: the name is always beside it, so colour is only a shortcut. */
function Dot({ color }: Readonly<{ color: string | null }>): React.JSX.Element {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const colours = useColours();
  return <View style={[styles.dot, isTagColor(color) ? { backgroundColor: TAG_HEX[scheme][color] } : [styles.ring, { borderColor: colours.ink2 }]]} />;
}

/**
 * Tags, dev's `/parties/tags` (PTY-05 FR-7): every tag with how many contacts
 * carry it — tap the count to see them on Customers — New tag, Rename (and
 * colour), Merge into another, Delete. The ceiling (200) is said before it is
 * hit; a rename onto a name that exists is offered as the merge it is; a
 * delete states the server's own count first, "Checking…" until it lands.
 * Searched and sorted on the phone: the list is at most two hundred and is
 * sent whole, as dev says.
 */
export function TagsScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const { can } = usePermissions();
  const colours = useColours();
  const canWrite = can('parties.party.write');
  const canDelete = can('parties.party.delete');
  const [tags, setTags] = useState<TagWithCount[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'name' | 'count'>('name');
  const [sheet, setSheet] = useState<Sheet>(null);

  const load = useCallback((signal?: AbortSignal) => {
    setLoading(true);
    listTags(signal)
      .then((r) => {
        setTags(r);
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
    if (tags) markReady('tags');
  }, [tags]);

  const shown = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase();
    return sortTags((tags ?? []).filter((x) => !needle || x.name.toLocaleLowerCase().includes(needle)), sort);
  }, [tags, q, sort]);
  const atCeiling = (tags?.length ?? 0) >= MAX_TAGS;
  const say = (message: string) => dispatch(snackbarShown({ message }));
  const done = (message: string) => {
    say(message);
    setSheet(null);
    load();
  };
  const showParties = (tag: TagWithCount) => {
    // Back off this screen first: switching tabs keeps the pushed screen on top.
    dispatch(partyQueryChanged({ type: 'customer', change: { tag: tag.name } }));
    nav.pop();
    nav.setTab('parties');
  };
  const countText = (n: number) => (n === 0 ? t('parties.tags.manage.countNone') : n === 1 ? t('parties.tags.manage.countOne') : t('parties.tags.manage.count', { count: n }));

  const body = (() => {
    if (!tags && failed)
      return <UbEmptyState testID="tags-error" icon="wifi" tone="give" alert title={t('parties.tags.manage.error.title')} description={t('app.common.errorBody')} action={<UbButton testID="tags-retry" fullWidth onPress={() => load()}>{t('parties.tags.manage.error.retry')}</UbButton>} />;
    if (!tags) return <UbSkeleton count={5} label={t('app.common.loading')} />;
    if (!tags.length)
      return <UbEmptyState testID="tags-empty" icon="users" tone="muted" title={t('parties.tags.manage.empty.title')} description={t('parties.tags.manage.empty.body')} />;
    if (!shown.length)
      return <UbEmptyState testID="tags-no-match" icon="search" tone="muted" title={t('parties.tags.manage.empty.title')} description={t('parties.tags.filter.empty')} action={<UbButton variant="outline" onPress={() => setQ('')}>{t('common.action.clearFilters')}</UbButton>} />;
    return (
      <View testID="tags-list">
        {shown.map((tag, i) => (
          <UbListRow
            key={tag.id}
            testID="tag-row"
            leading={<Dot color={tag.color} />}
            title={tag.name}
            sub={countText(tag.partyCount)}
            accessibilityLabel={tag.partyCount ? t('parties.tags.manage.viewParties', { count: tag.partyCount, name: tag.name }) : tag.name}
            trailing={canWrite || canDelete ? (
              <Pressable testID="tag-more" accessibilityRole="button" accessibilityLabel={t('parties.tags.manage.column.actions')} hitSlop={10} onPress={() => setSheet({ kind: 'menu', tag })} style={styles.more}>
                <UbIcon name="more" size={22} color={colours.ink2} />
              </Pressable>
            ) : undefined}
            first={i === 0}
            last={i === shown.length - 1}
            onPress={tag.partyCount ? () => showParties(tag) : undefined}
          />
        ))}
      </View>
    );
  })();

  return (
    <UbScreen testID="screen-tags" kind="pushed" title={t('parties.tags.manage.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'tags-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={!!tags && loading} onRefresh={() => load()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbText variant="body" tone="ink2">{t('parties.tags.manage.subtitle')}</UbText>
        {tags?.length ? (
          <UbStatusBanner testID="tags-limit" tone={atCeiling ? 'give' : 'muted'} title={atCeiling ? t('parties.tags.manage.limitReached', { max: MAX_TAGS }) : t('parties.tags.manage.limit', { used: tags.length, max: MAX_TAGS })} />
        ) : null}
        {/* Disabled rather than hidden at the ceiling, as dev: the reason is the banner above it. */}
        {canWrite && tags ? <UbButton testID="tags-new" fullWidth disabled={atCeiling} onPress={() => setSheet({ kind: 'form', tag: null })}>{t('parties.tags.manage.new')}</UbButton> : null}
        {tags?.length ? (
          <>
            <UbSearchInput testID="tags-search" value={q} onChange={setQ} placeholder={t('parties.tags.filter.search')} clearLabel={t('moneybook.common.close')} />
            <UbChips<'name' | 'count'> testID="tags-sort" chips={[{ value: 'name', label: t('parties.tags.manage.column.name') }, { value: 'count', label: t('parties.tags.manage.column.parties') }]} selected={sort} onSelect={setSort} />
          </>
        ) : null}
        {body}
      </ScrollView>

      <UbActionSheet open={sheet?.kind === 'menu'} onClose={() => setSheet(null)} title={sheet && sheet.kind === 'menu' ? sheet.tag.name : ''} closeLabel={t('moneybook.common.close')}>
        {sheet?.kind === 'menu' ? (
          <>
            {canWrite ? <UbSheetOption testID="tag-rename" label={t('parties.tags.rename.action')} selected={false} onPress={() => setSheet({ kind: 'form', tag: sheet.tag })} /> : null}
            {canWrite && (tags?.length ?? 0) > 1 ? <UbSheetOption testID="tag-merge" label={t('parties.tags.merge.action')} selected={false} onPress={() => setSheet({ kind: 'merge', tag: sheet.tag })} /> : null}
            {canDelete ? <UbSheetOption testID="tag-delete" label={t('parties.tags.delete.action')} selected={false} onPress={() => setSheet({ kind: 'delete', tag: sheet.tag })} /> : null}
          </>
        ) : null}
      </UbActionSheet>
      {sheet?.kind === 'form' ? <TagForm tag={sheet.tag} onClose={() => setSheet(null)} onDone={done} onError={say} /> : null}
      {sheet?.kind === 'merge' && tags ? <MergeSheet source={sheet.tag} tags={tags} onClose={() => setSheet(null)} onDone={done} onError={say} /> : null}
      {sheet?.kind === 'delete' ? <DeleteSheet tag={sheet.tag} onClose={() => setSheet(null)} onDone={done} onError={say} /> : null}
    </UbScreen>
  );
}

const failMessage = (thrown: unknown, t: (k: string) => string) => {
  const e = toApiError(thrown);
  return e.status === 0 ? t('common.network.offline') : e.message || t('app.common.errorBody');
};

/** Dev's PartyTagFormDialog: name (no comma or semicolon) and a colour by its word; a taken name offers the merge. */
function TagForm({ tag, onClose, onDone, onError }: Readonly<{
  tag: TagWithCount | null;
  onClose: () => void;
  onDone: (message: string) => void;
  onError: (message: string) => void;
}>): React.JSX.Element {
  const { t } = useTranslation();
  const [name, setName] = useState(tag?.name ?? '');
  const [color, setColor] = useState<string>(tag?.color && isTagColor(tag.color) ? tag.color : '');
  const [busy, setBusy] = useState(false);
  const [taken, setTaken] = useState<{ name: string; id: string } | null>(null);
  const trimmed = name.trim();
  const illegal = tagNameIllegal(trimmed);

  const save = async () => {
    if (!trimmed || illegal || busy) return;
    setBusy(true);
    try {
      if (tag) {
        await updateTag(tag.id, { name: trimmed, color: color || null });
        onDone(t('parties.tags.form.updated'));
      } else {
        const r = await createTag(trimmed, color || null);
        onDone(r.created ? t('parties.tags.form.created') : t('parties.tags.form.existed', { name: r.tag.name }));
      }
    } catch (thrown) {
      const e = toApiError(thrown);
      const existing = (e.details as Record<string, unknown> | undefined)?.existing_tag_id;
      if (tag && e.code === 'tag_name_taken' && typeof existing === 'string') setTaken({ name: trimmed, id: existing });
      else onError(failMessage(thrown, t));
    } finally {
      setBusy(false);
    }
  };
  const mergeInstead = async () => {
    if (!tag || !taken) return;
    setBusy(true);
    try {
      const r = await mergeTags(tag.id, taken.id);
      onDone(r.skipped ? t('parties.tags.merge.doneWithSkips', { moved: r.moved, target: r.tag.name, skipped: r.skipped }) : t('parties.tags.merge.done', { moved: r.moved, target: r.tag.name }));
    } catch (thrown) {
      onError(failMessage(thrown, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <UbActionSheet open onClose={onClose} title={t(tag ? 'parties.tags.form.editTitle' : 'parties.tags.form.createTitle')} closeLabel={t('moneybook.common.close')}>
      <View style={styles.sheet}>
        <UbField testID="tag-name" autoCorrect={false} returnKeyType="done" onSubmitEditing={() => void save()} label={t('parties.tags.form.name')} placeholder={t('parties.tags.form.namePlaceholder')} hint={t('parties.tags.form.nameHint')} value={name} onChangeText={(x) => { setName(x); setTaken(null); }} maxLength={40} error={illegal ? t('parties.tags.form.nameHint') : undefined} />
        <UbText variant="fieldLabel" tone="ink2">{t('parties.tags.form.colour')}</UbText>
        <UbChips<string> testID="tag-colour" chips={[{ value: '', label: t('parties.tags.form.colour.none') }, ...TAG_COLORS.map((c) => ({ value: c, label: t(`parties.tags.colour.${c}`) }))]} selected={color} onSelect={setColor} />
        <View style={styles.preview}>
          <Dot color={color || null} />
          <UbText variant="caption" tone="ink2">{t('parties.tags.form.colourHint')}</UbText>
        </View>
        {taken ? (
          <UbStatusBanner testID="tag-taken" tone="give" title={t('parties.tags.form.taken', { name: taken.name })} action={{ label: t('parties.tags.form.mergeInstead'), onPress: () => void mergeInstead(), testID: 'tag-merge-instead' }} />
        ) : null}
        <UbButton testID="tag-save" fullWidth busy={busy} disabled={!trimmed || illegal} onPress={() => void save()}>
          {busy ? t('parties.tags.form.saving') : t('parties.tags.form.save')}
        </UbButton>
      </View>
    </UbActionSheet>
  );
}

/** Dev's PartyTagMergeDialog: pick the tag to keep; its consequence in one sentence. */
function MergeSheet({ source, tags, onClose, onDone, onError }: Readonly<{ source: TagWithCount; tags: readonly TagWithCount[]; onClose: () => void; onDone: (m: string) => void; onError: (m: string) => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const [into, setInto] = useState<TagWithCount | null>(null);
  const [busy, setBusy] = useState(false);
  const others = sortTags(tags.filter((x) => x.id !== source.id), 'name');
  const merge = async () => {
    if (!into || busy) return;
    setBusy(true);
    try {
      const r = await mergeTags(source.id, into.id);
      onDone(r.skipped ? t('parties.tags.merge.doneWithSkips', { moved: r.moved, target: r.tag.name, skipped: r.skipped }) : t('parties.tags.merge.done', { moved: r.moved, target: r.tag.name }));
    } catch (thrown) {
      onError(failMessage(thrown, t));
    } finally {
      setBusy(false);
    }
  };
  return (
    <UbActionSheet open onClose={onClose} title={t('parties.tags.merge.title', { name: source.name })} closeLabel={t('moneybook.common.close')}>
      <View style={styles.sheet}>
        <UbText variant="fieldLabel" tone="ink2">{t('parties.tags.merge.target')}</UbText>
      </View>
      {others.map((x) => (
        <UbSheetOption key={x.id} testID="tag-merge-into" label={x.name} selected={into?.id === x.id} onPress={() => setInto(x)} />
      ))}
      <View style={styles.sheet}>
        {into ? (
          <UbText testID="tag-merge-consequence" variant="body" tone="ink2">
            {source.partyCount === 1
              ? t('parties.tags.merge.consequenceOne', { target: into.name, name: source.name })
              : t('parties.tags.merge.consequence', { moving: source.partyCount, target: into.name, name: source.name })}
          </UbText>
        ) : null}
        <UbButton testID="tag-merge-submit" fullWidth busy={busy} disabled={!into} onPress={() => void merge()}>
          {busy ? t('parties.tags.merge.submitting') : t('parties.tags.merge.submit')}
        </UbButton>
      </View>
    </UbActionSheet>
  );
}

/** Dev's delete confirmation: the server's dry-run count, "Checking…" until it lands — never a false "nobody uses it". */
function DeleteSheet({ tag, onClose, onDone, onError }: Readonly<{ tag: TagWithCount; onClose: () => void; onDone: (m: string) => void; onError: (m: string) => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    countTagParties(tag.id, c.signal).then(setCount, () => undefined);
    return () => c.abort();
  }, [tag.id]);
  const remove = async () => {
    setBusy(true);
    try {
      await deleteTag(tag.id);
      onDone(t('parties.tags.delete.done'));
    } catch (thrown) {
      onError(failMessage(thrown, t));
    } finally {
      setBusy(false);
    }
  };
  const body = count === null ? t('parties.tags.delete.checking') : count === 0 ? t('parties.tags.delete.bodyUnused') : count === 1 ? t('parties.tags.delete.bodyOne') : t('parties.tags.delete.body', { count });
  return (
    <UbActionSheet open onClose={onClose} title={t('parties.tags.delete.title', { name: tag.name })} closeLabel={t('moneybook.common.close')}>
      <View style={styles.sheet}>
        <UbText testID="tag-delete-body" variant="body" tone="ink2">{body}</UbText>
        <UbButton testID="tag-delete-confirm" variant="give" fullWidth busy={busy} disabled={count === null} onPress={() => void remove()}>{t('parties.tags.delete.confirm')}</UbButton>
      </View>
    </UbActionSheet>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12 },
  sheet: { padding: 16, gap: 12 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  ring: { borderWidth: 1.5 },
  more: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
