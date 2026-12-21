import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { DemoPanel } from '../components/DemoPanel';
import { STICK_REACH, VirtualJoystick } from '../components/VirtualJoystick';
import { HUDDINGE_SPOTS } from '../constants/huddinge';

describe('DemoPanel', () => {
  const props = {
    weather: null, isTapToTeleport: false, hasMonumentsLeft: true,
    onWeatherChange: jest.fn(), onTapToTeleportChange: jest.fn(), onJumpNearMonument: jest.fn(), onJumpTo: jest.fn(),
    onAddSteps: jest.fn(), onReset: jest.fn(), onTurnOff: jest.fn(), onClose: jest.fn(),
  };
  beforeEach(() => jest.clearAllMocks());

  it('has live weather and all eight weather types', async () => {
    await render(<DemoPanel {...props} weather="snow" />);
    const choices = {
      'Live (SMHI)': null, Sol: 'clear', Halvklart: 'partly_cloudy', Molnigt: 'cloudy', Dimma: 'fog',
      Regn: 'rain', Skyfall: 'heavy_rain', Snö: 'snow', Åska: 'thunder',
    };
    for (const [label, category] of Object.entries(choices)) {
      await fireEvent.press(screen.getByText(label));
      expect(props.onWeatherChange).toHaveBeenLastCalledWith(category);
    }
    expect(screen.getByRole('button', { name: /Snö/, selected: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Live/, selected: false })).toBeTruthy();
  });

  it('jumps, adds steps and switches teleporting', async () => {
    await render(<DemoPanel {...props} />);
    await fireEvent.press(screen.getByText('Hoppa nära fornlämning'));
    expect(props.onJumpNearMonument).toHaveBeenCalled();
    for (const { name, location } of HUDDINGE_SPOTS) {
      await fireEvent.press(screen.getByText(name));
      expect(props.onJumpTo).toHaveBeenLastCalledWith(location);
    }
    await fireEvent.press(screen.getByText('+100 steg'));
    await fireEvent.press(screen.getByText('+1\u00A0000 steg'));
    expect(props.onAddSteps.mock.calls).toEqual([[100], [1000]]);
    await fireEvent(screen.getByLabelText('Tryck på kartan för att teleportera'), 'valueChange', true);
    expect(props.onTapToTeleportChange).toHaveBeenCalledWith(true);
  });

  it('can be hidden or turned off', async () => {
    await render(<DemoPanel {...props} />);
    await fireEvent.press(screen.getByLabelText('Dölj demopanelen'));
    expect(props.onClose).toHaveBeenCalled();
    await fireEvent(screen.getByLabelText('Demoläge på'), 'valueChange', false);
    expect(props.onTurnOff).toHaveBeenCalled();
  });

  it('asks before it deletes anything', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await render(<DemoPanel {...props} />);
    await fireEvent.press(screen.getByText('Nollställ framsteg'));
    expect(alert).toHaveBeenCalledWith('Nollställa framsteg?', expect.stringContaining('ångra'), expect.any(Array), expect.anything());
    const [cancel, confirm] = alert.mock.lastCall![2]!;
    expect(cancel).toMatchObject({ text: 'Avbryt', style: 'cancel' });
    expect(props.onReset).not.toHaveBeenCalled();
    confirm!.onPress!();
    expect(props.onReset).toHaveBeenCalledTimes(1);
  });

  it('says so when there is nothing left to discover', async () => {
    await render(<DemoPanel {...props} hasMonumentsLeft={false} />);
    await fireEvent.press(screen.getByText('Alla fornlämningar är upptäckta'));
    expect(props.onJumpNearMonument).not.toHaveBeenCalled();
  });
});

describe('VirtualJoystick', () => {
  const onSteer = jest.fn();
  const onSpeedChange = jest.fn();
  const CENTER = 60;
  let time = 0;

  /** A touch on the pad, `x` and `y` pixels from its middle. */
  const touch = (name: 'responderGrant' | 'responderMove' | 'responderRelease', x: number, y: number) => {
    time += 16;
    const at = {
      startPageX: CENTER, startPageY: CENTER, startTimeStamp: 1, previousPageX: CENTER, previousPageY: CENTER,
      previousTimeStamp: time - 16, currentPageX: CENTER + x, currentPageY: CENTER + y, currentTimeStamp: time, touchActive: true,
    };
    return fireEvent(screen.getByTestId('joystick'), name, {
      nativeEvent: { locationX: CENTER + x, locationY: CENTER + y, touches: [{}], changedTouches: [{}] },
      touchHistory: { numberActiveTouches: 1, indexOfSingleActiveTouch: 0, mostRecentTimeStamp: time, touchBank: [at] },
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    time = 0;
  });

  it('steers from where the thumb lands and stops when it lets go', async () => {
    await render(<VirtualJoystick speed="stroll" onSpeedChange={onSpeedChange} onSteer={onSteer} />);
    await touch('responderGrant', STICK_REACH, 0);
    expect(onSteer).toHaveBeenLastCalledWith({ x: 1, y: -0 });
    await touch('responderRelease', STICK_REACH, 0);
    expect(onSteer).toHaveBeenLastCalledWith({ x: 0, y: 0 });
  });

  it('has up as positive, a dead zone and a maximum', async () => {
    await render(<VirtualJoystick speed="stroll" onSpeedChange={onSpeedChange} onSteer={onSteer} />);
    await touch('responderGrant', 0, -STICK_REACH / 2);
    expect(onSteer.mock.lastCall![0].y).toBeCloseTo(0.5);
    await touch('responderGrant', 2, 2);
    expect(onSteer).toHaveBeenLastCalledWith({ x: 0, y: 0 });
    await touch('responderGrant', 300, 400);
    const { x, y } = onSteer.mock.lastCall![0];
    expect([x, y]).toEqual([expect.closeTo(0.6), expect.closeTo(-0.8)]);
  });

  it('follows the thumb when it moves', async () => {
    await render(<VirtualJoystick speed="stroll" onSpeedChange={onSpeedChange} onSteer={onSteer} />);
    await touch('responderGrant', 0, 0);
    await touch('responderMove', 0, -STICK_REACH);
    expect(onSteer.mock.lastCall![0].y).toBeCloseTo(1);
  });

  it('stops the walk if it disappears under the thumb', async () => {
    const view = await render(<VirtualJoystick speed="stroll" onSpeedChange={onSpeedChange} onSteer={onSteer} />);
    await touch('responderGrant', STICK_REACH, 0);
    await act(async () => view.unmount());
    expect(onSteer).toHaveBeenLastCalledWith({ x: 0, y: 0 });
  });

  it('switches between walking and exploring fast', async () => {
    await render(<VirtualJoystick speed="stroll" onSpeedChange={onSpeedChange} onSteer={onSteer} />);
    expect(screen.getByRole('radio', { name: 'Promenad', checked: true })).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Snabb utforskning'));
    expect(onSpeedChange).toHaveBeenCalledWith('fast');
  });
});
