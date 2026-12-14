import { diag, DiagConsoleLogger, DiagLogLevel } from '@opentelemetry/api';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { PrometheusExporter } from '@opentelemetry/exporter-prometheus';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';

let sdk: NodeSDK | undefined;

export async function startTelemetry(defaults: {
  serviceName: string;
  metricsPort: number;
}): Promise<void> {
  if (sdk) {
    return;
  }

  if (process.env.OTEL_DIAG_LOG === 'true') {
    diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.INFO);
  }

  const serviceName =
    process.env.OTEL_SERVICE_NAME ?? defaults.serviceName;
  const metricsPort = Number(
    process.env.OTEL_METRICS_PORT ?? defaults.metricsPort,
  );
  const traceUrl =
    process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ??
    'http://127.0.0.1:4318/v1/traces';

  sdk = new NodeSDK({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: serviceName,
    }),
    traceExporter: new OTLPTraceExporter({
      url: traceUrl,
    }),
    metricReader: new PrometheusExporter({
      port: metricsPort,
    }),
    instrumentations: [
      getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-fs': { enabled: false },
      }),
    ],
  });

  await sdk.start();

  const shutdown = async () => {
    try {
      await sdk?.shutdown();
    } catch {
      // ignore shutdown errors during process exit
    }
  };

  process.once('SIGTERM', () => {
    void shutdown();
  });
  process.once('SIGINT', () => {
    void shutdown();
  });
}
