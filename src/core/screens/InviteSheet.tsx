import { Text, View } from 'react-native';
import type { Household, Invite, WithId } from '../../../schema';
import { useI18n, type Language } from '../../i18n';
import { joinPath } from '../../lib/links';
import { Button } from '../../ui/components';
import { QrCode } from '../../ui/QrCode';
import { shareLink } from '../../ui/share';
import { Sheet } from '../../ui/sheets';
import { createStyles, spacing } from '../../ui/theme';
import { revokeInvite } from '../household';
import { webOrigin } from '../webOrigin';

const localeOf = (language: Language) => (language === 'de' ? 'de-DE' : 'en-GB');

/** The last day of an invitation: "Friday, 2 January" */
export function expiryDate(invite: Invite, language: Language): string {
  return new Date(invite.expiresAt.toMillis()).toLocaleDateString(localeOf(language), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function expiryTime(invite: Invite, language: Language): string {
  return new Date(invite.expiresAt.toMillis()).toLocaleTimeString(localeOf(language), { hour: '2-digit', minute: '2-digit' });
}

/** An invitation to scan, send or read out. */
export function InviteSheet({
  household,
  invite,
  shortCode,
  onClose,
}: {
  household: Household;
  invite: WithId<Invite>;
  /** Missing once it has expired, which happens long before the link does. */
  shortCode?: WithId<Invite>;
  onClose: () => void;
}) {
  const { t, language } = useI18n();
  const styles = useStyles();
  const link = webOrigin + joinPath(invite.id);
  return (
    <Sheet title={t('invite.sheetTitle')} subtitle={t('invite.to', { name: household.name })} onClose={onClose}>
      <View style={styles.invite}>
        <QrCode value={link} label={t('invite.qrCode')} />
        <Text style={styles.scan}>{t('invite.scan')}</Text>
        {shortCode && (
          <>
            <Text style={styles.muted}>{t('invite.orCode', { time: expiryTime(shortCode, language) })}</Text>
            <Text style={styles.code} selectable>
              {shortCode.id}
            </Text>
          </>
        )}
      </View>
      <View style={styles.rows}>
        <Button
          title={t('invite.send')}
          onPress={() => void shareLink(t('invite.message', { name: household.name }), link)}
        />
        <Text style={styles.valid}>{t('invite.validUntil', { date: expiryDate(invite, language) })}</Text>
        <Button
          title={t('invite.revoke')}
          variant="danger"
          onPress={() => {
            revokeInvite(invite);
            onClose();
          }}
        />
      </View>
    </Sheet>
  );
}

const useStyles = createStyles((colors) => ({
  invite: { alignItems: 'center', gap: spacing.s, paddingBottom: spacing.xl },
  scan: { fontSize: 16, color: colors.text, marginBottom: spacing.s },
  muted: { color: colors.muted },
  code: { fontSize: 32, fontWeight: '700', letterSpacing: 6, color: colors.text, fontVariant: ['tabular-nums'] },
  rows: { gap: spacing.m },
  valid: { color: colors.muted, textAlign: 'center' },
}));
