import { Text, View } from 'react-native';
import type { Household, Invite, WithId } from '../../../schema';
import { useI18n } from '../../i18n';
import { joinPath } from '../../lib/links';
import { offerUndo } from '../../lib/undo';
import { Button } from '../../ui/components';
import { QrCode } from '../../ui/QrCode';
import { shareLink } from '../../ui/share';
import { ActionRows, SheetPage } from '../../ui/sheets';
import { createStyles, spacing } from '../../ui/theme';
import { revokeInvite } from '../household';
import { webOrigin } from '../webOrigin';

/** An open invitation: send it, let someone scan it or read out its short code, or withdraw it. */
export function InvitePage({
  household,
  invite,
  code,
  validUntil,
  onClose,
}: {
  household: WithId<Household>;
  invite: WithId<Invite>;
  /** As long as it can be used. */
  code?: WithId<Invite>;
  validUntil: string;
  onClose: () => void;
}) {
  const { t, language } = useI18n();
  const styles = useStyles();
  const link = webOrigin + joinPath(invite.id);
  const time = (shown: Invite) =>
    new Date(shown.expiresAt.toMillis()).toLocaleTimeString(language === 'de' ? 'de-DE' : 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
    });
  return (
    <SheetPage
      title={t('invite.sheetTitle')}
      subtitle={t('invite.to', { name: household.name })}
      onClose={onClose}
      footer={
        <Button
          title={t('invite.send')}
          onPress={() => void shareLink(t('invite.message', { name: household.name }), link)}
        />
      }
    >
      <View style={styles.invite}>
        <QrCode value={link} label={t('invite.qrCode')} />
        <Text style={styles.scan}>{t('invite.scan')}</Text>
        {code && (
          <>
            <Text style={styles.muted}>{t('invite.orCode', { time: time(code) })}</Text>
            <Text style={styles.code} selectable>
              {code.id}
            </Text>
          </>
        )}
        <Text style={styles.valid}>{t('invite.validUntil', { date: validUntil })}</Text>
        {household.activeModules.includes('savings') && <Text style={styles.valid}>{t('invite.seesSavings')}</Text>}
      </View>
      <ActionRows
        actions={[
          {
            title: t('invite.revoke'),
            icon: 'close-circle-outline',
            danger: true,
            onPress: () => {
              offerUndo(t('invite.revoked'), revokeInvite(invite, code));
              onClose();
            },
          },
        ]}
      />
    </SheetPage>
  );
}

const useStyles = createStyles((colors) => ({
  invite: { alignItems: 'center', gap: spacing.s, paddingBottom: spacing.xl },
  scan: { fontSize: 16, color: colors.text, marginBottom: spacing.s },
  valid: { color: colors.muted, textAlign: 'center' },
  code: { fontSize: 32, fontWeight: '700', letterSpacing: 6, color: colors.text, fontVariant: ['tabular-nums'] },
  muted: { color: colors.muted },
}));
