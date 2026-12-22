"use client";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main className="section status-page">
      <h1>This page could not be loaded</h1>
      <p>The content is unavailable right now. Try again in a moment.</p>
      <button className="button button-dark" onClick={retry}>Try again</button>
    </main>
  );
}
