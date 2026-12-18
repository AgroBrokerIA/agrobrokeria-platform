import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json(
        { ok: false, error: "Sesión no autorizada." },
        { status: 401 }
      );
    }

    const token = authHeader.replace("Bearer ", "").trim();

    const supabaseAuth = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
        global: {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      }
    );

    const {
      data: { user },
      error: authError,
    } = await supabaseAuth.auth.getUser(token);

    if (authError || !user) {
      return NextResponse.json(
        { ok: false, error: "Sesión no válida." },
        { status: 401 }
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { ok: false, error: "JSON inválido." },
        { status: 400 }
      );
    }

    const publicacionId = String(
      (body as { publicacionId?: unknown })?.publicacionId ?? ""
    ).trim();

    if (!publicacionId || !UUID_RE.test(publicacionId)) {
      return NextResponse.json(
        { ok: false, error: "publicacionId inválido." },
        { status: 400 }
      );
    }

    const { data: profile, error: profileError } = await supabaseAuth
      .from("profiles")
      .select("active_company_id")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return NextResponse.json(
        { ok: false, error: "No se pudo determinar el perfil autenticado." },
        { status: 403 }
      );
    }

    const { data: publicacion, error: publicacionError } = await supabaseAuth
      .from("publicaciones")
      .select("empresa_id,publicador_profile_id,intermediario_empresa_id")
      .eq("id", publicacionId)
      .single();

    if (publicacionError || !publicacion) {
      return NextResponse.json(
        { ok: false, error: "Publicación no encontrada." },
        { status: 404 }
      );
    }

    // El dueño puede ser el perfil que publicó por cuenta propia o un miembro
    // activo de la empresa representada. Los intermediarios independientes no
    // requieren que la publicación tenga empresa_id como titular del grano.
    const isProfilePublisher = publicacion.publicador_profile_id === user.id;
    let isActiveCompanyMember = false;

    if (profile.active_company_id) {
      const { data: membership, error: membershipError } = await supabaseAuth
        .from("company_users")
        .select("company_id")
        .eq("profile_id", user.id)
        .eq("company_id", profile.active_company_id)
        .eq("activo", true)
        .maybeSingle();

      if (membershipError) {
        return NextResponse.json(
          { ok: false, error: "No se pudo validar la membresía empresarial." },
          { status: 403 }
        );
      }

      if (membership) {
        const { data: mappings, error: mappingError } = await supabaseAuth
          .from("company_empresa_map")
          .select("empresa_id")
          .eq("company_id", profile.active_company_id)
          .or("verified.eq.true,match_method.eq.platform_internal");

        if (mappingError) {
          return NextResponse.json(
            { ok: false, error: "No se pudo validar la vinculación empresarial." },
            { status: 403 }
          );
        }

        const representedCompanyIds = [publicacion.empresa_id, publicacion.intermediario_empresa_id].filter(
          (value): value is string => typeof value === "string" && value.length > 0
        );
        isActiveCompanyMember = (mappings || []).some((mapping: { empresa_id: string }) =>
          representedCompanyIds.includes(mapping.empresa_id)
        );
      }
    }

    if (!isProfilePublisher && !isActiveCompanyMember) {
      return NextResponse.json(
        { ok: false, error: "No tenés autorización para procesar esta publicación." },
        { status: 403 }
      );
    }

    const { data: resultados, error: processingError } = await supabaseAuth.rpc(
      "procesar_smart_match_publicacion",
      { p_publicacion_id: publicacionId }
    );

    if (processingError) {
      const forbidden = /FORBIDDEN|AUTH_REQUIRED|PUBLICATION_NOT_FOUND/i.test(processingError.message);
      return NextResponse.json(
        { ok: false, error: processingError.message },
        { status: forbidden ? 403 : 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      publicacionId,
      usuarioId: user.id,
      cantidadCompatibilidades: (resultados || []).length,
      oportunidades: (resultados || []).filter((r: { match_score?: number }) => Number(r.match_score || 0) >= 80).length,
      compatibilidades: resultados || [],
    });
  } catch (error) {
    console.error("Error procesando publicación con IA:", error);

    return NextResponse.json(
      {
        ok: false,
        error: "No fue posible procesar la publicación con IA.",
      },
      { status: 500 }
    );
  }
}
