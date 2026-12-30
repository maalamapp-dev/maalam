// Avis reçus par l'artisan : il peut répondre publiquement ou signaler un avis abusif.

import { useState } from 'react';
import { View } from 'react-native';

import { Stars } from '@/components/provider-card';
import { Button, Card, Empty, ErrorText, Field, Loader, Notice, Row, Screen, Txt } from '@/components/ui';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { api, type Review } from '@/lib/api';
import { useAction, useResource } from '@/lib/hooks';
import { useSession } from '@/lib/session';

export default function ProReviews() {
  const { t } = useSession();
  const state = useResource<Review[]>('/provider/reviews');
  return (
    <Screen onRefresh={state.reload}>
      <Loader state={state}>
        {(reviews) =>
          reviews.length === 0 ? (
            <Empty icon="star-outline" title={t('noReviews')} hint={t('noReviewsHint')} />
          ) : (
            reviews.map((r) => <ReviewCard key={r.id} review={r} reload={state.reload} />)
          )
        }
      </Loader>
    </Screen>
  );
}

function ReviewCard({ review: r, reload }: { review: Review; reload: () => void }) {
  const { t } = useSession();
  const action = useAction();
  const [mode, setMode] = useState<'idle' | 'reply' | 'report' | 'reported'>('idle');
  const [draft, setDraft] = useState('');

  const submit = () =>
    action.run(async () => {
      if (mode === 'reply') {
        await api('POST', `/reviews/${r.id}/reply`, { reply: draft.trim() });
        setMode('idle');
        reload();
      } else {
        await api('POST', `/reviews/${r.id}/report`, { reason: draft.trim() });
        setMode('reported');
      }
      setDraft('');
    });

  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt variant="bodyBold">{r.author}</Txt>
        <Stars value={r.rating} />
      </Row>
      <Txt variant="small" color={Colors.textSecondary}>{r.job_title}</Txt>
      {r.comment ? <Txt>{r.comment}</Txt> : null}
      {r.reply ? (
        <View style={{ backgroundColor: Colors.primarySoft, borderRadius: Radius.md, padding: Spacing.md, gap: 2 }}>
          <Txt variant="smallBold" color={Colors.primaryDark}>{t('yourReply')}</Txt>
          <Txt variant="small">{r.reply}</Txt>
        </View>
      ) : null}
      {mode === 'reported' ? <Notice tone="success" text={t('reportSent')} /> : null}
      {mode === 'reply' || mode === 'report' ? (
        <>
          <Field
            value={draft}
            onChangeText={setDraft}
            placeholder={mode === 'reply' ? t('replyPlaceholder') : t('reportPlaceholder')}
            multiline
            maxLength={mode === 'reply' ? 1000 : 500}
          />
          <ErrorText error={action.error} />
          <Row>
            <Button title={t('cancel')} variant="secondary" style={{ flex: 1 }} onPress={() => setMode('idle')} />
            <Button title={t('send')} style={{ flex: 1 }} disabled={draft.trim().length < 3} busy={action.busy} onPress={submit} />
          </Row>
        </>
      ) : null}
      {mode === 'idle' ? (
        <Row>
          <Button title={r.reply ? t('editReply') : t('reply')} variant="secondary" icon="arrow-undo-outline" style={{ flex: 1 }} onPress={() => { setDraft(r.reply ?? ''); setMode('reply'); }} />
          <Button title={t('report')} variant="ghost" icon="flag-outline" style={{ flex: 1 }} onPress={() => { setDraft(''); setMode('report'); }} />
        </Row>
      ) : null}
    </Card>
  );
}
