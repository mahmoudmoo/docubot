import type { ChatEvent } from '@docubot/shared';

/**
 * Incremental `text/event-stream` parser for `fetch` response bodies (EventSource cannot POST).
 * Feed it decoded text as it arrives; it returns every complete event. Comment lines (the
 * server's `: ping` heartbeats) and events with unparsable data are skipped.
 */
export class SseParser {
  private buffer = '';

  push(text: string): ChatEvent[] {
    this.buffer += text.replace(/\r\n?/g, '\n');
    const events: ChatEvent[] = [];
    let end = this.buffer.indexOf('\n\n');
    while (end !== -1) {
      const block = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 2);
      const event = parseBlock(block);
      if (event) {
        events.push(event);
      }
      end = this.buffer.indexOf('\n\n');
    }
    return events;
  }
}

function parseBlock(block: string): ChatEvent | undefined {
  let name = '';
  const data: string[] = [];
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) {
      name = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      data.push(line.slice(5).trimStart());
    }
  }
  if (name === '' || data.length === 0) {
    return undefined;
  }
  try {
    return { event: name, data: JSON.parse(data.join('\n')) as unknown } as ChatEvent;
  } catch {
    return undefined;
  }
}
