import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return json({ message: 'Método no permitido.' }, 405)
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return json(
        { message: 'Faltan variables seguras de Supabase en la Edge Function.' },
        500,
      )
    }

    const authorization = req.headers.get('Authorization') || ''
    const token = authorization.replace(/^Bearer\s+/i, '').trim()

    if (!token) {
      return json({ message: 'Sesión no válida.' }, 401)
    }

    // 1) Comprobar quién está llamando con su JWT real.
    const supabaseUser = createClient(supabaseUrl, anonKey, {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })

    const {
      data: { user },
      error: userError,
    } = await supabaseUser.auth.getUser(token)

    if (userError || !user) {
      return json({ message: 'No se ha podido validar tu sesión.' }, 401)
    }

    // 2) Cliente administrativo: la service role vive SOLO aquí, nunca en App.tsx.
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })

    const { data: perfil, error: perfilError } = await supabaseAdmin
      .from('usuarios_app')
      .select('id, rol, activo')
      .eq('auth_user_id', user.id)
      .eq('activo', true)
      .maybeSingle()

    if (perfilError) {
      return json({ message: 'No se pudo comprobar tu perfil de acceso.' }, 500)
    }

    if (!perfil || perfil.rol !== 'coordinador_jefe') {
      return json(
        { message: 'Solo el coordinador jefe puede crear accesos.' },
        403,
      )
    }

    const body = await req.json()
    const entrenadorId = String(body?.entrenador_id || '').trim()
    const nombre = String(body?.nombre || '').trim()
    const email = String(body?.email || '').trim().toLowerCase()
    const redirectTo = String(body?.redirect_to || '').trim()

    if (!entrenadorId || !nombre || !email) {
      return json(
        { message: 'Faltan entrenador, nombre o email.' },
        400,
      )
    }

    if (!email.includes('@')) {
      return json({ message: 'El email no parece válido.' }, 400)
    }

    // 3) Enviar invitación Auth.
    const { data: invitacion, error: inviteError } =
      await supabaseAdmin.auth.admin.inviteUserByEmail(email, {
        redirectTo: redirectTo || undefined,
        data: {
          nombre,
          rol: 'entrenador',
          entrenador_id: entrenadorId,
        },
      })

    if (inviteError || !invitacion?.user?.id) {
      const mensaje = String(inviteError?.message || '').toLowerCase()

      if (
        mensaje.includes('already') ||
        mensaje.includes('registered') ||
        mensaje.includes('exists')
      ) {
        return json(
          {
            code: 'USER_ALREADY_EXISTS',
            message:
              'Ese email ya existe en Supabase Auth. Para la prueba con ceo.randone@gmail.com primero limpiaremos únicamente esa cuenta antigua y volveremos a intentarlo.',
          },
          409,
        )
      }

      return json(
        {
          message:
            inviteError?.message || 'Supabase no pudo enviar la invitación.',
        },
        400,
      )
    }

    const authUserId = invitacion.user.id

    // 4) Vincular automáticamente usuarios_app -> ficha entrenador.
    // Primero buscamos una fila antigua por email o entrenador_id para reutilizarla.
    const { data: perfilesEmail } = await supabaseAdmin
      .from('usuarios_app')
      .select('id')
      .eq('email', email)
      .limit(1)

    const { data: perfilesEntrenador } = await supabaseAdmin
      .from('usuarios_app')
      .select('id')
      .eq('entrenador_id', entrenadorId)
      .limit(1)

    const perfilExistente =
      perfilesEmail?.[0]?.id || perfilesEntrenador?.[0]?.id || null

    const perfilPayload = {
      auth_user_id: authUserId,
      email,
      nombre,
      rol: 'entrenador',
      entrenador_id: entrenadorId,
      activo: true,
    }

    let perfilVinculado

    if (perfilExistente) {
      const { data, error } = await supabaseAdmin
        .from('usuarios_app')
        .update(perfilPayload)
        .eq('id', perfilExistente)
        .select(
          'id, auth_user_id, email, nombre, rol, entrenador_id, activo',
        )
        .single()

      if (error) {
        // Si Auth se ha creado pero falla el vínculo, devolvemos un error claro.
        return json(
          {
            code: 'PROFILE_LINK_FAILED',
            auth_user_id: authUserId,
            message:
              'La invitación se ha enviado, pero no se pudo vincular usuarios_app. No vuelvas a invitar: revisa esta respuesta antes.',
            detail: error.message,
          },
          500,
        )
      }

      perfilVinculado = data
    } else {
      const { data, error } = await supabaseAdmin
        .from('usuarios_app')
        .insert(perfilPayload)
        .select(
          'id, auth_user_id, email, nombre, rol, entrenador_id, activo',
        )
        .single()

      if (error) {
        return json(
          {
            code: 'PROFILE_LINK_FAILED',
            auth_user_id: authUserId,
            message:
              'La invitación se ha enviado, pero no se pudo crear usuarios_app. No vuelvas a invitar: revisa esta respuesta antes.',
            detail: error.message,
          },
          500,
        )
      }

      perfilVinculado = data
    }

    return json({
      ok: true,
      message: 'Invitación enviada y perfil vinculado.',
      auth_user_id: authUserId,
      perfil: perfilVinculado,
    })
  } catch (error) {
    return json(
      {
        message:
          error instanceof Error
            ? error.message
            : 'Error inesperado creando el acceso.',
      },
      500,
    )
  }
})
