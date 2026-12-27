import { router } from 'expo-router';
import { useSession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { Button } from '../../../ui/components';
import { ListMessage } from './ListMessage';

/** For the address of a list that is gone or belongs to others. Which of the two it is, is not for everyone to know. */
export function NoAccess() {
  const { t } = useI18n();
  const guest = useSession().status === 'guest';
  return (
    <ListMessage icon="alert-circle-outline" title={t('shareList.noAccess')} text={t('shareList.noAccessText')}>
      {guest ? (
        <Button title={t('nav.signIn')} onPress={() => router.push('/sign-in')} />
      ) : (
        <Button title={t('shareList.toShopping')} onPress={() => router.dismissTo('/')} />
      )}
    </ListMessage>
  );
}
