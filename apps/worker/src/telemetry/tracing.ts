import {
  context,
  propagation,
  SpanStatusCode,
  trace,
  type Context,
  type Span,
} from '@opentelemetry/api';

const tracer = trace.getTracer('eventflow-worker');

export function extractParentContext(
  headers: Record<string, unknown> | undefined,
): Context {
  const carrier: Record<string, string> = {};

  for (const [key, value] of Object.entries(headers ?? {})) {
    if (typeof value === 'string') {
      carrier[key] = value;
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      carrier[key] = String(value);
    }
  }

  return propagation.extract(context.active(), carrier);
}

export function startProcessSpan(
  parentContext: Context,
  attributes: {
    eventId?: string;
    attempt: number;
  },
): Span {
  return tracer.startSpan(
    'eventflow.process',
    {
      attributes: {
        'messaging.system': 'rabbitmq',
        'messaging.destination.name': 'eventflow.events.process',
        'messaging.operation': 'process',
        'event.id': attributes.eventId ?? 'unknown',
        'event.attempt': attributes.attempt,
      },
    },
    parentContext,
  );
}

export function endSpanOk(span: Span): void {
  span.setStatus({ code: SpanStatusCode.OK });
  span.end();
}

export function endSpanError(span: Span, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  span.recordException(message);
  span.setStatus({ code: SpanStatusCode.ERROR, message });
  span.end();
}

export async function withSpanContext<T>(
  parentContext: Context,
  span: Span,
  fn: () => Promise<T>,
): Promise<T> {
  return context.with(trace.setSpan(parentContext, span), fn);
}
