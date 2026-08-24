import Voice, {
  type SpeechErrorEvent,
  type SpeechResultsEvent,
} from '@react-native-voice/voice';
import {requestMicPermission} from '../utils/permissions';

const SILENCE_DURATION_MS = 3000;
let cancelActiveTranscription: (() => Promise<void>) | null = null;

export async function transcribeAudio(
  onPartialTranscription?: (text: string) => void,
): Promise<string> {
  if (cancelActiveTranscription) {
    throw new Error('Speech recognition already active hai');
  }

  const hasPermission = await requestMicPermission();
  if (!hasPermission) {
    throw new Error('Microphone permission nahi mili');
  }

  return new Promise<string>((resolve, reject) => {
    let hasSettled = false;
    let latestTranscription = '';

    const finishSession = async (text?: string, error?: Error) => {
      if (hasSettled) {
        return;
      }
      hasSettled = true;

      let cleanupError: Error | undefined;
      try {
        await Voice.destroy();
      } catch (caughtError) {
        cleanupError =
          caughtError instanceof Error
            ? caughtError
            : new Error('Speech recognition cleanup fail ho gaya');
      } finally {
        Voice.removeAllListeners();
        if (cancelActiveTranscription === cancelSession) {
          cancelActiveTranscription = null;
        }
      }

      if (error || cleanupError) {
        reject(error ?? cleanupError);
      } else {
        resolve(text ?? '');
      }
    };

    const cancelSession = () =>
      finishSession(undefined, new Error('Speech recognition cancel ho gaya'));

    cancelActiveTranscription = cancelSession;

    Voice.onSpeechPartialResults = (event: SpeechResultsEvent) => {
      const partialTranscription = event.value?.[0]?.trim();
      if (partialTranscription) {
        latestTranscription = partialTranscription;
        onPartialTranscription?.(partialTranscription);
      }
    };

    Voice.onSpeechResults = (event: SpeechResultsEvent) => {
      const transcription = event.value?.[0]?.trim() || latestTranscription;
      if (!transcription) {
        finishSession(
          undefined,
          new Error('Awaaz samajh nahi aayi, dobara boliye'),
        ).catch(reject);
        return;
      }

      onPartialTranscription?.(transcription);
      finishSession(transcription).catch(reject);
    };

    Voice.onSpeechError = (event: SpeechErrorEvent) => {
      finishSession(
        undefined,
        new Error(event.error?.message || 'Speech recognition fail ho gaya'),
      ).catch(reject);
    };

    Voice.start('hi-IN', {
      EXTRA_PARTIAL_RESULTS: true,
      EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: SILENCE_DURATION_MS,
      EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS:
        SILENCE_DURATION_MS,
    }).catch(error => {
      finishSession(
        undefined,
        error instanceof Error
          ? error
          : new Error('Speech recognition start nahi ho paaya'),
      ).catch(reject);
    });
  });
}

export async function destroyStt(): Promise<void> {
  const cancelSession = cancelActiveTranscription;
  if (cancelSession) {
    await cancelSession();
    return;
  }

  try {
    await Voice.destroy();
  } finally {
    Voice.removeAllListeners();
  }
}
