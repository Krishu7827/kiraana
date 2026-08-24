import React, {useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {destroyStt, transcribeAudio} from '../services/sttService';

type VoiceEntryState = 'idle' | 'listening' | 'processing';

type VoiceEntryButtonProps = {
  onTranscription?: (text: string) => void | Promise<void>;
};

const stateLabel: Record<VoiceEntryState, string> = {
  idle: 'Voice entry',
  listening: 'Listening...',
  processing: 'Processing...',
};

function VoiceEntryButton({onTranscription}: VoiceEntryButtonProps) {
  const [state, setState] = useState<VoiceEntryState>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const isMounted = useRef(true);

  useEffect(() => {
    return () => {
      isMounted.current = false;
      destroyStt().catch(error => {
        console.error('[voice-entry] STT cleanup failed', error);
      });
    };
  }, []);

  const handlePress = async () => {
    if (state === 'processing') {
      return;
    }

    if (state === 'listening') {
      await destroyStt();
      if (isMounted.current) {
        setState('idle');
        setMessage('Voice entry cancel ho gayi');
      }
      return;
    }

    setMessage(null);
    setState('listening');

    try {
      const transcription = await transcribeAudio(partialTranscription => {
        if (isMounted.current) {
          setMessage(partialTranscription);
        }
      });
      if (!isMounted.current) {
        return;
      }

      setState('processing');
      await onTranscription?.(transcription);

      if (isMounted.current) {
        setMessage(transcription);
        setState('idle');
      }
    } catch (error) {
      if (isMounted.current) {
        setMessage(
          error instanceof Error ? error.message : 'Voice entry fail ho gayi',
        );
        setState('idle');
      }
    }
  };

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityLabel={stateLabel[state]}
        accessibilityRole="button"
        accessibilityState={{busy: state === 'processing'}}
        disabled={state === 'processing'}
        onPress={() => {
          handlePress().catch(error => {
            console.error('[voice-entry] Button action failed', error);
          });
        }}
        style={({pressed}) => [
          styles.button,
          styles[state],
          pressed && styles.pressed,
        ]}>
        {state === 'processing' ? (
          <ActivityIndicator color="#ffffff" size="large" />
        ) : (
          <Text style={styles.icon}>{'\u{1F3A4}'}</Text>
        )}
      </Pressable>
      <Text style={[styles.label, state === 'listening' && styles.listeningLabel]}>
        {stateLabel[state]}
      </Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    marginTop: 24,
  },
  button: {
    alignItems: 'center',
    borderRadius: 38,
    height: 76,
    justifyContent: 'center',
    width: 76,
  },
  idle: {
    backgroundColor: '#176b52',
  },
  listening: {
    backgroundColor: '#b8322a',
  },
  processing: {
    backgroundColor: '#59635d',
  },
  pressed: {
    opacity: 0.78,
  },
  icon: {
    color: '#ffffff',
    fontSize: 34,
  },
  label: {
    color: '#59635d',
    fontSize: 14,
    fontWeight: '600',
    marginTop: 9,
  },
  listeningLabel: {
    color: '#b8322a',
  },
  message: {
    color: '#39413d',
    fontSize: 13,
    marginTop: 7,
    textAlign: 'center',
  },
});

export default VoiceEntryButton;
