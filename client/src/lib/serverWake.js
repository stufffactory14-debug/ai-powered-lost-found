// Only the public health check can be retried. Never replay an application request.
export function createServerWake(probe, notify) {
  let readyUntil = 0;
  let pending;

  async function check() {
    const slow = setTimeout(() => notify("waiting"), 1500);
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const { data } = await probe();
          if (data?.success === true) {
            readyUntil = Date.now() + 10 * 60_000;
            notify("ready");
            return;
          }
        } catch (error) {
          const status = error.response?.status;
          if (status && status < 500) break;
        }
        if (!attempt) await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      notify("offline");
      throw new Error("The server is unavailable. Your request was not sent.");
    } finally {
      clearTimeout(slow);
      pending = undefined;
    }
  }

  return function wake() {
    if (Date.now() < readyUntil) return Promise.resolve();
    pending ??= check();
    return pending;
  };
}
