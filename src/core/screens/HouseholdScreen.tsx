import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Household, Invite, WithId } from '../../../schema';
import { useI18n } from '../../i18n';
import { nextAdmin, openInvites, residentsOf, type Resident } from '../../lib/households';
import { joinPath } from '../../lib/links';
import { serverErrorText, serverProblem } from '../../lib/serverErrors';
import { offerUndo } from '../../lib/undo';
import { modules } from '../../modules';
import { Button, Card, Row, Section, SwitchRow } from '../../ui/components';
import { confirm, notify } from '../../ui/confirm';
import { QrCode } from '../../ui/QrCode';
import { shareLink } from '../../ui/share';
import { ActionRows, afterClosing, NamePage, NameSheet, SheetFrame, SheetPage } from '../../ui/sheets';
import { createStyles, spacing, useColors } from '../../ui/theme';
import {
  addPerson,
  canOpenHousehold,
  createHousehold,
  createInvite,
  inviteCode,
  leaveHousehold,
  renameHousehold,
  revokeInvite,
  setModuleActive,
  useOwnInvites,
} from '../household';
import { useReadySession } from '../session';
import { useNow } from '../useNow';
import { webOrigin } from '../webOrigin';
import { FeedbackLink } from './FeedbackLink';
import { PersonSheet } from './PersonSheet';

/** What is open above the screen. Only one at a time. */
type Open =
  | { sheet: 'households' | 'newHousehold' | 'add' | 'guest' | 'rename' }
  | { sheet: 'person'; key: string }
  | { sheet: 'invite'; invite: WithId<Invite> };

/** Further steps of a sheet, and where the back button leads. */
const PREVIOUS: Partial<Record<Open['sheet'], Open>> = {
  newHousehold: { sheet: 'households' },
  guest: { sheet: 'add' },
};

/**
 * Everything about the open household: who belongs to it and what it uses. Its name at the top
 * switches to another household. What belongs to the device or the account is in the settings.
 */
