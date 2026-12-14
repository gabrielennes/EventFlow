export type ProcessEventMessage = {
  id: string;
  type: string;
  source: string;
  payload: Record<string, unknown>;
};

export function isProcessEventMessage(
  value: unknown,
): value is ProcessEventMessage {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const message = value as Record<string, unknown>;

  return (
    typeof message.id === 'string' &&
    message.id.length > 0 &&
    typeof message.type === 'string' &&
    message.type.length > 0 &&
    typeof message.source === 'string' &&
    message.source.length > 0 &&
    typeof message.payload === 'object' &&
    message.payload !== null &&
    !Array.isArray(message.payload)
  );
}
