import "jsr:@supabase/functions-js/edge-runtime.d.ts";
// mitico-paco-prueba-ia: prueba terminada el 23/10/2026. Desactivada (no usa claves ni datos).
Deno.serve(() => new Response(JSON.stringify({ ok: false, error: "Prueba terminada." }), { status: 410, headers: { "Content-Type": "application/json" } }));
