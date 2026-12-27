/**
 * Lightweight Event-Bound UI pub-sub bus.
 * Decouples producers (Node-RED WebSocket, Python API responses, local simulator)
 * from reactive React dashboard views.
 */
class FreshTrackEventBus {
  constructor() {
    this.listeners = new Map();
    this.wildcardListeners = new Set();
  }

  on(eventType, handler) {
    if (!this.listeners.has(eventType)) {
      this.listeners.set(eventType, new Set());
    }
    this.listeners.get(eventType).add(handler);
    return () => {
      this.listeners.get(eventType)?.delete(handler);
    };
  }

  onAny(handler) {
    this.wildcardListeners.add(handler);
    return () => {
      this.wildcardListeners.delete(handler);
    };
  }

  emit(event) {
    const fullEvent = {
      ...event,
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
    };

    this.listeners.get(fullEvent.type)?.forEach((handler) => handler(fullEvent));
    this.wildcardListeners.forEach((handler) => handler(fullEvent));

    return fullEvent;
  }
}

export const eventBus = new FreshTrackEventBus();