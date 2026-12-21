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
