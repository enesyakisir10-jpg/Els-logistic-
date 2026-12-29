import React, { useEffect, useState } from "react";

const cache = new Map();
const ACTIVE = ["assigned", "accepted", "loading", "in_transit"];

async function findArea(rawQuery) {
  const cleaned = (rawQuery || "").trim();
  const key = cleaned.toLocaleLowerCase("tr-TR");
  if (cache.has(key)) return cache.get(key);
  const candidates = [cleaned];
  if (key === "bursa") candidates.push("Bursa, Türkiye");
  if (key === "türkiye" || key === "turkiye") candidates.push("Türkiye");
  if (key === "almanya") candidates.push("Germany");
  for (const candidate of candidates) {
    const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&polygon_geojson=1&polygon_threshold=0.005&accept-language=tr&q=" + encodeURIComponent(candidate);
    const res = await fetch(url);
    if (!res.ok) throw new Error("Harita servisi yanıt vermedi (" + res.status + ")");
    const list = await res.json();
    const match = list.find((item) => ["boundary", "place"].includes(item.category) && ["Polygon", "MultiPolygon"].includes(item.geojson?.type));
    if (match) {
      cache.set(key, match);
      return match;
    }
  }
  cache.set(key, null);
  return null;
}

function inArea(lng, lat, geojson) {
  if (!geojson?.coordinates) return false;
  const polygons = geojson.type === "Polygon" ? [geojson.coordinates] : geojson.coordinates;
  return polygons.some((rings) => {
    let inside = false;
    rings.forEach((ring) => {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
      }
    });
    return inside;
  });
}

function formatSignal(time) {
  if (!time) return "Zaman bilgisi yok";
  const ts = new Date(time).getTime();
  if (Number.isNaN(ts)) return "Zaman bilgisi yok";
  const minutes = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (minutes <= 10) return "Canlı";
  if (minutes < 60) return minutes + " dakika önce";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + " saat önce";
  const days = Math.floor(hours / 24);
  return days + " gün önce (" + new Date(ts).toLocaleString("tr-TR") + ")";
}

function resolveLoadInfo(vehicle) {
  const luns = new Set();
  if (vehicle?.current_load?.load_number) luns.add(String(vehicle.current_load.load_number));
  if (vehicle?.active_load_number) luns.add(String(vehicle.active_load_number));
  const active = (vehicle?.load_history || []).filter((load) => ACTIVE.includes(load.status));
  active.forEach((load) => { if (load?.load_number) luns.add(String(load.load_number)); });
  const isInTransit = vehicle?.current_load?.status === "in_transit" || active.some((load) => load.status === "in_transit");
  const hasActive = Boolean(vehicle?.current_load) || Boolean(vehicle?.has_active_load) || active.length > 0 || luns.size > 0;
  const status = isInTransit ? "Aktif taşımada" : hasActive ? "Atanmış / yükleme" : "Boşta";
  return { status, lunText: luns.size ? Array.from(luns).join(", ") : "BOŞTA" };
}

async function fetchLocations(supabase) {
  if (!supabase?.rpc) {
    throw new Error("GPS konum servisi kullanılamıyor.");
  }

  const { data, error } = await supabase.rpc("get_live_vehicle_locations");

  if (error) {
    throw new Error("GPS konumları alınamadı: " + error.message);
  }

  return Array.isArray(data) ? data : [];
}

