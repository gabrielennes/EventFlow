import { describe, expect, it, vi } from 'vitest';

vi.mock('@opentelemetry/api', () => {
  const add = vi.fn();
  return {
    metrics: {
      getMeter: () => ({
        createCounter: () => ({ add }),
      }),
    },
    __mockAdd: add,
  };
});

describe('MetricsService', () => {
  it('should record published events', async () => {
    const api = await import('@opentelemetry/api');
    const { MetricsService } = await import('./metrics.service.js');
    const service = new MetricsService();

    service.recordPublished('order.created');

    expect((api as unknown as { __mockAdd: ReturnType<typeof vi.fn> }).__mockAdd).toHaveBeenCalledWith(
      1,
      { event_type: 'order.created' },
    );
  });
});
