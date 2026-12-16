import React, { useState, useEffect } from "react";
import { supabase } from "./supabase";
import ReactDOM from "react-dom/client";
import "./style.css";

const loadStatuses = [
  "Yeni oluşturuldu",
  "Taşıyıcı bekleniyor",
  "Taşıyıcıya atandı",
  "Yükleme bekleniyor",
  "Yüklendi",
  "Yolda",
  "Gümrükte",
  "Teslim edildi",
  "Tamamlandı"
];
const menu = [
  "Genel Bakış",
  "Taşımalar",
  "Taşıyıcı Firmalar",
  "Taşıyıcı Başvuruları",
  "Sürücüler",
  "Araçlar",
  "Belgeler",
  "Ödemeler",
  "Ayarlar"
];

function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState("");
  const [maintenanceLoading, setMaintenanceLoading] = useState(true);
  const [maintenanceSaving, setMaintenanceSaving] = useState(false);
  const [maintenanceError, setMaintenanceError] = useState("");
  const [maintenanceNotice, setMaintenanceNotice] = useState("");

  useEffect(() => {
    let alive = true;

    async function verifySession(session) {
      if (!session) {
        if (alive) {
          setCurrentUser(null);
          setAuthLoading(false);
        }
        return;
      }

      const { data: profile, error } = await supabase
        .from("profiles")
        .select("id, role, active")
        .eq("id", session.user.id)
        .maybeSingle();

      if (!alive) return;

      if (error || !profile || profile.active !== true || profile.role !== "admin") {
        await supabase.auth.signOut();
        if (alive) {
          setCurrentUser(null);
          setLoginError("Bu hesap için yönetici erişimi bulunmuyor.");
          setAuthLoading(false);
        }
        return;
      }

      setCurrentUser(session.user);
      setAuthLoading(false);
    }

    supabase.auth.getSession().then(({ data }) => {
      verifySession(data.session);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        Promise.resolve().then(() => verifySession(session));
      }
    );

    return () => {
      alive = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let alive = true;

    async function loadMaintenanceSettings() {
      if (!currentUser) {
        setMaintenanceLoading(false);
        return;
      }

      setMaintenanceLoading(true);
      setMaintenanceError("");

      const { data, error } = await supabase
        .from("system_settings")
        .select("maintenance_mode, maintenance_message")
        .eq("id", true)
        .single();

      if (!alive) return;

      if (error) {
        setMaintenanceError("Bakım ayarları okunamadı: " + error.message);
      } else {
        setMaintenanceMode(data.maintenance_mode);
        setMaintenanceMessage(data.maintenance_message);
      }

      setMaintenanceLoading(false);
    }

    loadMaintenanceSettings();

    return () => {
      alive = false;
    };
  }, [currentUser]);

    const [editingId, setEditingId] = useState(null);
const [viewingLoad, setViewingLoad] = useState(null);
const [activePage, setActivePage] = useState("Genel Bakış");
  const [carrierApplications, setCarrierApplications] = useState([]);
  const [applicationsLoading, setApplicationsLoading] = useState(false);
  const [applicationsError, setApplicationsError] = useState("");
  const [applicationsNotice, setApplicationsNotice] = useState("");
  const [showForm, setShowForm] = useState(false);

  const [loads, setLoads] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("els_loads") || "[]");
    } catch {
      return [];
    }
  });
    const [carriers, setCarriers] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("els_carriers") || "[]");
    } catch {
      return [];
    }
  });

  const [vehicleForms, setVehicleForms] = useState([
    {
      plate: "",
      trailerPlate: "",
      registrationSerial: "",
      make: "",
      model: "",
      year: "",
      capacity: ""
    }
  ]);

  const [form, setForm] = useState({
    cargoType: "",
    tonnage: "",
    details: "",
    pickup: "",
    destination: "",
    customs: "",
    price: ""
  });

  useEffect(() => {
    if (!currentUser || activePage !== "Taşıyıcı Başvuruları") return;

    let alive = true;

    async function loadCarrierApplications() {
      setApplicationsLoading(true);
      setApplicationsError("");

      const { data, error } = await supabase
        .from("carrier_applications")
        .select("id, company_name, contact_name, contact_email, contact_phone, application_status, admin_note, created_at, vehicles_data")
        .order("created_at", { ascending: false });

      if (!alive) return;

      if (error) {
        setApplicationsError("Başvurular yüklenemedi: " + error.message);
      } else {
        setCarrierApplications(data || []);
      }

      setApplicationsLoading(false);
    }

    loadCarrierApplications();

    return () => {
      alive = false;
    };
  }, [currentUser, activePage]);

  async function reviewCarrierApplication(applicationId, decision) {
    const action = decision === "approved" ? "onaylamak" : "reddetmek";
    if (!window.confirm("Bu başvuruyu " + action + " istediğinize emin misiniz?")) return;

    setApplicationsError("");
    setApplicationsNotice("");

    const { error } = await supabase.rpc("review_carrier_application", {
      p_application_id: applicationId,
      p_decision: decision,
      p_admin_note: null
    });

    if (error) {
      setApplicationsError("İşlem başarısız: " + error.message);
      return;
    }

    setCarrierApplications(previous => previous.map(item =>
      item.id === applicationId
        ? { ...item, application_status: decision }
        : item
    ));

    setApplicationsNotice("Başvuru başarıyla " + (decision === "approved" ? "onaylandı." : "reddedildi."));
  }

  function updateField(event) {
    const { name, value } = event.target;
    setForm(previous => ({ ...previous, [name]: value }));
  }

  function addVehicleForm() {
    if (vehicleForms.length >= 3) {
      alert("En fazla 3 araç ekleyebilirsiniz.");
      return;
    }

    setVehicleForms([...vehicleForms, {
      plate: "",
      trailerPlate: "",
      registrationSerial: "",
      make: "",
      model: "",
      year: "",
      capacity: ""
    }]);
  }

  function updateVehicleField(index, field, value) {
    setVehicleForms(previous => previous.map((vehicle, i) =>
      i === index ? { ...vehicle, [field]: value } : vehicle
    ));
  }

  function saveLoad(event) {
    if (editingId !== null) {
  const updatedLoads = loads.map(load =>
    load.id === editingId
      ? { ...load, ...form }
      : load
  );

  setLoads(updatedLoads);
  localStorage.setItem("els_loads", JSON.stringify(updatedLoads));
  setEditingId(null);
  setShowForm(false);
  alert("Taşıma kaydı güncellendi.");
  return;
}
    event.preventDefault();

    const newLoad = {
      ...form,
      id: Date.now(),
      status: "Yeni kayıt",
      createdAt: new Date().toLocaleDateString("tr-TR")
    };

    const updatedLoads = [newLoad, ...loads];

    setLoads(updatedLoads);
    localStorage.setItem("els_loads", JSON.stringify(updatedLoads));

    setForm({
      cargoType: "",
      tonnage: "",
      details: "",
      pickup: "",
      destination: "",
      customs: "",
      price: ""
    });

    setShowForm(false);
    alert("Taşıma kaydı oluşturuldu.");
  }

    function startEdit(load) {
  setForm({
    cargoType: load.cargoType || "",
    tonnage: load.tonnage || "",
    details: load.details || "",
    pickup: load.pickup || "",
    destination: load.destination || "",
    customs: load.customs || "",
    price: load.price || ""
  });

  setEditingId(load.id);
  setShowForm(true);
  setViewingLoad(null);
}

