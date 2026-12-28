import { useEffect, useRef } from 'react';

interface EventHandlers {
  settings?: (data: unknown) => void;
  library?: (data: unknown) => void;
  scan?: (data: unknown) => void;
}

export function useServerEvents(handlers: EventHandlers): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const events = new EventSource('/api/events');
    const settings = (event: Event) => handlersRef.current.settings?.(JSON.parse((event as MessageEvent).data));
    const library = (event: Event) => handlersRef.current.library?.(JSON.parse((event as MessageEvent).data));
    const scan = (event: Event) => handlersRef.current.scan?.(JSON.parse((event as MessageEvent).data));
    events.addEventListener('settings', settings);
    events.addEventListener('library', library);
    events.addEventListener('scan', scan);
    return () => {
      events.removeEventListener('settings', settings);
      events.removeEventListener('library', library);
      events.removeEventListener('scan', scan);
      events.close();
    };
  }, []);
}
