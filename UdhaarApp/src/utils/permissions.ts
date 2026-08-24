import {PermissionsAndroid, Platform} from 'react-native';

export async function requestMicPermission(): Promise<boolean> {
  if (Platform.OS !== 'android' || Platform.Version < 23) {
    return true;
  }

  const permission = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
  const alreadyGranted = await PermissionsAndroid.check(permission);

  if (alreadyGranted) {
    return true;
  }

  const result = await PermissionsAndroid.request(permission, {
    title: 'Microphone permission',
    message: 'Voice entry ke liye microphone access zaroori hai.',
    buttonPositive: 'Allow',
    buttonNegative: 'Cancel',
  });

  return result === PermissionsAndroid.RESULTS.GRANTED;
}
