import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { toApiError } from '../../../api/client';
import { UbButton, UbScreen, UbSkeleton, UbText } from '../../../design-system';
import { useColours } from '../../../theme';
import { useTranslation } from '../../../i18n/useTranslation';
import { canPickDocument, pickDocument, shareFile } from '../../../native/media';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { rupees } from '../../../utils/money';
import { uuid4 } from '../../../utils/uuid';
import {
  BUSY, cancelImport, commitImport, getImport, importErrorFile, importTemplate, uploadImport,
  type ImportJob, type ImportKind,
} from '../api/importService';

/** Dev's 5 MB upload ceiling (imports.upload.limits). */
const MAX_BYTES = 5 * 1024 * 1024;
const POLL_MS = 2000;

/**
 * Dev's `/imports?kind=students|loans` (IMP-01) on a phone: start from the
 * template, choose the filled CSV, the server checks every row, the phone
 * shows what it found — the count, the problems by row, the money in it — and
 * Import saves the good rows in one go. Nothing is saved before Import, rows
 * already in the book are skipped (so the same register twice never doubles
 * anybody), and a job the phone left keeps running on the server.
 */
export function ImportScreen({
  kind,
  onBack,
  onDone,
}: Readonly<{ kind: ImportKind; onBack: () => void; onDone: () => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const colours = useColours();
  const dispatch = useAppDispatch();
  const [job, setJob] = useState<ImportJob | null>(null);
  const [busy, setBusy] = useState<'template' | 'upload' | 'commit' | 'cancel' | 'errors' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const commitKey = useRef(uuid4());
  const say = useCallback((message: string) => dispatch(snackbarShown({ message })), [dispatch]);

  // Poll while the server is checking or importing; stop on any settled status.
  useEffect(() => {
    if (!job || !BUSY.includes(job.status)) return undefined;
    const c = new AbortController();
    const timer = setTimeout(() => {
      getImport(job.id, c.signal).then(setJob, () => undefined);
    }, POLL_MS);
    return () => { clearTimeout(timer); c.abort(); };
  }, [job]);

  useEffect(() => {
    if (job?.status === 'completed') say(t('imports.done.snackbar'));
  }, [job?.status, say, t]);

  const fail = (thrown: unknown, fallback: string) => {
    const e = toApiError(thrown);
    setProblem(e.status === 0 ? t('common.network.offline') : e.message || fallback);
  };

  const template = async () => {
    setBusy('template');
    try {
      const csv = await importTemplate(kind);
      if (!(await shareFile(csv, `yourkhata-${kind}-template.csv`))) say(t('imports.error.load'));
    } catch (thrown) {
      fail(thrown, t('imports.error.load'));
    } finally {
      setBusy(null);
    }
  };

  const upload = async () => {
    setProblem(null);
    const file = await pickDocument().catch(() => null);
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) return setProblem(t('imports.upload.wrongType'));
    if (file.size > MAX_BYTES) return setProblem(t('imports.upload.tooLarge'));
    setBusy('upload');
    try {
      commitKey.current = uuid4();
      const up = await uploadImport(kind, file);
      // The upload's own reply never offers Import (dev sends can_commit=false on 201); a small file
      // is already checked by then, so read the job once more for the server's real answer.
      setJob(BUSY.includes(up.status) ? up : await getImport(up.id));
    } catch (thrown) {
      fail(thrown, t('imports.error.upload'));
    } finally {
      setBusy(null);
    }
  };

  const commit = async () => {
    if (!job) return;
    setBusy('commit');
    setProblem(null);
    try {
      setJob(await commitImport(job.id, job.errorRows > 0, commitKey.current));
    } catch (thrown) {
      fail(thrown, t('imports.error.commit'));
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (!job) return;
    setBusy('cancel');
    try {
      setJob(await cancelImport(job.id));
    } catch (thrown) {
      fail(thrown, t('imports.error.cancel'));
    } finally {
      setBusy(null);
    }
  };

  const errorFile = async () => {
    if (!job) return;
    setBusy('errors');
    try {
      await shareFile(await importErrorFile(job.id), `yourkhata-${kind}-problems.csv`);
    } catch (thrown) {
      fail(thrown, t('imports.error.load'));
    } finally {
      setBusy(null);
    }
  };

  const restart = () => { setJob(null); setProblem(null); };
  const good = job ? job.validRows : 0;

  const body = (() => {
    if (!job)
      return (
        <>
          <UbText variant="body" tone="ink2">{t(`imports.kind.${kind}.body`)}</UbText>
          <View style={[styles.box, { backgroundColor: colours.surface, borderColor: colours.line }]} testID="import-template">
            <View style={styles.card}>
              <UbText variant="sheetTitle">{t('imports.template.title')}</UbText>
              <UbText variant="caption" tone="ink2">{t(`imports.kind.${kind}.columns`)}</UbText>
              <UbButton testID="import-template-download" variant="outline" fullWidth busy={busy === 'template'} onPress={() => void template()}>{t('imports.template.download')}</UbButton>
            </View>
          </View>
          <View style={[styles.box, { backgroundColor: colours.surface, borderColor: colours.line }]} testID="import-upload">
            <View style={styles.card}>
              <UbText variant="sheetTitle">{t('imports.upload.title')}</UbText>
              <UbText variant="caption" tone="ink2">{t('imports.upload.limits')}</UbText>
              {canPickDocument() ? (
                <UbButton testID="import-choose" fullWidth busy={busy === 'upload'} onPress={() => void upload()}>{busy === 'upload' ? t('imports.upload.uploading') : t('imports.upload.choose')}</UbButton>
              ) : null}
            </View>
          </View>
          <UbText variant="caption" tone="ink2">{t('imports.promise')}</UbText>
        </>
      );
    if (job.status === 'uploaded' || job.status === 'validating')
      return (
        <View testID="import-checking" style={styles.card}>
          <UbText variant="sheetTitle">{t('imports.checking.title')}</UbText>
          <UbSkeleton count={2} label={t('imports.checking.title')} />
          <UbText variant="caption" tone="ink2">{t('imports.checking.leave')}</UbText>
        </View>
      );
    if (job.status === 'importing')
      return (
        <View testID="import-importing" style={styles.card}>
          <UbText variant="sheetTitle">{t('imports.importing.title', { count: good })}</UbText>
          <UbSkeleton count={2} label={t('imports.importing.title', { count: good })} />
          <UbText variant="caption" tone="ink2">{t('imports.importing.leave')}</UbText>
        </View>
      );
    if (job.status === 'completed') {
      const created = Number(job.summary?.[`created_${kind}`] ?? good);
      return (
        <View testID="import-done" style={styles.card}>
          <UbText variant="sheetTitle">{t(`imports.done.title.${kind}`, { count: created })}</UbText>
          {job.errorRows ? <UbText variant="body" tone="ink2">{t('imports.done.skippedRows', { count: job.errorRows })}</UbText> : null}
          {job.duplicates ? <UbText variant="body" tone="ink2">{t('imports.done.skippedDuplicates', { count: job.duplicates })}</UbText> : null}
          {!job.errorRows && !job.duplicates ? <UbText variant="body" tone="ink2">{t('imports.done.body')}</UbText> : null}
          <UbButton testID="import-go" fullWidth onPress={onDone}>{t(`imports.done.goTo.${kind}`)}</UbButton>
          <UbButton testID="import-again" variant="outline" fullWidth onPress={restart}>{t('imports.again')}</UbButton>
        </View>
      );
    }
    if (job.status === 'cancelled' || job.status === 'failed')
      return (
        <View testID={`import-${job.status}`} style={styles.card}>
          <UbText variant="sheetTitle">{job.status === 'cancelled' ? t('imports.cancelled.title') : t('imports.failed.title')}</UbText>
          <UbText variant="body" tone="ink2">{job.status === 'cancelled' ? t('imports.cancelled.body') : job.failure ?? t('imports.failed.body')}</UbText>
          <UbButton testID="import-again" fullWidth onPress={restart}>{t('imports.failed.uploadAgain')}</UbButton>
        </View>
      );
    // ready: what the server found, and Import.
    const totals = kind === 'students'
      ? t('imports.review.studentsTotals', { deposits: rupees(job.totals.deposits_held ?? '0'), dues: rupees(job.totals.old_dues ?? '0') })
      : t('imports.review.loansTotals', { lent: rupees(job.totals.lent ?? '0'), collected: rupees(job.totals.collected ?? '0'), remaining: rupees(job.totals.remaining ?? '0') });
    return (
      <View testID="import-review" style={styles.card}>
        <UbText variant="body">{`${t('imports.review.total')}: ${job.totalRows}`}</UbText>
        <UbText variant="sheetTitle" tone={job.errorRows ? 'give' : 'get'}>{job.errorRows ? t('imports.errorsFound', { count: job.errorRows }) : t('imports.review.ready')}</UbText>
        <UbText testID="import-totals" variant="body" tone="ink2">{totals}</UbText>
        {job.duplicates ? <UbText variant="body" tone="ink2">{t('imports.review.duplicates', { count: job.duplicates })}</UbText> : null}
        {job.errors.length ? (
          <View style={[styles.box, { backgroundColor: colours.surface, borderColor: colours.line }]} testID="import-problems">
            <View style={styles.problems}>
              {job.errors.slice(0, 20).map((e, i) => (
                <UbText key={`${e.row}-${i}`} variant="caption">{t('imports.review.warningLine', { row: e.row ?? '—', column: e.column, message: e.message })}</UbText>
              ))}
              {job.errorsTotal > 20 ? <UbText variant="caption" tone="ink2">{t('imports.errors.truncated', { shown: 20, total: job.errorsTotal })}</UbText> : null}
            </View>
          </View>
        ) : null}
        {job.errorRows ? <UbText variant="caption" tone="ink2">{good ? t('imports.review.skipHint', { good }) : t('imports.review.fixHint')}</UbText> : null}
        {job.canCommit ? (
          <UbButton testID="import-commit" fullWidth busy={busy === 'commit'} onPress={() => void commit()}>
            {job.errorRows ? t('imports.commit.skipBad', { good, bad: job.errorRows }) : t(`imports.commit.${kind}`, { count: good })}
          </UbButton>
        ) : good === 0 ? <UbText variant="body" tone="give">{t('imports.review.blocked.empty')}</UbText> : null}
        {job.errorRows ? <UbButton testID="import-errors" variant="outline" fullWidth busy={busy === 'errors'} onPress={() => void errorFile()}>{t('imports.errors.download')}</UbButton> : null}
        {job.errorRows ? <UbButton testID="import-reupload" variant="outline" fullWidth onPress={() => { restart(); void upload(); }}>{t('imports.review.uploadCorrected')}</UbButton> : null}
        <UbButton testID="import-cancel" variant="text" fullWidth busy={busy === 'cancel'} onPress={() => void cancel()}>{t('imports.cancel.action')}</UbButton>
      </View>
    );
  })();

  return (
    <UbScreen testID="screen-import" kind="pushed" title={t(`imports.title.${kind}`)} back={{ label: t('app.common.back'), onPress: onBack, testID: 'import-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}>
        {body}
        {problem ? <UbText testID="import-problem" variant="body" tone="give">{problem}</UbText> : null}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12 },
  card: { gap: 10 },
  problems: { gap: 6 },
  box: { borderRadius: 16, borderWidth: 1, padding: 16 },
});
