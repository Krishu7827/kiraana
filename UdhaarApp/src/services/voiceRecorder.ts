import AudioRecorderPlayer from 'react-native-audio-recorder-player';
import {requestMicPermission} from '../utils/permissions';

const SILENCE_THRESHOLD_DB = -40;
const SILENCE_DURATION_MS = 1800;

let isRecording = false;
let silenceStartedAt: number | null = null;
let lastRecordingUri: string | null = null;
let pendingStop: Promise<string> | null = null;

export async function startRecording(): Promise<void> {
  if (isRecording || pendingStop) {
    throw new Error('Recording already active hai');
  }

  const hasPermission = await requestMicPermission();
  if (!hasPermission) {
    throw new Error('Microphone permission nahi mili');
  }

  silenceStartedAt = null;
  lastRecordingUri = null;
  AudioRecorderPlayer.setSubscriptionDuration(0.1);

  const recordingUri = await AudioRecorderPlayer.startRecorder(
    undefined,
    undefined,
    true,
  );

  isRecording = true;
  lastRecordingUri = recordingUri;

  AudioRecorderPlayer.addRecordBackListener(recordingMeta => {
    if (!isRecording || recordingMeta.currentMetering === undefined) {
      return;
    }

    if (recordingMeta.currentMetering < SILENCE_THRESHOLD_DB) {
      silenceStartedAt ??= Date.now();

      if (Date.now() - silenceStartedAt >= SILENCE_DURATION_MS) {
        stopRecording().catch(error => {
          console.error('[voice-recorder] Auto-stop failed', error);
        });
      }
      return;
    }

    silenceStartedAt = null;
  });
}

export async function stopRecording(): Promise<string> {
  if (pendingStop) {
    return pendingStop;
  }

  if (!isRecording) {
    if (lastRecordingUri) {
      return lastRecordingUri;
    }

    throw new Error('Koi recording active nahi hai');
  }

  isRecording = false;
  silenceStartedAt = null;
  AudioRecorderPlayer.removeRecordBackListener();

  pendingStop = AudioRecorderPlayer.stopRecorder()
    .then(recordingUri => {
      lastRecordingUri = recordingUri;
      return recordingUri;
    })
    .finally(() => {
      pendingStop = null;
    });

  return pendingStop;
}
