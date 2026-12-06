import { Readable } from 'node:stream';

import { isWidgetPath, setWidgetCorsHeaders, widgetBodyParser } from './widget-cors';

import type { Request, Response } from 'express';

/** A JSON request stream Express' parser can read. */
function jsonRequest(body: string): Request {
  const req = Readable.from([Buffer.from(body)]) as unknown as Request & Record<string, unknown>;
  req.headers = {
    'content-type': 'application/json',
    'content-length': String(Buffer.byteLength(body)),
  };
  req.method = 'POST';
  req.url = '/public/bots/x/chat';
  return req;
}

function fakeResponse() {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(value: unknown) {
      res.body = value;
      return res;
    },
  };
  return res;
}

describe('widget-cors', () => {
  it('recognises widget paths only', () => {
    expect(isWidgetPath('/public/bots/bot_x/config')).toBe(true);
    expect(isWidgetPath('/publicity')).toBe(false);
    expect(isWidgetPath('/chat/playground')).toBe(false);
  });

  it('echoes the origin and exposes Retry-After, without credentials', () => {
    const headers: Record<string, string> = {};
    setWidgetCorsHeaders(
      {
        setHeader: (name: string, value: string) => {
          Object.assign(headers, { [name]: value });
        },
      } as unknown as Response,
      'https://smilecare.example',
    );
    expect(headers).toEqual({
      'Access-Control-Allow-Origin': 'https://smilecare.example',
      'Access-Control-Expose-Headers': 'Retry-After',
    });
  });

  it('parses a small JSON body', async () => {
    const req = jsonRequest(JSON.stringify({ message: 'hi' }));
    const res = fakeResponse();
    const error = await new Promise<unknown>((resolve) => {
      widgetBodyParser(req, res as unknown as Response, resolve);
    });
    expect(error).toBeUndefined();
    expect(req.body).toEqual({ message: 'hi' });
  });

  it('answers 413 PAYLOAD_TOO_LARGE above 8 KB', async () => {
    const req = jsonRequest(JSON.stringify({ message: 'a'.repeat(9000) }));
    const res = fakeResponse();
    const next = jest.fn();
    widgetBodyParser(req, res as unknown as Response, next);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(413);
    expect(res.body).toMatchObject({ error: { code: 'PAYLOAD_TOO_LARGE' } });
  });

  it('passes other parser errors on to Nest', async () => {
    const req = jsonRequest('{not json');
    const error = await new Promise<unknown>((resolve) => {
      widgetBodyParser(req, fakeResponse() as unknown as Response, resolve);
    });
    expect(error).toBeInstanceOf(Error);
  });
});
