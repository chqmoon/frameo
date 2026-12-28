import { EventEmitter } from 'node:events';

export type FrameoEvent =
  | { type: 'settings'; data: unknown }
  | { type: 'library'; data: unknown }
  | { type: 'scan'; data: unknown };

class EventBus extends EventEmitter {
  publish(event: FrameoEvent): void {
    this.emit('frameo-event', event);
  }
}

export const eventBus = new EventBus();
eventBus.setMaxListeners(100);