export function HouseholdScreen() {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { user, households, household, setActiveHousehold, me, people } = useReadySession();
  const ownInvites = useOwnInvites(user.uid).data;
  const now = useNow();
  const invites = openInvites(ownInvites, household.id, now);
  const [open, setOpen] = useState<Open | null>(null);
  const [inviting, setInviting] = useState(false);
  /** A switch is being prepared. */
  const [switching, setSwitching] = useState(false);

  const close = () => setOpen(null);
  const previous = open ? PREVIOUS[open.sheet] : undefined;
  const back = previous && (() => setOpen(previous));

  /** Switches the active household; `false` if it cannot be opened right now. */
  async function switchTo(target: WithId<Household>): Promise<boolean> {
    setSwitching(true);
    try {
      const { canOpen, error } = await canOpenHousehold(target.id, user.uid);
      if (!canOpen) {
        notify(
          t('household.switchFailed'),
          serverProblem(error) === 'offline' ? t('household.switchFailedText', { name: target.name }) : serverErrorText(error),
        );
        return false;
      }
      setActiveHousehold(target.id);
      return true;
    } finally {
      setSwitching(false);
    }
  }

  const shortCode = open?.sheet === 'invite' ? inviteCode(open.invite, ownInvites, now) : undefined;
  const residents = residentsOf(household, people, user.uid);
  const selected = open?.sheet === 'person' ? residents.find((r) => r.key === open.key) : undefined;
  const guests = residents.filter((r) => r.role === 'guest').length;
  const summary = [
    t('household.members', { count: residents.length - guests }),
    guests > 0 && t('household.guests', { count: guests }),
  ]
    .filter(Boolean)
    .join(' · ');

  const nextHousehold = households.find((h) => h.id !== household.id);

  function confirmLeave(next: WithId<Household>) {
    const successor = nextAdmin(household, user.uid);
    const successorName = people.find((p) => p.uid === successor)?.displayName ?? t('household.unnamed');
    confirm({
      title: t('household.leaveTitle', { name: household.name }),
      text:
        household.memberUids.length === 1
          ? t('household.leaveLast')
          : [t('household.leaveText'), successor ? t('household.leaveSuccessor', { name: successorName }) : '']
              .filter(Boolean)
              .join('\n\n'),
      action: t('household.leave'),
      onConfirm: async () => {
        if (await switchTo(next)) leaveHousehold(household, user.uid);
      },
    });
  }

  function residentName({ uid, person }: Resident): string {
    const name = person?.displayName ?? t('household.unnamed');
    return uid === user.uid ? t('household.you', { name }) : name;
  }

  const roleNames: Record<Resident['role'], string> = {
    admin: t('household.roleAdmin'),
    member: t('household.roleMember'),
    guest: t('household.roleGuest'),
  };

  async function invitePerson() {
    setInviting(true);
    try {
      const invite = await createInvite(household, user.uid, me.displayName);
      // Whoever has closed the sheet meanwhile finds the invitation in the list.
      setOpen((current) => (current?.sheet === 'add' ? { sheet: 'invite', invite } : current));
    } catch (error) {
      console.warn('Could not create the invitation', error);
      notify(t('invite.failed'), serverErrorText(error));
    } finally {
      setInviting(false);
    }
  }

  const locale = language === 'de' ? 'de-DE' : 'en-GB';
  const date = (invite: Invite) =>
    new Date(invite.expiresAt.toMillis()).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const time = (invite: Invite) =>
    new Date(invite.expiresAt.toMillis()).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });

  const initial = (name: string) => [...name.trim()][0]?.toUpperCase();

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Pressable
            style={({ pressed }) => [styles.switcher, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('household.switch', { name: household.name })}
            onPress={() => setOpen({ sheet: 'households' })}
          >
            <Text style={styles.title} numberOfLines={1}>
              {household.name}
            </Text>
            <Ionicons name="chevron-down" size={22} color={colors.muted} />
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.settings, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('nav.settings')}
            onPress={() => router.push('/settings')}
          >
            <Ionicons name="settings-outline" size={24} color={colors.text} />
          </Pressable>
        </View>
        <Text style={styles.summary}>{summary}</Text>

        <Section title={t('household.people')}>
          <Card>
            {residents.map((resident) => (
              <Row
                key={resident.key}
                title={residentName(resident)}
                detail={roleNames[resident.role]}
                leading={
                  <View style={styles.avatar}>
                    {resident.person ? (
                      <Text style={styles.avatarText}>{initial(resident.person.displayName)}</Text>
                    ) : (
                      <Ionicons name="person-outline" size={18} color={colors.muted} />
                    )}
                  </View>
                }
                chevron
                onPress={() => setOpen({ sheet: 'person', key: resident.key })}
              />
            ))}
            {invites.map((invite) => (
              <Row
                key={invite.id}
                title={t('invite.open')}
                detail={t('invite.openUntil', { date: date(invite) })}
                leading={
                  <View style={styles.avatar}>
                    <Ionicons name="mail-outline" size={18} color={colors.muted} />
                  </View>
                }
                chevron
                onPress={() => setOpen({ sheet: 'invite', invite })}
              />
            ))}
            <Row
              title={t('household.addSomeone')}
              tone="accent"
              leading={
                <View style={styles.avatar}>
                  <Ionicons name="add" size={22} color={colors.primary} />
                </View>
              }
              onPress={() => setOpen({ sheet: 'add' })}
            />
          </Card>
        </Section>

        <Section title={t('household.modules')}>
          <Card>
            {/* The shopping list is the start tab and always active. */}
            {modules
              .filter((m) => m.route !== 'index')
              .map((m) => {
                const active = household.activeModules.includes(m.id);
                return (
                  <SwitchRow
                    key={m.id}
                    title={t(m.titleKey)}
                    detail={t('household.moduleText', { name: t(m.titleKey) })}
                    icon={m.icon}
                    value={active}
                    onChange={(value) => setModuleActive(household.id, m.id, value)}
                  />
                );
              })}
          </Card>
        </Section>

        <Card>
          <Row title={t('household.rename')} icon="pencil-outline" chevron onPress={() => setOpen({ sheet: 'rename' })} />
          <Row
            title={t('household.leaveNamed', { name: household.name })}
            detail={nextHousehold ? undefined : t('household.onlyOne')}
            icon="exit-outline"
            tone="danger"
            disabled={!nextHousehold || switching}
            onPress={() => nextHousehold && confirmLeave(nextHousehold)}
          />
        </Card>
        <FeedbackLink />
      </ScrollView>

      {/* One frame for all of them, so that a further step does not slide in again. */}
      {open && open.sheet !== 'rename' && open.sheet !== 'person' && (
        <SheetFrame onBack={back} onClose={close}>
          {open.sheet === 'households' && (
            <SheetPage title={t('household.mine')} onClose={close}>
              <View style={styles.sheetRows}>
                <Card>
                  {households.map((h) => {
                    const active = h.id === household.id;
                    return (
                      <Row
                        key={h.id}
                        title={h.name}
                        leading={
                          <View style={styles.avatar}>
                            <Text style={styles.avatarText}>{initial(h.name)}</Text>
                          </View>
                        }
                        trailing={active ? <Ionicons name="checkmark" size={22} color={colors.primary} /> : undefined}
                        accessibilityRole="radio"
                        checked={active}
                        disabled={switching}
                        onPress={async () => {
                          if (active || (await switchTo(h))) close();
                        }}
                      />
                    );
                  })}
                </Card>
                <Card>
                  <Row
                    title={t('household.new')}
                    icon="add"
                    tone="accent"
                    chevron
                    onPress={() => setOpen({ sheet: 'newHousehold' })}
                  />
                  <Row
                    title={t('household.joinWithCode')}
                    icon="enter-outline"
                    tone="accent"
                    chevron
                    onPress={() => {
                      close();
                      afterClosing(() => router.push('/join'));
                    }}
                  />
                </Card>
              </View>
            </SheetPage>
          )}
          {open.sheet === 'newHousehold' && (
            <NamePage
              title={t('household.new')}
              value=""
              onSave={(name) => setActiveHousehold(createHousehold(user.uid, me.displayName, name))}
              onBack={back}
              onClose={close}
            />
          )}
          {open.sheet === 'add' && (
            <SheetPage title={t('household.addSomeone')} onClose={close}>
              <Card>
                <Row
                  title={t('household.invite')}
                  detail={t('household.inviteText')}
                  icon="mail-outline"
                  chevron
                  loading={inviting}
                  onPress={invitePerson}
                />
                <Row
                  title={t('household.addGuest')}
                  detail={t('household.addGuestText')}
                  icon="person-add-outline"
                  chevron
                  disabled={inviting}
                  onPress={() => setOpen({ sheet: 'guest' })}
                />
              </Card>
            </SheetPage>
          )}
          {open.sheet === 'guest' && (
            <NamePage
              title={t('household.addGuest')}
              value=""
              onSave={(displayName) => addPerson(household.id, { displayName })}
              onBack={back}
              onClose={close}
            />
          )}
          {open.sheet === 'invite' && (
            <SheetPage
              title={t('invite.sheetTitle')}
              subtitle={t('invite.to', { name: household.name })}
              onClose={close}
              footer={
                <Button
                  title={t('invite.send')}
                  onPress={() =>
                    void shareLink(t('invite.message', { name: household.name }), webOrigin + joinPath(open.invite.id))
                  }
                />
              }
            >
              <View style={styles.invite}>
                <QrCode value={webOrigin + joinPath(open.invite.id)} label={t('invite.qrCode')} />
                <Text style={styles.scan}>{t('invite.scan')}</Text>
                {shortCode && (
                  <>
                    <Text style={styles.muted}>{t('invite.orCode', { time: time(shortCode) })}</Text>
                    <Text style={styles.code} selectable>
                      {shortCode.id}
                    </Text>
                  </>
                )}
                <Text style={styles.valid}>{t('invite.validUntil', { date: date(open.invite) })}</Text>
              </View>
              <ActionRows
                actions={[
                  {
                    title: t('invite.revoke'),
                    icon: 'close-circle-outline',
                    danger: true,
                    onPress: () => {
                      offerUndo(t('invite.revoked'), revokeInvite(open.invite, shortCode));
                      close();
                    },
                  },
                ]}
              />
            </SheetPage>
          )}
        </SheetFrame>
      )}
      {open?.sheet === 'rename' && (
        <NameSheet
          title={t('household.rename')}
          value={household.name}
          onSave={(name) => renameHousehold(household.id, name)}
          onClose={close}
        />
      )}
      {selected && (
        <PersonSheet key={selected.key} household={household} resident={selected} ownUid={user.uid} onClose={close} />
      )}
    </SafeAreaView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, paddingBottom: 80 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.s },
  switcher: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 48 },
  title: { flexShrink: 1, fontSize: 28, fontWeight: '700', color: colors.text },
  settings: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginRight: -spacing.m },
  pressed: { opacity: 0.6 },
  summary: { color: colors.muted, fontSize: 15, marginBottom: spacing.xl },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  avatarText: { fontSize: 16, fontWeight: '600', color: colors.primary },
  sheetRows: { gap: spacing.m },
  invite: { alignItems: 'center', gap: spacing.s, paddingBottom: spacing.xl },
  scan: { fontSize: 16, color: colors.text, marginBottom: spacing.s },
  valid: { color: colors.muted, textAlign: 'center' },
  code: { fontSize: 32, fontWeight: '700', letterSpacing: 6, color: colors.text, fontVariant: ['tabular-nums'] },
  muted: { color: colors.muted },
}));
