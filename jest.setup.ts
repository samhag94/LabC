/** Tests never touch the network: a request that is not mocked fails at once. */
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default,
);

global.fetch = jest.fn(() => Promise.reject(new Error('Nätverket är avstängt i testerna')));
