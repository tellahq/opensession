/** How long to wait for a frame that may never come (a hidden tab draws none). */
const FRAME_TIMEOUT_MS = 100;

/**
 * Run `fn` once the browser has painted the next frame.
 *
 * A task posted from an input handler (a `setTimeout`, a `MessageChannel`
 * message, React's own scheduler for a transition) runs BEFORE the frame that
 * shows the input: Chrome drains it first. Posting from a frame callback
 * instead puts the task after that frame's paint. A hidden page paints no
 * frames, so a timeout stands in for one. Returns a cancel.
 */
export function afterNextPaint(fn: () => void): () => void {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
    fn();
  };
  const frame = requestAnimationFrame(() => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      run();
    };
    channel.port2.postMessage(null);
  });
  const timeout = setTimeout(run, FRAME_TIMEOUT_MS);
  return () => {
    done = true;
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
  };
}
