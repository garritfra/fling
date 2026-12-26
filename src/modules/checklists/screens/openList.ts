import { router } from 'expo-router';

/** Shows a list, `null` for the shopping list. Going back always leads to the shopping list, however many were open. */
export function openList(id: string | null, currentId: string | null): void {
  if (id === currentId) return;
  if (id === null) router.dismissTo('/');
  else if (currentId === null) router.push({ pathname: '/lists/[id]', params: { id } });
  else router.replace({ pathname: '/lists/[id]', params: { id } });
}