export default function VehicleAreaSearch({ query, vehicles, trackingVehicles, drivers, supabase }) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    let alive = true;
    setState({ loading: true });
    const mergedVehicles = (trackingVehicles && trackingVehicles.length ? trackingVehicles : vehicles) || [];
    async function search() {
      try {
        const area = await findArea(query);
        if (!area) {
          if (alive) setState({ error: "\"" + query + "\" için şehir veya ülke sınırı bulunamadı." });
          return;
        }
        const locationRows = await fetchLocations(supabase);

        // Son kayıtlı GPS sinyali gösterilir; sürücünün güncel aktiflik
        // veya GPS paylaşım durumu geçmiş konum kaydını silmez.
        const latestByVehicle = new Map();
        locationRows.forEach((loc) => {
          const lat = Number(loc.latitude);
          const lng = Number(loc.longitude);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
          const prev = latestByVehicle.get(loc.vehicle_id);
          if (!prev || new Date(loc.recorded_at || 0) > new Date(prev.recorded_at || 0)) {
            latestByVehicle.set(loc.vehicle_id, { ...loc, latitude: lat, longitude: lng, source: "Son kayıtlı GPS sinyali" });
          }
        });
        const rows = [];
        latestByVehicle.forEach((location, vehicleId) => {
          if (!inArea(location.longitude, location.latitude, area.geojson)) return;
          const baseV = (vehicles || []).find((v) => v.id === vehicleId) || {};
          const richV = mergedVehicles.find((v) => v.id === vehicleId) || {};
          const vehicle = { ...baseV, ...richV, id: vehicleId, plate_number: richV.plate_number || baseV.plate_number || location.plate_number || "Bilinmiyor" };
          const driver = (drivers || []).find((d) => d.vehicle_id === vehicle.id) || (drivers || []).find((d) => d.profile_id === vehicle.assigned_driver_id);
          rows.push({ vehicle, location, driverName: vehicle.driver_name || vehicle.assigned_driver || location.driver_name || driver?.full_name || driver?.name || "—", companyName: vehicle.company_name || location.company_name || "—" });
        });
        rows.sort((a, b) => new Date(b.location.recorded_at || 0) - new Date(a.location.recorded_at || 0));
        if (alive) setState({ area: area.display_name, rows, totalCoords: latestByVehicle.size });
      } catch (err) {
        if (alive) setState({ error: "Arama yapılamadı: " + (err?.message || String(err)) });
      }
    }
    search();
    const timer = window.setInterval(search, 60000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [query, vehicles, trackingVehicles, drivers, supabase]);

  if (state.loading) return <p style={{ padding: "12px 0" }}>Bölge ve araç konumları aranıyor...</p>;
  if (state.error) return <p style={{ padding: "12px 0", color: "#b42318", fontWeight: 600 }}>{state.error}</p>;
  const cell = { padding: "12px", borderBottom: "1px solid #edf0f4", color: "#1e293b" };
  return (
    <div>
      <p style={{ color: "#475569", marginBottom: "10px" }}><strong>{state.area}</strong>: {state.rows.length} araç (incelenen konum: {state.totalCoords ?? 0})</p>
      {state.note && <p style={{ color: "#b45309", fontSize: "13px", marginBottom: "10px" }}>{state.note}</p>}
      {state.rows.length > 0 ? (
        <table style={{ width: "100%", minWidth: "820px", borderCollapse: "collapse", textAlign: "left" }}>
          <thead>
            <tr style={{ background: "#f1f5f9" }}>
              {["Plaka", "Firma", "Sürücü", "Sinyal", "Son konum kaynağı", "Konum", "Taşıma durumu", "LUN No"].map((label) => (<th key={label} style={cell}>{label}</th>))}
            </tr>
          </thead>
          <tbody>
            {state.rows.map(({ vehicle, location, driverName, companyName }) => {
              const { status, lunText } = resolveLoadInfo(vehicle);
              return (
                <tr key={vehicle.id}>
                  <td style={{ ...cell, fontWeight: 800 }}>{vehicle.plate_number}</td>
                  <td style={cell}>{companyName}</td>
                  <td style={cell}>{driverName}</td>
                  <td style={cell}>{formatSignal(location.recorded_at)}</td>
                  <td style={cell}>{location.source}</td>
                  <td style={cell}><a href={"https://www.google.com/maps?q=" + location.latitude + "," + location.longitude} target="_blank" rel="noreferrer">Haritada gör</a></td>
                  <td style={cell}>{status}</td>
                  <td style={{ ...cell, fontWeight: 800 }}>{lunText}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p style={{ color: "#64748b" }}>Bu bölgede son konumu bulunan araç görünmüyor.</p>
      )}
    </div>
  );
}
