// Share the result card: Web Share API in the browser, Capacitor Share natively.
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled' | 'failed';

function toBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((res) => canvas.toBlob(res, 'image/png'));
}

export async function shareCard(canvas: HTMLCanvasElement, filename: string, title: string, text: string): Promise<ShareOutcome> {
  const blob = await toBlob(canvas);
  if (!blob) return 'failed';
  const file = new File([blob], filename, { type: 'image/png' });

  // Web Share with files (mobile Chrome/Safari, and iOS WKWebView).
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title, text });
      return 'shared';
    } catch (e) {
      return (e as Error).name === 'AbortError' ? 'cancelled' : 'failed';
    }
  }

  if (Capacitor.isNativePlatform()) {
    // TODO(M4): sharing the PNG natively needs a file path, i.e. @capacitor/filesystem
    // (not on the allowed dependency list yet). Until then share the text only.
    try {
      await Share.share({ title, text, dialogTitle: title });
      return 'shared';
    } catch {
      return 'cancelled';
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
