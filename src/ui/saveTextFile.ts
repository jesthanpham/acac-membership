import { Platform, Share } from 'react-native';

/**
 * Hand the user a text file. On the web it downloads through a temporary link; the app has no other download
 * path. On a phone build there is no file picker to save to, so it opens the share sheet with the text.
 */
export async function saveTextFile(filename: string, text: string, mime = 'text/csv;charset=utf-8'): Promise<void> {
  if (Platform.OS !== 'web') {
    await Share.share({ title: filename, message: text });
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking at once can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
