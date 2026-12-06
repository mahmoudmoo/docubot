import { NO_ANSWER_MARKER } from '../ai/prompt-format';

/**
 * Sits between the model stream and the client and swallows the `[[NO_ANSWER]]` marker.
 *
 * The model announces "the context does not answer this" by replying with the marker, which
 * arrives split into arbitrary pieces. While the output so far could still be the marker it is
 * held back; as soon as it cannot be, everything held is released and later pieces pass straight
 * through. So a real answer streams with at most a few characters of delay, and the marker never
 * reaches the visitor.
 */
export class NoAnswerFilter {
  private held = '';
  private released = false;
  private answer = '';

  /** Feeds one model piece; returns the text to send now (possibly empty). */
  push(piece: string): string {
    if (this.released) {
      this.answer += piece;
      return piece;
    }
    this.held += piece;
    const start = this.held.trimStart();
    if (NO_ANSWER_MARKER.startsWith(start) || start.startsWith(NO_ANSWER_MARKER)) {
      return '';
    }
    this.released = true;
    this.answer = this.held;
    return this.held;
  }

  /**
   * Ends the stream. `noAnswer` is true when the model replied with the marker or with nothing
   * at all (both mean there is no grounded answer to show).
   */
  end(): { noAnswer: boolean; answer: string } {
    if (this.released) {
      return { noAnswer: false, answer: this.answer };
    }
    return { noAnswer: true, answer: '' };
  }
}