function deleteLoad(id) {
  if (!window.confirm("Bu taşıma kaydını silmek istediğinize emin misiniz?")) {
    return;
  }

  const updatedLoads = loads.filter(load => load.id !== id);

  setLoads(updatedLoads);
  localStorage.setItem("els_loads", JSON.stringify(updatedLoads));
}

function viewLoad(load) {
  setViewingLoad(load);
}

function updateLoadStatus(id, status) {
  const updatedLoads = loads.map(load =>
    load.id === id ? { ...load, status } : load
  );

  setLoads(updatedLoads);
  localStorage.setItem("els_loads", JSON.stringify(updatedLoads));

  if (viewingLoad && viewingLoad.id === id) {
    setViewingLoad({ ...viewingLoad, status });
  }
}

function addCarrier(carrier) {
  const key = String(carrier.companyName || "").trim().toLocaleLowerCase("tr-TR");
  const matches = carriers.filter(c => String(c.companyName || "").trim().toLocaleLowerCase("tr-TR") === key);
  const oldVehicles = matches.flatMap(c => c.vehicles?.length ? c.vehicles : c.vehiclePlate ? [{ plate: c.vehiclePlate, registrationSerial: c.registrationSerial || "", make: c.make || "", model: c.model || "", year: c.year || "", capacity: c.capacity || "" }] : []);
  const newVehicles = carrier.vehicles || [];

  if (oldVehicles.length + newVehicles.length > 3) {
    alert("Bu firmaya en fazla 3 araç kaydedilebilir. Mevcut araç sayısı: " + oldVehicles.length + ". Başvuru kaydedilmedi.");
    return false;
  }

  let updatedCarriers;
  if (matches.length) {
    const first = matches[0];
    const vehicles = [...oldVehicles, ...newVehicles];
    const merged = {
      ...first, ...carrier, id: first.id, vehicles,
      vehiclePlate: vehicles[0]?.plate || "",
      vehicleCount: vehicles.length,
      status: matches.some(c => c.status === "Onaylandı") ? "Onaylandı" : "Beklemede"
    };
    updatedCarriers = [...carriers.filter(c => !matches.includes(c)), merged];
  } else {
    updatedCarriers = [...carriers, {
      ...carrier, id: Date.now(), status: "Beklemede",
      createdAt: new Date().toLocaleDateString("tr-TR")
    }];
  }

  setCarriers(updatedCarriers);
  localStorage.setItem("els_carriers", JSON.stringify(updatedCarriers));
  return true;
}

