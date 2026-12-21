import "@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-lunaris-webhook-secret",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }

  const webhookSecret = Deno.env.get("LUNARIS_WEBHOOK_SECRET");
  const suppliedSecret = req.headers.get("x-lunaris-webhook-secret");

  if (!webhookSecret || suppliedSecret !== webhookSecret) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error("Server configuration is incomplete");
    }

    const payload = await req.json();
    const userId = payload.user_id;
    const loadId = payload.load_id;
    const event = payload.event;

    if (
      typeof userId !== "string" ||
      typeof loadId !== "string" ||
      !["carrier_offer", "driver_assignment"].includes(event)
    ) {
      return Response.json({ error: "Invalid payload" }, { status: 400 });
    }

    const headers = {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    };

    const tokenUrl = new URL(`${supabaseUrl}/rest/v1/device_push_tokens`);
    tokenUrl.searchParams.set("select", "id,expo_push_token");
    tokenUrl.searchParams.set("user_id", `eq.${userId}`);
    tokenUrl.searchParams.set("active", "eq.true");

    const tokenResponse = await fetch(tokenUrl, { headers });

    if (!tokenResponse.ok) {
      throw new Error("Could not retrieve device tokens");
    }

    const tokens = await tokenResponse.json();

    if (!Array.isArray(tokens) || tokens.length === 0) {
      return Response.json({ sent: 0, message: "No active device tokens" });
    }

    const title = event === "carrier_offer"
      ? "Yeni yük teklifi"
      : "Yeni sefer ataması";

    const body = event === "carrier_offer"
      ? "Lunaris sisteminde firmanıza yeni bir yük teklifi gönderildi."
      : "Lunaris sisteminde hesabınıza yeni bir sefer atandı.";

    const messages = tokens.map((token: { expo_push_token: string }) => ({
      to: token.expo_push_token,
      title,
      body,
      sound: "default",
      priority: "high",
      channelId: "default",
      data: {
        screen: event === "carrier_offer" ? "carrier" : "driver",
        loadId,
      },
    }));

    const expoResponse = await fetch(
      "https://exp.host/--/api/v2/push/send",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "Accept-Encoding": "gzip, deflate",
        },
        body: JSON.stringify(messages),
      },
    );

    if (!expoResponse.ok) {
      throw new Error(`Expo Push API returned ${expoResponse.status}`);
    }

    const result = await expoResponse.json();

    return Response.json({
      sent: messages.length,
      expo: result.data,
    });
  } catch (error) {
    console.error("Push notification error:", error);
    return Response.json(
      { error: "Notification delivery failed" },
      { status: 500 },
    );
  }
});
