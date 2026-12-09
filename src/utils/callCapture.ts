export interface CallCapturePayload {
  roomId: string;
  callType: 'audio' | 'video';
  durationSeconds: number;
  transcript: string;
  audioBase64?: string;
  audioMimeType?: string;
  audioUrl?: string;
  wasRecorded: boolean;
  wasTranscribed: boolean;
}

export function pickSupportedRecordingMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {}
  }
  return 'audio/webm';
}

export function getSpeechRecognitionConstructor(): any | null {
  if (typeof window === 'undefined') return null;
  return (
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition ||
    null
  );
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read recorded audio'));
    reader.readAsDataURL(blob);
  });
}
