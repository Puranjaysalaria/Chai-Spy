export { EventRoom } from "./room";

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ"; // no I, L, O: easy to read aloud
const CODE_RE = /^[A-Z]{5}$/;

function newCode(): string {
  const buf = new Uint32Array(5);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => CODE_CHARS[n % CODE_CHARS.length]).join("");
}

function room(env: Env, code: string) {
  return env.EVENTS.get(env.EVENTS.idFromName(code));
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/api/health") return Response.json({ ok: true });

    if (path === "/api/events" && request.method === "POST") {
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = newCode();
        if (await room(env, code).init(code)) return Response.json({ code });
      }
      return Response.json({ error: "Could not create a game, try again." }, { status: 503 });
    }

    const eventMatch = path.match(/^\/api\/events\/([A-Za-z]{5})$/);
    if (eventMatch && request.method === "GET") {
      const code = eventMatch[1].toUpperCase();
      return Response.json({ exists: await room(env, code).exists() });
    }

    const wsMatch = path.match(/^\/ws\/([A-Za-z]{5})$/);
    if (wsMatch) {
      const code = wsMatch[1].toUpperCase();
      if (!CODE_RE.test(code)) return new Response("Bad code", { status: 400 });
      return room(env, code).fetch(request);
    }

    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
