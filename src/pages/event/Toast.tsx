import { useEffect, useState } from "react";

/**
 * Says what just happened, then fades. The live region stays on the page. The short wait lets a
 * closing dialog stop making the page inert, or screen readers would miss the message.
 */
export function Toast({ message }: { message: string }) {
  const [shown, setShown] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setShown(message), 150);
    return () => clearTimeout(timer);
  }, [message]);
  return (
    <div role="status" className="toast-region">
      {shown && <p className="toast">{shown}</p>}
    </div>
  );
}
