import { Directory, File } from 'expo-file-system';

export interface PickedFile {
  name: string;
  bytes: Uint8Array;
}

/** Opens the file picker of the system. `undefined` if the user closes it. */
export async function pickFile(): Promise<PickedFile | undefined> {
  const picked = await File.pickFileAsync();
  if (picked.canceled) return undefined;
  return { name: picked.result.name, bytes: await picked.result.bytes() };
}

/** Asks for a folder and saves the file there. `false` if the user closes the picker. */
export async function saveFile(name: string, mimeType: string, content: Uint8Array | string): Promise<boolean> {
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch {
    return false;
  }
  folder.createFile(name, mimeType).write(content);
  return true;
}
