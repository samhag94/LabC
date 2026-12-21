/** Tests never touch the network: a request that is not mocked fails at once. */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default,
);

/** A plain view that records what the app sends to the map. */
jest.mock('react-native-webview', () => {
  const { createElement, useImperativeHandle } = require('react');
  const { View } = require('react-native');
  const postMessage = jest.fn();
  const WebView = ({ ref, ...props }: { ref?: unknown }) => {
    useImperativeHandle(ref, () => ({ postMessage }));
    return createElement(View, props);
  };
  return { WebView, postMessage };
});

global.fetch = jest.fn(() => Promise.reject(new Error('Nätverket är avstängt i testerna')));

/**
 * A phone where permission has not been asked for and nothing is measured.
 * `position`, `heading` and `steps` in the tests call the saved listeners.
 */
jest.mock('expo-location', () => {
  const undetermined = { granted: false, canAskAgain: true, status: 'undetermined' };
  const granted = { granted: true, canAskAgain: true, status: 'granted' };
  return {
    Accuracy: { High: 4 },
    getForegroundPermissionsAsync: jest.fn(async () => undetermined),
    requestForegroundPermissionsAsync: jest.fn(async () => granted),
    hasServicesEnabledAsync: jest.fn(async () => true),
    watchPositionAsync: jest.fn(async () => ({ remove: jest.fn() })),
    watchHeadingAsync: jest.fn(async () => ({ remove: jest.fn() })),
  };
});

jest.mock('expo-sensors', () => ({
  Pedometer: {
    isAvailableAsync: jest.fn(async () => true),
    getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
    requestPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
    watchStepCount: jest.fn(() => ({ remove: jest.fn() })),
  },
}));

jest.mock('expo-haptics', () => ({
  NotificationFeedbackType: { Success: 'success' },
  ImpactFeedbackStyle: { Medium: 'medium' },
  notificationAsync: jest.fn(async () => {}),
  impactAsync: jest.fn(async () => {}),
}));
