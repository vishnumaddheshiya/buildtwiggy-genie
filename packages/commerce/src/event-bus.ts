import { EventEmitter } from 'node:events';
import { DomainEvent } from '@twiggy/shared';

class TwiggyEventBus extends EventEmitter {
  emitDomainEvent(event: DomainEvent): void {
    this.emit('domain', event);
    this.emit(`user:${event.userId}`, event);
  }

  subscribeUser(userId: string, listener: (event: DomainEvent) => void): () => void {
    const channel = `user:${userId}`;
    this.on(channel, listener);
    return () => {
      this.off(channel, listener);
    };
  }
}

export const eventBus = new TwiggyEventBus();
eventBus.setMaxListeners(200);

