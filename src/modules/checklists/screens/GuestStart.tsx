import { Redirect } from 'expo-router';
import { ActivityIndicator } from 'react-native';
import { useSession } from '../../../core/session';
import { Centered } from '../../../ui/components';
import { useColors } from '../../../ui/theme';
import { useSharedLists } from '../shareApi';
import { NoAccess } from './NoAccess';

/** Where the app starts for guests without an account: they only have what was shared with them. */
export function GuestStart() {
  const colors = useColors();
  const { user } = useSession();
  const lists = useSharedLists(user?.uid);
  if (lists.data.length > 0) return <Redirect href={{ pathname: '/lists/[id]', params: { id: lists.data[0].id } }} />;
  if (lists.loaded && !lists.fromCache) return <NoAccess />;
  return (
    <Centered>
      <ActivityIndicator color={colors.primary} />
    </Centered>
  );
}
