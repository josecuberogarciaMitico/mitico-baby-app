// Apagada el 04/12/2026 a petición de Jose (tanda 3 de limpieza).
// No lee datos ni llama a Telegram ni a Gemini. Responde 200 para que Telegram
// no reintente los mensajes. El código original está en GitHub (app 260):
// supabase/functions/mitico-telegram-ai-dev/index.ts
Deno.serve(() => new Response(JSON.stringify({ ok: true, disabled: true }), {
  status: 200,
  headers: { "Content-Type": "application/json; charset=utf-8" },
}));
