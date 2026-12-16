// Share the result card: Web Share API in the browser, Capacitor Share natively.
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled' | 'failed';

function toBase64(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] ?? '');
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * Native apps: save the PNG to the app's cache (private, cleaned up by the OS)
 * and hand its file path to the system share sheet.
 */
async function shareNative(blob: Blob, filename: string, title: string, text: string): Promise<ShareOutcome> {
  let uri: string;
  try {
    const written = await Filesystem.writeFile({ path: filename, data: await toBase64(blob), directory: Directory.Cache });
    uri = written.uri;
  } catch {
    // Could not save the picture: still let the player share the text.
    try {
      await Share.share({ title, text, dialogTitle: title });
      return 'shared';
    } catch {
      return 'cancelled';
    }
  }
  try {
    await Share.share({ title, text, files: [uri], dialogTitle: title });
    return 'shared';
  } catch {
    return 'cancelled';
  }
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((res) => canvas.toBlob(res, 'image/png'));
}

export async function shareCard(canvas: HTMLCanvasElement, filename: string, title: string, text: string): Promise<ShareOutcome> {
  const blob = await toBlob(canvas);
  if (!blob) return 'failed';
  if (Capacitor.isNativePlatform()) return shareNative(blob, filename, title, text);
  const file = new File([blob], filename, { type: 'image/png' });

  // Browser: Web Share with files (mobile Chrome/Safari).
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title, text });
      return 'shared';
    } catch (e) {
      return (e as Error).name === 'AbortError' ? 'cancelled' : 'failed';
    }
  }

  // Desktop fallback: download the PNG.
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}
