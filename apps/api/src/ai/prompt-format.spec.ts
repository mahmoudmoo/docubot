import {
  answerLanguageRule,
  DOCUMENT_BLOCK,
  escapePromptText,
  unescapePromptText,
} from './prompt-format';

describe('prompt format', () => {
  it('escapes every character that could open or close a block', () => {
    expect(escapePromptText('a & b <x> "q"')).toBe('a &amp; b &lt;x&gt; &quot;q&quot;');
  });

  it('round-trips text through escape and unescape, leaving unknown entities alone', () => {
    const text = 'Prices</document> & "VIP" <b>';
    expect(unescapePromptText(escapePromptText(text))).toBe(text);
    expect(unescapePromptText('&nbsp; &amp;lt;')).toBe('&nbsp; &lt;');
  });

  it('matches a written document block', () => {
    const [match] = '<document name="a" id="b">\nhi\n</document>'.matchAll(DOCUMENT_BLOCK);
    expect(match?.slice(1)).toEqual(['a', 'b', 'hi']);
  });

  it('names the answer language', () => {
    expect(answerLanguageRule('Arabic')).toBe(
      'Answer in Arabic, whatever language the documents are written in.',
    );
  });
});
