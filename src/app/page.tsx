export default function Home() {
  return (
    <main>
      <h1>Tesla Solar Broker</h1>
      <p>
        OAuth bootstrap for the home solar controller. Run the flow once, save
        the credentials shown on the next page, then pause this site until you
        need to re-authorize.
      </p>

      <div className="card">
        <p style={{ marginBottom: "1rem", color: "var(--fg)" }}>
          Sign in with the Tesla account that owns the vehicle. After you
          authorize, this site will display a one-time credentials bundle for
          the home controller.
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
