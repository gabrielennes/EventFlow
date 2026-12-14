import {
  context,
  propagation,
  SpanStatusCode,
  trace,
  type Span,
} from '@opentelemetry/api';

const tracer = trace.getTracer('eventflow-api');

export function startPublishSpan(eventId: string, eventType: string): Span {
  return tracer.startSpan('eventflow.publish', {
    attributes: {
      'messaging.system': 'rabbitmq',
      'messaging.destination.name': 'eventflow.events.process',
      'event.id': eventId,
      'event.type': eventType,
    },
  });
}

export function injectTraceHeaders(
  headers: Record<string, unknown>,
): Record<string, unknown> {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);

  return {
    ...headers,
    ...carrier,
  };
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
