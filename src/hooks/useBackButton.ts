/** Lets Android's back button close something. iOS has no such button. */
import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';

/** While `isEnabled`, back calls `onBack` instead of leaving the app. */
export function useBackButton(isEnabled: boolean, onBack: () => void): void {
  const callback = useRef(onBack);
  useEffect(() => {
    callback.current = onBack;
  }, [onBack]);

  useEffect(() => {
    if (!isEnabled) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      callback.current();
      return true;
    });
    return () => subscription.remove();
  }, [isEnabled]);
}
