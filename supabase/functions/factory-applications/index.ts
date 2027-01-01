import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Geçersiz istek." }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!url || !serviceKey || !anonKey) throw new Error("Sunucu yapılandırması eksik.");

    const adminClient = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const body = await req.json();
    const action = String(body?.action ?? "");

    if (action === "submit") {
      const company_name = String(body.company_name ?? "").trim();
      const contact_full_name = String(body.contact_full_name ?? "").trim();
      const email = String(body.email ?? "").trim().toLowerCase();
      const phone = String(body.phone ?? "").trim();
      const country = String(body.country ?? "").trim();
      const address = String(body.address ?? "").trim();
      const tax_number = String(body.tax_number ?? "").trim();
      const password = String(body.password ?? "");

      if ([company_name, contact_full_name, email, phone, country, address, tax_number, password].some(v => !v.trim())) {
        return response({ error: "Lütfen tüm başvuru alanlarını doldurun." }, 400);
      }
      if (password.length < 8 || password.length > 72) {
        return response({ error: "Şifre 8 ile 72 karakter arasında olmalıdır." }, 400);
      }
      if (company_name.length > 180 || contact_full_name.length > 120 ||
          email.length > 254 || phone.length > 40 || country.length > 100 ||
          address.length > 500 || tax_number.length > 80 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return response({ error: "Bilgileri kontrol edip tekrar deneyin." }, 400);
      }

      const { data: existing, error: lookupError } = await adminClient
        .from("factory_applications")
        .select("id,status")
        .eq("email", email)
        .eq("status", "pending")
        .maybeSingle();

      if (lookupError) throw lookupError;
      if (existing) return response({ error: "Bu e-posta adresiyle bekleyen bir başvuru zaten var." }, 409);

      const { data: created, error: createError } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: contact_full_name },
      });

      if (createError || !created.user) {
        console.error("Fabrika başvuru hesabı oluşturulamadı:", createError);
        return response({
          error: "Bu e-posta adresi kullanılamıyor. Daha önce hesap oluşturulmuş olabilir."
        }, 409);
      }

      const { error } = await adminClient.from("factory_applications").insert({
        company_name, contact_full_name, email, phone, country, address, tax_number,
        auth_user_id: created.user.id,
      });

      if (error) {
        await adminClient.auth.admin.deleteUser(created.user.id);
        throw error;
      }

      return response({ message: "Fabrika başvurunuz alındı. Yönetici onayından sonra belirlediğiniz şifreyle giriş yapabilirsiniz." });
    }

    // Başvuru listeleme, onaylama ve reddetme sadece aktif admin hesabına açıktır.
    const authorization = req.headers.get("Authorization") ?? "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token) return response({ error: "Yönetici oturumu gerekli." }, 401);

    const authClient = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !authData.user) return response({ error: "Oturum doğrulanamadı." }, 401);

    const { data: profile, error: profileError } = await adminClient
      .from("profiles")
      .select("role,active")
      .eq("id", authData.user.id)
      .maybeSingle();

    if (profileError) throw profileError;
    if (profile?.role !== "admin" || profile.active !== true) {
      return response({ error: "Bu işlem için yönetici yetkisi gereklidir." }, 403);
    }

    if (action === "list") {
      const { data, error } = await adminClient
        .from("factory_applications")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return response({ applications: data ?? [] });
    }

    const applicationId = String(body.application_id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(applicationId)) {
      return response({ error: "Geçersiz başvuru numarası." }, 400);
    }

    const { data: application, error: applicationError } = await adminClient
      .from("factory_applications")
      .select("*")
      .eq("id", applicationId)
      .eq("status", "pending")
      .maybeSingle();

    if (applicationError) throw applicationError;
    if (!application) return response({ error: "Bekleyen başvuru bulunamadı." }, 404);

    if (action === "reject") {
      const reason = String(body.reason ?? "").trim().slice(0, 500);

      if (application.auth_user_id) {
        const { error: deleteError } = await adminClient.auth.admin.deleteUser(application.auth_user_id);
        if (deleteError) throw new Error("Başvuru hesabı güvenli şekilde kapatılamadı: " + deleteError.message);
      }

      const { error } = await adminClient
        .from("factory_applications")
        .update({
          status: "rejected",
          rejection_reason: reason || null,
          reviewed_by: authData.user.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", applicationId)
        .eq("status", "pending");
      if (error) throw error;
      return response({ message: "Başvuru reddedildi." });
    }

    if (action === "approve") {
      let userId = application.auth_user_id;

      // Eski başvurular için önceki davet akışı korunur.
      if (!userId) {
        const { data: invited, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(
          application.email,
          { data: { full_name: application.contact_full_name } },
        );

        if (inviteError) {
          return response({
            error: inviteError.message.includes("already") || inviteError.message.includes("registered")
              ? "Bu e-posta ile zaten bir hesap var. Önce hesap durumunu kontrol edin."
              : `Davet gönderilemedi: ${inviteError.message}`,
          }, 400);
        }
        if (!invited.user) throw new Error("Davet edilen kullanıcı oluşturulamadı.");
        userId = invited.user.id;
      }

      const { error: approvalError } = await adminClient.rpc(
        "admin_approve_factory_application",
        {
          p_application_id: applicationId,
          p_user_id: userId,
          p_admin_id: authData.user.id,
        },
      );

      if (approvalError) {
        console.error("Fabrika başvurusu atomik onay hatası:", approvalError);

        // Başvuru sırasında şifre belirleyen kullanıcının Auth hesabını koru.
        // Eski davet akışında oluşturulan hesap temizlenebilir.
        if (!application.auth_user_id) {
          const { error: cleanupError } = await adminClient.auth.admin.deleteUser(userId);
          if (cleanupError) {
            console.error("Yetim davet hesabı temizlenemedi:", cleanupError);
          }
        }

        throw new Error(`Fabrika hesabı oluşturulamadı: ${approvalError.message}`);
      }

      return response({ message: "Başvuru onaylandı. Belirlediğiniz şifreyle artık giriş yapabilirsiniz." });
    }

    return response({ error: "Bilinmeyen işlem." }, 400);
  } catch (error) {
    console.error("factory-applications:", error);
    return response({ error: error instanceof Error ? error.message : "Beklenmeyen sunucu hatası." }, 500);
  }
});
