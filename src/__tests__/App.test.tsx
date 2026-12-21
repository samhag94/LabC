import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import App from '../../App';
import firepits from '../data/fallback/firepits.json';
import monuments from '../data/fallback/monuments.json';
import { mockFetch } from './mockFetch';

beforeEach(() => AsyncStorage.clear());

it('shows bundled counts offline and can retry', async () => {
  const urls = mockFetch(() => Promise.reject(new Error('offline')));
  await render(<App />);

  const button = await screen.findByText('Uppdatera');
  expect(screen.getByText(String(monuments.data.length))).toBeTruthy();
  expect(screen.getByText(String(firepits.data.length))).toBeTruthy();
  expect(screen.getAllByText(/Medföljande data/)).toHaveLength(5);
  expect(screen.getByText(/°C/)).toBeTruthy();

  const before = urls.length;
  await fireEvent.press(button);
  await waitFor(() => expect(urls.length).toBeGreaterThan(before));
  await screen.findByText('Uppdatera');
});
