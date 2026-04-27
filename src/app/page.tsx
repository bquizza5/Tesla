export default function Home() {
  return (
    <main>
      <h1>Tesla Solar Broker</h1>
      <p>
        OAuth bootstrap for the home solar controller. This site never holds
        secrets — it only collects an auth code that the home controller
        exchanges for tokens itself.
      </p>

      <div className="card">
        <p style={{ marginBottom: "1rem", color: "var(--fg)" }}>
          Sign in with the Tesla account that owns the vehicle. The next page
          will display the auth code and a curl command to run on the NUC.
          Tesla auth codes expire in about 30 seconds, so be ready.
        </p>
        <a className="btn" href="/api/auth/login">
          Authorize with Tesla
        </a>
      </div>

      <p className="muted" style={{ marginTop: "2rem" }}>
        This site is not for public use.
      </p>
    </main>
  );
}
