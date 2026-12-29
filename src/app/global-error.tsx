'use client';

// Last-resort screen when the root layout itself fails, so it cannot rely on app styles.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', display: 'grid', placeContent: 'center', minHeight: '100vh', textAlign: 'center', margin: 0, padding: 24 }}>
        <h1>ProcureFlow is temporarily unavailable</h1>
        <p>Your saved records are not affected. Please try again in a moment.</p>
        <div><button onClick={() => reset()} style={{ padding: '10px 20px', fontSize: 16, cursor: 'pointer' }}>Try again</button></div>
      </body>
    </html>
  );
}
