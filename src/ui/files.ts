import { Directory, File } from 'expo-file-system';

export interface PickedFile {
  /** Android does not always tell the name, e.g. for the “Downloads” shortcut. */
  name?: string;
  bytes: Uint8Array;
}

/** Opens the file picker of the system. `undefined` if the user closes it. */
export async function pickFile(): Promise<PickedFile | undefined> {
  const picked = await File.pickFileAsync();
  if (picked.canceled) return undefined;
  // The end of the address is either the name or only an internal number ("msf:1000").
  const { name } = picked.result;
  return { ...(/\.\w+$/.test(name) ? { name } : {}), bytes: await picked.result.bytes() };
}

/** Asks for a folder and saves the file there. `false` if the user closes the picker. */
export async function saveFile(name: string, mimeType: string, content: Uint8Array | string): Promise<boolean> {
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_PICKER_CANCELLED') return false;
    throw e;
  }
  folder.createFile(name, mimeType).write(content);
  return true;
}
