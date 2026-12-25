import Constants from 'expo-constants';
import { webHosts } from '../lib/links';
import { emulatorAddress } from './firebase';

/** Port of the Hosting emulator in firebase.json. */
const HOSTING_PORT = 5050;

const projectId: string = Constants.expoConfig?.extra?.firebase?.projectId ?? '';

/** Hosts whose links belong to this app, the one for new links first. */
export const linkHosts: string[] =
  emulatorAddress !== null
    ? [`${emulatorAddress}:${HOSTING_PORT}`]
    : (webHosts[projectId] ?? [`${projectId}.web.app`]);

/** Where the public pages are, without a slash at the end. */
export const webOrigin = `${emulatorAddress !== null ? 'http' : 'https'}://${linkHosts[0]}`;
