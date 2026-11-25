interface StreamEvent {
  event: string;
  id?: string;
  data: string;
}

export async function readNotificationStream(
  body: ReadableStream<Uint8Array>,
  onActivity: () => void,
  onEvent: (event: StreamEvent) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let event = 'message';
  let id: string | undefined;
  let data: string[] = [];

  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return;
      onActivity();
      pending += decoder.decode(chunk.value, { stream: true });
      let end = pending.indexOf('\n');
      while (end >= 0) {
        const line = pending.slice(0, end).replace(/\r$/, '');
        pending = pending.slice(end + 1);
        if (!line) {
          if (data.length) onEvent({ event, id, data: data.join('\n') });
          event = 'message';
          id = undefined;
          data = [];
        } else {
          const colon = line.indexOf(':');
          const field = colon < 0 ? line : line.slice(0, colon);
          const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '');
          if (field === 'event') event = value;
          if (field === 'id' && /^\d+$/.test(value)) id = value;
          if (field === 'data') data.push(value);
        }
        end = pending.indexOf('\n');
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
