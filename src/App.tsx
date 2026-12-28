import { useEffect, useState } from "react";
import { Avatar, CastGallery } from "./avatars";
import { MuteButton, RoomScreen } from "./RoomScreen";

function codeFromPath(path: string): string | null {
  const m = path.match(/^\/(?:e|j)\/([A-Za-z]{5})\/?$/);
  return m ? m[1].toUpperCase() : null;
}

export function navigate(path: string) {
  history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const on = () => setPath(location.pathname);
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);

  if (path === "/cast") return <CastGallery />;
  const code = codeFromPath(path);
  if (code) return <RoomGate code={code} />;
  return <Home />;
}

/** Checks the code exists before opening a socket. */
function RoomGate({ code }: { code: string }) {
  const [exists, setExists] = useState<boolean | null>(null);
  useEffect(() => {
    let off = false;
    fetch(`/api/events/${code}`)
      .then((r) => r.json() as Promise<{ exists: boolean }>)
      .then((r) => !off && setExists(r.exists))
      .catch(() => !off && setExists(true)); // offline: let the socket retry
    return () => {
      off = true;
    };
  }, [code]);

  if (exists === null) return <main className="screen center">Finding game {code}…</main>;
  if (!exists)
    return (
      <main className="screen center">
        <h2>No game called {code}</h2>
        <p>Check the code with your host.</p>
        <button className="btn" onClick={() => navigate("/")}>
          Back
        </button>
      </main>
    );
  return <RoomScreen code={code} />;
}

function Home() {
  const [mode, setMode] = useState<"menu" | "join">("menu");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const host = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/events", { method: "POST" });
      const body = (await r.json()) as { code?: string; error?: string };
      if (!body.code) throw new Error(body.error ?? "Could not create a game.");
      navigate(`/e/${body.code}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create a game.");
      setBusy(false);
    }
  };

  const join = (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (/^[A-Z]{5}$/.test(c)) navigate(`/e/${c}`);
    else setError("Codes are 5 letters.");
  };

  return (
    <main className="screen center home">
      <div className="home-corner">
        <MuteButton />
      </div>
      <div className="hero" aria-hidden>
        <Avatar index={1} size={84} mood="smug" bob />
        <Avatar index={0} size={104} mood="happy" bob />
        <Avatar index={3} size={84} mood="thinking" bob />
      </div>
      <h1 className="logo">
        Chai <span>Spy</span>
      </h1>
      <p className="tagline">Everyone knows the word. Except one.</p>
      {mode === "menu" ? (
        <div className="stack">
          <button className="btn primary big" disabled={busy} onClick={host}>
            {busy ? "Brewing…" : "Host a game"}
          </button>
          <button className="btn big" onClick={() => setMode("join")}>
            Join with code
          </button>
        </div>
      ) : (
        <form className="stack" onSubmit={join}>
          <input
            className="input code-input"
            autoFocus
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={5}
            placeholder="ABCDE"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^a-zA-Z]/g, "").toUpperCase())}
          />
          <button className="btn primary big" type="submit" disabled={code.length !== 5}>
            Join
          </button>
          <button className="btn ghost" type="button" onClick={() => setMode("menu")}>
            Back
          </button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </main>
  );
}
