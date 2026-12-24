export interface PickedFile {
  name?: string;
  bytes: Uint8Array;
}

/** Opens the file dialog of the browser. `undefined` if the user closes it. */
export function pickFile(): Promise<PickedFile | undefined> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.oncancel = () => resolve(undefined);
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(undefined);
      file.arrayBuffer().then((buffer) => resolve({ name: file.name, bytes: new Uint8Array(buffer) }), reject);
    };
    input.click();
  });
}

/** Downloads the file. */
export async function saveFile(name: string, mimeType: string, content: Uint8Array | string): Promise<boolean> {
  const url = URL.createObjectURL(new Blob([content as BlobPart], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
