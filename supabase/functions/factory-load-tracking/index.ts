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
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return response({ error: "Geçersiz istek." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceKey) {
      throw new Error("Sunucu yapılandırması eksik.");
    }

    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const body = await req.json();
    const loadNumber = String(body?.load_number ?? "").trim().toUpperCase();

    if (!/^LUN-[0-9]+$/.test(loadNumber)) {
      return response({ error: "Geçerli bir LUN yük numarası girin." }, 400);
    }

    const { data: load, error: loadError } = await supabase
      .from("loads")
      .select("id, load_number, pickup_address, delivery_address, pickup_city, delivery_city, driver_id, vehicle_id, cargo_type, cargo_description, tonnage, status, created_at, pickup_at, delivery_at")
      .eq("load_number", loadNumber)
      .maybeSingle();

    if (loadError) throw loadError;
    if (!load) {
      return response({ error: "Bu yük numarasıyla eşleşen taşıma bulunamadı." }, 404);
    }

    let driver: any = null;
    let vehicle: any = null;
    let driverName: string | null = null;
    let gps: any = null;

    if (load.driver_id) {
      const { data, error } = await supabase
        .from("drivers")
        .select("id, profile_id, vehicle_id, active, gps_sharing_enabled")
        .eq("id", load.driver_id)
        .maybeSingle();

      if (error) throw error;
      driver = data;
    }

    const vehicleId = load.vehicle_id || driver?.vehicle_id || null;

    if (vehicleId) {
      const { data, error } = await supabase
        .from("vehicles")
        .select("id, plate_number, trailer_plate")
        .eq("id", vehicleId)
        .maybeSingle();

      if (error) throw error;
      vehicle = data;
    }

    if (driver?.profile_id) {
      const { data, error } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", driver.profile_id)
        .maybeSingle();

      if (error) throw error;
      driverName = data?.full_name || null;
    }

    // GPS yalnızca sürücü aktif ve konum paylaşımı açık ise gösterilir.
    if (driver?.active === true && driver?.gps_sharing_enabled === true) {
      let locationQuery = supabase
        .from("vehicle_location_history")
        .select("latitude, longitude, accuracy_m, speed_mps, heading_deg, recorded_at, vehicle_id, load_id")
        .eq("load_id", load.id);

      if (vehicleId) {
        locationQuery = locationQuery.eq("vehicle_id", vehicleId);
      }

      const { data, error } = await locationQuery
        .order("recorded_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        gps = {
          latitude: data.latitude,
          longitude: data.longitude,
          accuracy_m: data.accuracy_m,
          speed_mps: data.speed_mps,
          heading_deg: data.heading_deg,
          recorded_at: data.recorded_at,
        };
      }
    }

    // Sadece izin verilen ve yönetici tarafından onaylanan evraklar.
    const allowedEvidenceTypes = [
      "delivery_note",
      "packing_list",
      "customs_document",
      "unloading_photo",
      "signed_cmr",
    ];

    const { data: evidenceRows, error: evidenceError } = await supabase
      .from("load_stage_evidence")
      .select("id, stage, evidence_type, file_path, uploaded_at")
      .eq("load_id", load.id)
      .eq("review_status", "approved")
      .in("evidence_type", allowedEvidenceTypes)
      .order("uploaded_at", { ascending: false });

    if (evidenceError) throw evidenceError;

    const documents = [];

    for (const item of evidenceRows || []) {
      const { data: signed, error: signedError } = await supabase.storage
        .from("els-load-evidence")
        .createSignedUrl(item.file_path, 300);

      if (signedError || !signed?.signedUrl) continue;

      documents.push({
        id: item.id,
        stage: item.stage,
        evidence_type: item.evidence_type,
        uploaded_at: item.uploaded_at,
        signed_url: signed.signedUrl,
      });
    }

    return response({
      load: {
        load_number: load.load_number,
        status: load.status,
        pickup_address: load.pickup_address,
        delivery_address: load.delivery_address,
        pickup_city: load.pickup_city,
        delivery_city: load.delivery_city,
        cargo_type: load.cargo_type,
        cargo_description: load.cargo_description,
        tonnage: load.tonnage,
        created_at: load.created_at,
        pickup_at: load.pickup_at,
        delivery_at: load.delivery_at,
      },
      vehicle: vehicle ? {
        plate_number: vehicle.plate_number,
        trailer_plate: vehicle.trailer_plate,
      } : null,
      driver: driverName ? { full_name: driverName } : null,
      gps,
      documents,
    });
  } catch (error) {
    console.error("Factory tracking error:", error);
    return response({ error: "Takip bilgileri şu anda alınamadı. Lütfen tekrar deneyin." }, 500);
  }
});
