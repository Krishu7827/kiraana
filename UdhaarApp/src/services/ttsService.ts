import Tts from 'react-native-tts';

let initialization: Promise<void> | null = null;
let speechQueue = Promise.resolve();

const initializeTts = (): Promise<void> => {
  if (!initialization) {
    initialization = Tts.getInitStatus()
      .then(() => Tts.setDefaultLanguage('hi-IN'))
      .then(() => undefined)
      .catch(error => {
        initialization = null;
        throw error;
      });
  }
  return initialization;
};

const speakUtterance = async (text: string): Promise<void> => {
  await initializeTts();

  return new Promise<void>((resolve, reject) => {
    let hasSettled = false;
    let subscriptions: Array<{remove: () => void}> = [];

    const removeListeners = () => {
      subscriptions.forEach(subscription => subscription.remove());
      subscriptions = [];
    };

    const settle = (error?: Error) => {
      if (hasSettled) {
        return;
      }
      hasSettled = true;
      removeListeners();
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    };

    const handleFinish = () => settle();
    const handleError = () => settle(new Error('Text to speech fail ho gaya'));
    const handleCancel = () =>
      settle(new Error('Text to speech cancel ho gaya'));

    subscriptions = [
      Tts.addListener('tts-finish', handleFinish),
      Tts.addListener('tts-error', handleError),
      Tts.addListener('tts-cancel', handleCancel),
    ];

    Promise.resolve(Tts.speak(text)).catch(error => {
      settle(
        error instanceof Error
          ? error
          : new Error('Text to speech start nahi ho paaya'),
      );
    });
  });
};

export const speak = (text: string): Promise<void> => {
  const phrase = text.trim();
  if (!phrase) {
    return Promise.resolve();
  }

  const queuedSpeech = speechQueue.then(() => speakUtterance(phrase));
  speechQueue = queuedSpeech.catch(() => undefined);
  return queuedSpeech;
};

const shouldSpeakBuffer = (buffer: string): boolean =>
  /[.!?।]\s*$/.test(buffer) || buffer.length >= 80;

export async function speakStream(
  chunks: AsyncGenerator<string>,
): Promise<void> {
  let buffer = '';

  for await (const chunk of chunks) {
    buffer += chunk;
    if (!shouldSpeakBuffer(buffer)) {
      continue;
    }

    await speak(buffer);
    buffer = '';
  }

  if (buffer.trim()) {
    await speak(buffer);
  }
}