function approveCarrier(id) {
  const updatedCarriers = carriers.map(carrier =>
    carrier.id === id
      ? { ...carrier, status: "Onaylandı" }
      : carrier
  );

  setCarriers(updatedCarriers);
  localStorage.setItem("els_carriers", JSON.stringify(updatedCarriers));

  alert("Taşıyıcı firma onaylandı.");
}

function toggleCarrier(id) {
  const updated = carriers.map(c => c.id === id ? { ...c, isActive: c.isActive === false } : c);
  setCarriers(updated);
  localStorage.setItem("els_carriers", JSON.stringify(updated));
}

function deleteCarrier(id) {
  if (!confirm("Bu firmayı ve araç kayıtlarını kalıcı olarak silmek istediğine emin misin?")) return;
  const updated = carriers.filter(c => c.id !== id);
  setCarriers(updated);
  localStorage.setItem("els_carriers", JSON.stringify(updated));
}

function removeCarrierVehicle(id, index) {
  if (!confirm("Bu aracı firmadan çıkarmak istediğine emin misin?")) return;
  const updated = carriers.map(c => {
    if (c.id !== id) return c;
    const current = c.vehicles?.length ? c.vehicles : c.vehiclePlate ? [{
      plate: c.vehiclePlate,
      registrationSerial: c.registrationSerial || "",
      make: c.make || "",
      model: c.model || "",
      year: c.year || "",
      capacity: c.capacity || ""
    }] : [];
    const vehicles = current.filter((v, i) => i !== index);
    return { ...c, vehicles, vehiclePlate: vehicles[0]?.plate || "", vehicleCount: vehicles.length };
  });
  setCarriers(updated);
  localStorage.setItem("els_carriers", JSON.stringify(updated));
}

  async function handleLogin(event) {
    event.preventDefault();
    setLoginError("");
    setLoginLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: loginEmail.trim(),
        password: loginPassword
      });

      if (error) throw error;

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("id, role, active")
        .eq("id", data.user.id)
        .maybeSingle();

      if (profileError || !profile || profile.active !== true || profile.role !== "admin") {
        await supabase.auth.signOut();
        throw new Error("Bu hesap için yönetici erişimi bulunmuyor.");
      }

      setCurrentUser(data.user);
      setLoginPassword("");
    } catch (error) {
      setLoginError(error.message || "Giriş başarısız. Bilgilerinizi kontrol edin.");
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleLogout() {
    const { error } = await supabase.auth.signOut();
    if (error) {
      alert("Çıkış yapılamadı: " + error.message);
      return;
    }
    setCurrentUser(null);
    setLoginPassword("");
    setActivePage("Genel Bakış");
  }

  async function saveMaintenanceSettings() {
    setMaintenanceSaving(true);
    setMaintenanceError("");
    setMaintenanceNotice("");

    try {
      const { error } = await supabase
        .from("system_settings")
        .update({
          maintenance_mode: maintenanceMode,
          maintenance_message: maintenanceMessage,
          updated_at: new Date().toISOString(),
          updated_by: currentUser.id
        })
        .eq("id", true);

      if (error) throw error;

      setMaintenanceNotice("Bakım ayarları başarıyla kaydedildi.");
    } catch (error) {
      setMaintenanceError("Kaydetme başarısız: " + error.message);
    } finally {
      setMaintenanceSaving(false);
    }
  }

const inputStyle = {


    width: "100%",
    padding: "12px",
    border: "1px solid #d8deea",
    borderRadius: "7px",
    boxSizing: "border-box",
    fontSize: "14px",
    marginTop: "6px",
    background: "white"
  };

  const labelStyle = {
    display: "block",
    fontSize: "13px",
    fontWeight: "bold",
    marginBottom: "15px"
  };

  const buttonStyle = {
    background: "#2456a6",
    color: "white",
    border: 0,
    padding: "13px 18px",
    borderRadius: "7px",
    cursor: "pointer"
  };

  if (authLoading) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#f3f5f9", fontFamily: "Arial, sans-serif" }}>
        <p>ELS güvenli oturum kontrolü yapılıyor...</p>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#101b30", padding: "20px", fontFamily: "Arial, sans-serif" }}>
        <form onSubmit={handleLogin} style={{ width: "100%", maxWidth: "390px", background: "white", padding: "32px", borderRadius: "12px", boxSizing: "border-box" }}>
          <h2 style={{ marginTop: 0, color: "#172033" }}>ELS Yönetici Girişi</h2>
          <p style={{ color: "#64748b", fontSize: "14px", marginBottom: "25px" }}>Yönetim paneline erişmek için giriş yapın.</p>
          <label style={labelStyle}>
            E-posta
            <input type="email" required autoComplete="username" value={loginEmail} onChange={event => setLoginEmail(event.target.value)} style={inputStyle} />
          </label>
          <label style={labelStyle}>
            Şifre
            <input type="password" required autoComplete="current-password" value={loginPassword} onChange={event => setLoginPassword(event.target.value)} style={inputStyle} />
          </label>
          {loginError && <p style={{ color: "#b42318", fontSize: "13px" }}>{loginError}</p>}
          <button type="submit" disabled={loginLoading} style={{ ...buttonStyle, width: "100%", opacity: loginLoading ? 0.6 : 1 }}>
            {loginLoading ? "Giriş yapılıyor..." : "Giriş Yap"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div style={{
      display: "flex",
      minHeight: "100vh",
      background: "#f3f5f9",
      color: "#172033",
      fontFamily: "Arial, sans-serif"
    }}>

      <aside style={{
        width: "245px",
        flexShrink: 0,
        background: "#101b30",
        color: "white",
        padding: "25px 15px",
        boxSizing: "border-box"
      }}>
        <h2 style={{ margin: "0 0 5px" }}>ELS</h2>

        <div style={{
          fontSize: "11px",
          color: "#aab6ca",
          marginBottom: "35px"
        }}>
          EUROPE LOGISTIC SERVICE
        </div>

        {menu.map(item => (
          <button
            key={item}
            onClick={() => {
              setActivePage(item);
              setShowForm(false);
            }}
            style={{
              display: "block",
              width: "100%",
              padding: "13px",
              marginBottom: "6px",
              border: 0,
              borderRadius: "7px",
              textAlign: "left",
              color: "white",
              cursor: "pointer",
              background: activePage === item ? "#2456a6" : "transparent"
            }}
          >
            {item}
          </button>
        ))}

        <div style={{ marginTop: "30px", padding: "12px", borderTop: "1px solid #344258" }}>
          <p style={{ color: "#aab6ca", fontSize: "11px", overflowWrap: "anywhere" }}>
            Yönetici: {currentUser.email}
          </p>
          <button onClick={handleLogout} style={{ ...buttonStyle, width: "100%", background: "#b42318" }}>
            Güvenli Çıkış
          </button>
        </div>
      </aside>

      <main style={{
        flex: 1,
        padding: "30px",
        minWidth: 0,
        overflowX: "auto"
      }}>
        <h1 style={{ marginTop: 0 }}>{activePage}</h1>

        <p style={{ color: "#68758a" }}>
          ELS Logistics Yönetim Platformu
        </p>

        {activePage === "Taşımalar" ? (
          <>
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "12px",
              margin: "25px 0"
            }}>
              <div>
                <h2 style={{ margin: 0 }}>Taşıma Yönetimi</h2>
                <p style={{ color: "#68758a" }}>
                  Toplam kayıt: {loads.length}
                </p>
              </div>

              <button
                onClick={() => setShowForm(!showForm)}
                style={buttonStyle}
              >
                + Yeni Taşıma Oluştur
              </button>
            </div>

            {showForm && (
              <form
                onSubmit={saveLoad}
                style={{
                  background: "white",
                  padding: "22px",
                  borderRadius: "12px",
                  marginBottom: "25px"
                }}
              >
                <h3>Yeni Taşıma Bilgileri</h3>

                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))",
                  gap: "12px"
                }}>
                  <label style={labelStyle}>
                    Yük türü
                    <input
                      name="cargoType"
                      value={form.cargoType}
                      onChange={updateField}
                      required
                      placeholder="Örn. Paletli ürün"
                      style={inputStyle}
                    />
                  </label>

                  <label style={labelStyle}>
                    Tonaj
                    <input
                      name="tonnage"
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.tonnage}
                      onChange={updateField}
                      required
                      placeholder="Ton"
                      style={inputStyle}
                    />
                  </label>

                  <label style={labelStyle}>
                    Yükleme adresi
                    <input
                      name="pickup"
                      value={form.pickup}
                      onChange={updateField}
                      required
                      placeholder="Şehir, ülke, adres"
                      style={inputStyle}
                    />
                  </label>

                  <label style={labelStyle}>
                    Teslimat adresi
                    <input
                      name="destination"
                      value={form.destination}
                      onChange={updateField}
                      required
                      placeholder="Şehir, ülke, adres"
                      style={inputStyle}
                    />
                  </label>

                  <label style={labelStyle}>
                    Varış gümrüğü
                    <input
                      name="customs"
                      value={form.customs}
                      onChange={updateField}
                      required
                      placeholder="Gümrük noktası"
                      style={inputStyle}
                    />
                  </label>

                  <label style={labelStyle}>
                    Navlun bedeli (€)
                    <input
                      name="price"
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.price}
                      onChange={updateField}
                      required
                      placeholder="Euro"
                      style={inputStyle}
                    />
                  </label>
                </div>

                <label style={labelStyle}>
                  Yük detayları
                  <textarea
                    name="details"
                    value={form.details}
                    onChange={updateField}
                    placeholder="Ürün açıklaması, palet sayısı ve diğer bilgiler"
                    rows="4"
                    style={inputStyle}
                  />
                </label>

                <button type="submit" style={{
                  ...buttonStyle,
                  background: "#16834b"
                }}>
                  Taşımayı Kaydet
                </button>

                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  style={{
                    marginLeft: "10px",
                    padding: "13px 18px",
                    border: "1px solid #ccd3df",
                    borderRadius: "7px",
                    background: "white",
                    cursor: "pointer"
                  }}
                >
                  İptal
                </button>
              </form>
            )}

            <section style={{
              background: "white",
              padding: "20px",
              borderRadius: "12px",
              overflowX: "auto"
            }}>
              <h3>Taşıma Kayıtları</h3>

              {loads.length === 0 ? (
                <p style={{ color: "#68758a" }}>
                  Henüz taşıma kaydı bulunmuyor.
                </p>
              ) : (
                loads.map(load => (
                  <div
                    key={load.id}
                    style={{
                      border: "1px solid #e1e6ef",
                      borderRadius: "9px",
                      padding: "16px",
                      marginBottom: "12px"
                    }}
                  >
                    <strong>{load.cargoType}</strong>
<select
  value={load.status || "Yeni kayıt"}
  onChange={(event) => updateLoadStatus(load.id, event.target.value)}
  style={{
    float: "right",
    padding: "5px",
    border: "1px solid #d8deea",
    borderRadius: "6px",
    background: "white",
    color: "#16834b",
    fontSize: "12px"
  }}
>
  {loadStatuses.map(status => (
    <option key={status} value={status}>
      {status}
    </option>
  ))}
</select>
                    
    

                    <p>Yükleme: {load.pickup}</p>
                    <p>Teslimat: {load.destination}</p>
                    <p>Varış gümrüğü: {load.customs}</p>
                    <p>Tonaj: {load.tonnage} ton</p>
                    <p>Navlun: {load.price} €</p>
                    <p>Detay: {load.details || "Belirtilmedi"}</p>
                    <small>{load.createdAt}</small>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "12px" }}>
  <button onClick={() => viewLoad(load)} style={buttonStyle}>
    Görüntüle
  </button>

  <button
    onClick={() => startEdit(load)}
    style={{ ...buttonStyle, background: "#d18a18" }}
  >
    Düzenle
  </button>

  <button
    onClick={() => deleteLoad(load.id)}
    style={{ ...buttonStyle, background: "#c0392b" }}
  >
    Sil
  </button>
</div>
                  </div>
                ))
              )}
            </section>
            {viewingLoad && (
  <div style={{
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,0.55)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "20px",
    zIndex: 1000
  }}>
    <div style={{
      background: "white",
      padding: "25px",
      borderRadius: "12px",
      width: "100%",
      maxWidth: "550px",
      maxHeight: "85vh",
      overflowY: "auto"
    }}>
      <h2>Taşıma Detayları</h2>
      <p><strong>Yük türü:</strong> {viewingLoad.cargoType}</p>
      <p><strong>Tonaj:</strong> {viewingLoad.tonnage} ton</p>
      <p><strong>Yükleme:</strong> {viewingLoad.pickup}</p>
      <p><strong>Teslimat:</strong> {viewingLoad.destination}</p>
      <p><strong>Varış gümrüğü:</strong> {viewingLoad.customs}</p>
      <p><strong>Navlun:</strong> {viewingLoad.price} €</p>
      <p><strong>Yük detayları:</strong> {viewingLoad.details || "Belirtilmedi"}</p>
      <p>
  <strong>Durum:</strong>
  <select
    value={viewingLoad.status || "Yeni kayıt"}
    onChange={(event) =>
      updateLoadStatus(viewingLoad.id, event.target.value)
    }
    style={{
      marginLeft: "10px",
      padding: "6px",
      border: "1px solid #d8deea",
      borderRadius: "6px"
    }}
  >
    {loadStatuses.map(status => (
      <option key={status} value={status}>
        {status}
      </option>
    ))}
  </select>
</p>
      <p><strong>Oluşturulma:</strong> {viewingLoad.createdAt}</p>

      <button
        onClick={() => setViewingLoad(null)}
        style={buttonStyle}
      >
        Kapat
      </button>
    </div>
  </div>
)}
          </>
        ) : activePage === "Genel Bakış" ? (
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))",
            gap: "15px",
            marginTop: "25px"
          }}>
            {[
              ["Taşıma Kayıtları", loads.length],
              ["Taşıyıcı Firmalar", carriers.filter(carrier => carrier.status === "Onaylandı").length],
  "Taşıyıcı Başvuruları",
              ["Toplam Araç", carriers.reduce((total, carrier) => total + (carrier.vehicles?.length || Number(carrier.vehicleCount) || 0), 0)],
              ["Bekleyen İşlemler", "0"]
            ].map(([label, value]) => (
              <div key={label} style={{
                background: "white",
                padding: "22px",
                borderRadius: "12px"
              }}>
                <div style={{ fontSize: "13px", color: "#68758a" }}>
                  {label}
                </div>
                <h2>{value}</h2>
              </div>
            ))}
          </div>
        ) : (
          <section style={{
            background: "white",
            padding: "22px",
            borderRadius: "12px",
            marginTop: "25px"
          }}>
            <h3>{activePage}</h3>
            {activePage === "Ayarlar" && (
              <div style={{ marginTop: "20px", maxWidth: "650px" }}>
                <h2>Genel Sistem Ayarları</h2>
                <div style={{
                  background: "#f7f9fc",
                  padding: "20px",
                  borderRadius: "10px",
                  marginTop: "15px"
                }}>
                  <h3>Bakım Modu</h3>
                  {maintenanceLoading ? (
                    <p>Bakım ayarları yükleniyor...</p>
                  ) : (
                    <>
                      <label style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "12px",
                        fontWeight: "bold",
                        margin: "18px 0"
                      }}>
                        <input
                          type="checkbox"
                          checked={maintenanceMode}
                          onChange={event => {
                            setMaintenanceMode(event.target.checked);
                            setMaintenanceNotice("");
                          }}
                        />
                        Bakım modunu etkinleştir
                      </label>
                      <p style={{ fontSize: "13px", color: "#64748b" }}>
                        {maintenanceMode
                          ? "Bakım modu açık olarak kaydedilecek."
                          : "Bakım modu kapalı olarak kaydedilecek."}
                      </p>
                      <label style={labelStyle}>
                        Bakım mesajı
                        <textarea
                          value={maintenanceMessage}
                          onChange={event => {
                            setMaintenanceMessage(event.target.value);
                            setMaintenanceNotice("");
                          }}
                          rows={4}
                          style={{ ...inputStyle, resize: "vertical" }}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={maintenanceSaving}
                        onClick={saveMaintenanceSettings}
                        style={{
                          ...buttonStyle,
                          opacity: maintenanceSaving ? 0.6 : 1
                        }}
                      >
                        {maintenanceSaving ? "Kaydediliyor..." : "Bakım Ayarlarını Kaydet"}
                      </button>
                    </>
                  )}
                  {maintenanceError && (
                    <p style={{ color: "#b42318", marginTop: "15px" }}>
                      {maintenanceError}
                    </p>
                  )}
                  {maintenanceNotice && (
                    <p style={{ color: "#16834a", marginTop: "15px" }}>
                      {maintenanceNotice}
                    </p>
                  )}
                </div>
              </div>
            )}
            {activePage === "Taşıyıcı Firmalar" && (
  <div style={{ marginTop: "20px" }}>
    <h2>Yeni Taşıyıcı Firma Başvurusu</h2>

    <form onSubmit={(event) => {
      event.preventDefault();
      const formData = new FormData(event.currentTarget);
      const invalidVehicle = vehicleForms.find(v =>
        Number(v.capacity) > 3.5 && !v.trailerPlate.trim()
      );
      if (invalidVehicle) {
        alert("3,5 ton üzerindeki her araç için dorse plakası zorunludur.");
        return;
      }
      const saved = addCarrier({
        companyName: formData.get("companyName"),
        contactName: formData.get("contactName"),
        phone: formData.get("phone"),
        email: formData.get("email"),
        vehicles: vehicleForms,
        vehiclePlate: vehicleForms[0].plate,
        vehicleCount: vehicleForms.length
      });
      if (!saved) return;
      event.currentTarget.reset();
      setVehicleForms([{ plate: "", trailerPlate: "", registrationSerial: "", make: "", model: "", year: "", capacity: "" }]);
      alert("Firma başvurusu kaydedildi.");
    }}>
      <label style={labelStyle}>Firma adı</label>
      <input name="companyName" required style={inputStyle} />
      <label style={labelStyle}>Yetkili kişi</label>
      <input name="contactName" required style={inputStyle} />
      <label style={labelStyle}>Telefon</label>
      <input name="phone" required style={inputStyle} />
      <label style={labelStyle}>E-posta</label>
      <input name="email" type="email" style={inputStyle} />

      <h3 style={{ marginTop: "25px" }}>Firma Araçları</h3>
      {vehicleForms.map((vehicle, index) => (
        <div key={index} style={{ background: "#f7f9fc", padding: "16px", borderRadius: "10px", marginTop: "12px" }}>
          <h4>Araç {index + 1}</h4>
          <label style={labelStyle}>Plaka</label>
          <input required value={vehicle.plate} onChange={event => updateVehicleField(index, "plate", event.target.value)} style={inputStyle} />
          <label style={labelStyle}>Dorse plakası (3,5 ton üzeri zorunlu)</label>
          <input value={vehicle.trailerPlate} onChange={event => updateVehicleField(index, "trailerPlate", event.target.value)} style={inputStyle} />
          <label style={labelStyle}>Ruhsat seri numarası</label>
          <input required value={vehicle.registrationSerial} onChange={event => updateVehicleField(index, "registrationSerial", event.target.value)} style={inputStyle} />
          <label style={labelStyle}>Marka</label>
          <input required value={vehicle.make} onChange={event => updateVehicleField(index, "make", event.target.value)} style={inputStyle} />
          <label style={labelStyle}>Model</label>
          <input required value={vehicle.model} onChange={event => updateVehicleField(index, "model", event.target.value)} style={inputStyle} />
          <label style={labelStyle}>Model yılı</label>
          <input required type="number" min="1980" value={vehicle.year} onChange={event => updateVehicleField(index, "year", event.target.value)} style={inputStyle} />
          <label style={labelStyle}>Taşıma kapasitesi (ton)</label>
          <input required type="number" min="0.1" step="0.1" value={vehicle.capacity} onChange={event => updateVehicleField(index, "capacity", event.target.value)} style={inputStyle} />
          {Number(vehicle.capacity) > 3.5 && !vehicle.trailerPlate.trim() && (
            <p style={{ color: "#b42318", fontSize: "13px" }}>3,5 ton üzerindeki araçlarda dorse plakası zorunludur.</p>
          )}
        </div>
      ))}
      <button type="button" disabled={vehicleForms.length >= 3} onClick={addVehicleForm} style={{ ...buttonStyle, marginTop: "15px", opacity: vehicleForms.length >= 3 ? 0.5 : 1 }}>
        + Araç Ekle ({vehicleForms.length}/3)
      </button>
      <label style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "20px" }}>
        <input type="checkbox" name="terms" required />
        Elektronik üyelik ve sözleşme şartlarını okudum, kabul ediyorum.
      </label>
      <button type="submit" style={{ ...buttonStyle, marginTop: "15px" }}>Başvuruyu Kaydet</button>
    </form>

      <h2 style={{ marginTop: "30px" }}>Firma Başvuruları</h2>
     {carriers.length === 0 ? (
  <p>Henüz firma başvurusu yok.</p>
) : (
  carriers.map(carrier => (
    <div key={carrier.id} style={{
      background: "#f7f9fc",
      padding: "15px",
      borderRadius: "10px",
      marginTop: "12px"
    }}>
      <strong>{carrier.companyName}</strong>
      <p>Yetkili: {carrier.contactName}</p>
      <p>Telefon: {carrier.phone}</p>
      <p>E-posta: {carrier.email || "Belirtilmedi"}</p>
      {carrier.vehicles?.length || carrier.vehiclePlate ? (
        <div style={{ overflowX: "auto", marginTop: "12px" }}>
          <table style={{ width: "100%", minWidth: "650px", borderCollapse: "collapse", background: "white" }}>
            <thead>
              <tr style={{ background: "#e9eef5", textAlign: "left" }}>
                {["Plaka", "Ruhsat Seri No", "Marka", "Model", "Model Yılı", "Kapasite (Ton)", "İşlem"].map(title => (
                  <th key={title} style={{ padding: "10px", borderBottom: "1px solid #d5dce5" }}>{title}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(carrier.vehicles?.length ? carrier.vehicles : [{
                plate: carrier.vehiclePlate,
                registrationSerial: carrier.registrationSerial || "",
                make: carrier.make || "",
                model: carrier.model || "",
                year: carrier.year || "",
                capacity: carrier.capacity || ""
              }]).map((vehicle, index) => (
                <tr key={index}>
                  <td style={{ padding: "10px", borderBottom: "1px solid #e5e7eb" }}>{vehicle.plate || "-"}</td>
                  <td style={{ padding: "10px", borderBottom: "1px solid #e5e7eb" }}>{vehicle.registrationSerial || "-"}</td>
                  <td style={{ padding: "10px", borderBottom: "1px solid #e5e7eb" }}>{vehicle.make || "-"}</td>
                  <td style={{ padding: "10px", borderBottom: "1px solid #e5e7eb" }}>{vehicle.model || "-"}</td>
                  <td style={{ padding: "10px", borderBottom: "1px solid #e5e7eb" }}>{vehicle.year || "-"}</td>
                  <td style={{ padding: "10px", borderBottom: "1px solid #e5e7eb" }}>{vehicle.capacity || "-"}</td>
                  <td style={{ padding: "8px", borderBottom: "1px solid #e5e7eb" }}>
                    <button type="button" onClick={() => removeCarrierVehicle(carrier.id, index)} style={{ ...buttonStyle, background: "#b42318", padding: "7px 10px" }}>Araç Çıkar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p>Henüz araç bilgisi yok.</p>}
      <p>Başvuru durumu: {carrier.status}</p>
      <p>Firma erişimi: {carrier.isActive === false ? "Devre dışı" : "Aktif"}</p>
      <button type="button" onClick={() => toggleCarrier(carrier.id)} style={{ ...buttonStyle, margin: "8px 5px 0 0", background: carrier.isActive === false ? "#16834a" : "#d97706" }}>
        {carrier.isActive === false ? "Yeniden Aktifleştir" : "Devre Dışı Bırak"}
      </button>
      <button type="button" onClick={() => deleteCarrier(carrier.id)} style={{ ...buttonStyle, marginTop: "8px", background: "#b42318" }}>
        Firmayı Sil
      </button>

      {carrier.status === "Beklemede" && (
        <button
          type="button"
          onClick={() => approveCarrier(carrier.id)}
          style={{ ...buttonStyle, marginTop: "10px" }}
        >
          Onayla
        </button>
      )}
    </div>
  ))
)}
    <p>Firma başvuruları ve onay işlemleri burada yönetilecek.</p>
      </div>
      )}
  

            {activePage === "Taşıyıcı Başvuruları" && (
              <div style={{ marginTop: "20px" }}>
                {applicationsLoading && <p>Başvurular yükleniyor...</p>}
                {applicationsError && <p style={{ color: "#b42318" }}>{applicationsError}</p>}
                {applicationsNotice && <p style={{ color: "#16834a" }}>{applicationsNotice}</p>}
                {!applicationsLoading && carrierApplications.length === 0 && !applicationsError && <p>Henüz taşıyıcı başvurusu bulunmuyor.</p>}
                {carrierApplications.map(app => (
                  <div key={app.id} style={{ border: "1px solid #ddd", borderRadius: "10px", padding: "16px", marginBottom: "14px" }}>
                    <h3>{app.company_name}</h3>
                    <p>Yetkili: {app.contact_name}</p>
                    <p>E-posta: {app.contact_email}</p>
                    <p>Telefon: {app.contact_phone}</p>
                    <p>Durum: {app.application_status}</p>
                    <h4>Araçlar</h4>
                    {(Array.isArray(app.vehicles_data) ? app.vehicles_data : []).map((v, i) => (
                      <p key={i}>Araç {i + 1}: {v.plate} | Dorse: {v.trailerPlate || "-"} | {v.make || ""} {v.model || ""} | Tonaj: {v.capacity}</p>
                    ))}
                    {app.application_status === "pending" && (
                      <>
                        <button type="button" onClick={() => reviewCarrierApplication(app.id, "approved")} style={{ ...buttonStyle, marginRight: "8px" }}>Onayla</button>
                        <button type="button" onClick={() => reviewCarrierApplication(app.id, "rejected")} style={{ ...buttonStyle, background: "#b42318" }}>Reddet</button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
            {activePage !== "Taşıyıcı Başvuruları" && (
              <p>Bu bölümün işlevleri sonraki geliştirme aşamasında eklenecek.</p>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
