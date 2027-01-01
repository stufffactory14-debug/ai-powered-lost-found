import { useEffect, useState } from "react";
import { wakeServer } from "../lib/axios";

export default function ServerStatus() {
  const [status, setStatus] = useState("ready");

  useEffect(() => {
    const update = (event) => setStatus(event.detail);
    window.addEventListener("server:status", update);
    return () => window.removeEventListener("server:status", update);
  }, []);

  if (status === "ready") return null;
  return (
    <div className="fixed inset-x-4 bottom-4 z-[100] mx-auto max-w-lg rounded-lg bg-slate-900 p-4 text-sm text-white shadow-lg" role="status">
      {status === "waiting" && "Connecting to the server. After a period of inactivity this can take about a minute."}
      {status === "offline" && <>
        The server didn’t respond. Your action wasn’t sent.{" "}
        <button className="font-semibold underline" type="button" onClick={async () => {
          setStatus("waiting");
          try {
            await wakeServer();
            setStatus("reconnected");
          } catch {
            setStatus("offline");
          }
        }}>Retry connection</button>
      </>}
      {status === "reconnected" && <>
        Connected. Try your action again.{" "}
        <button type="button" className="underline" onClick={() => setStatus("ready")}>Dismiss</button>
      </>}
    </div>
  );
}
