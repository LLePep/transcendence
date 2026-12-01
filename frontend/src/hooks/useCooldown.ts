import { useState, useEffect, useCallback } from 'react';

/**
 * Shared second-by-second countdown timer hook (e.g. email resend cooldowns).
 */
export function useCooldown(initialSeconds = 0) {
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  const startCooldown = useCallback((seconds = 60) => {
    setSecondsLeft(seconds);
  }, []);

  return { secondsLeft, startCooldown };
}
