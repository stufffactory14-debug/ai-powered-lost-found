const { vectorProvider } = require("../config/vectorStore");

// Each operation gets its own signal. Diagnostic scripts may keep a client
// for much longer than one collection lookup + query or write.
function chromaDeadline(caller) {
  const timeout = AbortSignal.timeout(Number(process.env.CHROMA_TIMEOUT_MS) || 6000);
  return caller ? AbortSignal.any([caller, timeout]) : timeout;
}

function vectorDeadline(caller) {
  if (vectorProvider() !== "atlas") return chromaDeadline(caller);
  const timeout = AbortSignal.timeout(Number(process.env.ATLAS_VECTOR_TIMEOUT_MS) || 6000);
  return caller ? AbortSignal.any([caller, timeout]) : timeout;
}

// Only cancel disposable searches. Once a report is saved its indexing work
// must remain recoverable regardless of the browser connection.
function searchSignal(res) {
  const controller = new AbortController();
  res.once?.("close", () => {
    if (!res.writableEnded) controller.abort();
  });
  return controller.signal;
}

module.exports = { chromaDeadline, vectorDeadline, searchSignal };
