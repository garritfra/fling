import { Text, View } from 'react-native';
import { askForReminders, hasNotifications, useNotificationPermission } from '../../../core/notifications';
import { useToday } from '../../../core/useToday';
import { useI18n } from '../../../i18n';
import { addDays } from '../../../lib/days';
import { Calendar } from '../../../ui/Calendar';
import { Chip } from '../../../ui/components';
import { ActionRows, SheetPage } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';

/** Chooses when an entry is due. One tap is enough: `onChange` should leave the page. */
export function DuePage({
  value,
  onChange,
  onBack,
  onClose,
}: {
  value?: string;
  onChange: (dueOn: string | undefined) => void;
  onBack?: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const today = useToday();
  const tomorrow = addDays(today, 1);
  const notifications = useNotificationPermission();

  function choose(day: string) {
    onChange(day);
    askForReminders().catch((error) => console.warn('Could not ask for notifications', error));
  }

  return (
    <SheetPage title={t('due.title')} onBack={onBack} onClose={onClose}>
      <View style={styles.content}>
        <View style={styles.chips}>
          <Chip label={t('day.today')} selected={value === today} onPress={() => choose(today)} />
          <Chip label={t('day.tomorrow')} selected={value === tomorrow} onPress={() => choose(tomorrow)} />
        </View>
        <Calendar value={value} today={today} onChange={choose} />
        <Text style={styles.note}>{t('due.reminder')}</Text>
      </View>
      <ActionRows
        actions={[
          ...(hasNotifications && notifications.allowed === false
            ? [
                {
                  title: t('due.turnOn'),
                  detail: t('due.turnOnDetail'),
                  icon: 'notifications-off-outline' as const,
                  onPress: () => void notifications.change(),
                },
              ]
            : []),
          ...(value
            ? [{ title: t('due.remove'), icon: 'close-circle-outline' as const, danger: true, onPress: () => onChange(undefined) }]
            : []),
        ]}
      />
    </SheetPage>
  );
}

const useStyles = createStyles((colors) => ({
  content: { gap: spacing.s, marginBottom: spacing.s },
  chips: { flexDirection: 'row', gap: spacing.s },
  note: { fontSize: 13, color: colors.muted },
}));
