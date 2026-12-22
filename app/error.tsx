"use client";
export default function Error({ reset }: { error: Error; reset: () => void }) { return <div className="notice"><h1>Something went wrong</h1><p className="lead">Your answers are still saved in this browser.</p><button className="btn" onClick={reset}>Try again</button></div>; }
