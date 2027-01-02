import VehicleAreaSearch from "./VehicleAreaSearch.jsx";
import React, { useState, useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { supabase } from "./supabase";
import ReactDOM from "react-dom/client";
import "./style.css";
import nFirtinaLogo from "../android-app/assets/images/lunaris-logo.png";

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
  "Lunaris Freight",
  "Fabrika Yönetimi",
  "Fabrika Başvuruları",
  "Taşıyıcı Firmalar",
  "Taşıyıcı Başvuruları",
  "Sürücüler",
  "Araçlar",
  "Araç Takip",
  "Boş Araç Bildirimleri",
  "Belgeler",
  "Ödemeler",
  "Ayarlar"
];


const freightQuickPayEurope = new Set([
  "germany","almanya","de","france","fransa","fr",
  "netherlands","hollanda","nl","belgium","belçika","belcika","be",
  "luxembourg","lüxemburg","lu","austria","avusturya","at",
  "switzerland","isviçre","isvicre","ch","italy","italya","it",
  "spain","ispanya","es","portugal","portekiz","pt",
  "united kingdom","uk","birleşik krallık","birlesik krallik","gb",
  "ireland","irlanda","ie","poland","polonya","pl",
  "czechia","çekya","cekya","cz","slovakia","slovakya","sk",
  "hungary","macaristan","hu","romania","romanya","ro",
  "bulgaria","bulgaristan","bg","greece","yunanistan","gr",
  "denmark","danimarka","dk","sweden","isveç","isvec","se",
  "norway","norveç","norvec","no","finland","finlandiya","fi",
  "estonia","estonya","ee","latvia","letonya","lv",
  "lithuania","litvanya","lt","slovenia","slovenya","si",
  "croatia","hırvatistan","hirvatistan","hr","serbia","sırbistan","sirbistan","rs",
  "bosnia and herzegovina","bosna hersek","ba",
  "north macedonia","kuzey makedonya","mk","montenegro","karadağ","karadag","me",
  "albania","arnavutluk","al","ukraine","ukrayna","ua",
  "moldova","md","iceland","izlanda","is"
]);

function isEuropeToTurkeyFreight(load) {
  const pickup = String(load.pickup_country || "").trim().toLowerCase();
  const delivery = String(load.delivery_country || "").trim().toLowerCase();
  return freightQuickPayEurope.has(pickup) &&
    ["turkey", "türkiye", "turkiye", "tr"].includes(delivery);
}


function VehicleTrackingMap({ locations, focusVehicleId = null }) {
  const mapElement = useRef(null);
  const mapInstance = useRef(null);
  const markerLayer = useRef(null);

  useEffect(() => {
    if (!mapElement.current || mapInstance.current) return;

    const map = L.map(mapElement.current, {
      scrollWheelZoom: true
    }).setView([39, 35], 6);

    L.TileLayer.prototype.options.referrerPolicy =
      "strict-origin-when-cross-origin";

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(map);

    mapInstance.current = map;
    markerLayer.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapInstance.current = null;
      markerLayer.current = null;
    };
  }, []);

  useEffect(() => {
    const layer = markerLayer.current;
    const map = mapInstance.current;
    if (!layer || !map) return;

    layer.clearLayers();
    const bounds = [];

    const escapeHtml = value => String(value ?? "").replace(
      /[&<>"']/g,
      char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;",
        '"': "&quot;", "'": "&#39;"
      })[char]
    );

    locations.forEach(location => {
      const lat = Number(location.latitude);
      const lng = Number(location.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return;

      const recorded = location.recorded_at
        ? new Date(location.recorded_at)
        : null;
      const stale = !recorded || Date.now() - recorded.getTime() > 120000;
      const timeText = recorded && !Number.isNaN(recorded.getTime())
        ? recorded.toLocaleString("tr-TR")
        : "Zaman bilgisi yok";

      const marker = L.circleMarker([lat, lng], {
        radius: 9,
        color: stale ? "#d97706" : "#16a34a",
        fillColor: stale ? "#f59e0b" : "#22c55e",
        fillOpacity: 0.9,
        weight: 2
      });

      marker.bindPopup(
        `<strong>${escapeHtml(location.plate_number)}</strong><br>` +
        `${escapeHtml(location.driver_name || "Sürücü bilgisi yok")}<br>` +
        `${escapeHtml(location.company_name || "Firma bilgisi yok")}<br>` +
        `Son sinyal: ${escapeHtml(timeText)}<br>` +
        `<strong>${stale ? "Eski konum" : "Güncel konum"}</strong>`
      );

      marker.options.vehicleId = location.vehicle_id;
      marker.addTo(layer);
      bounds.push([lat, lng]);
    });

    if (bounds.length === 1) {
      map.setView(bounds[0], 13);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [35, 35], maxZoom: 13 });
    }
  }, [locations]);

  useEffect(() => {
    if (!focusVehicleId) return;
    const map = mapInstance.current;
    const layer = markerLayer.current;
    if (!map || !layer) return;

    let focusedMarker = null;
    layer.eachLayer(marker => {
      if (marker.options?.vehicleId === focusVehicleId) {
        focusedMarker = marker;
      }
    });

    if (focusedMarker) {
      map.setView(focusedMarker.getLatLng(), 15, { animate: true });
      focusedMarker.openPopup();
    }
  }, [focusVehicleId, locations]);

  return (
    <div
      id="live-vehicle-map"
      ref={mapElement}
      style={{
        width: "100%",
        height: "430px",
        borderRadius: "12px",
        overflow: "hidden",
        background: "#e2e8f0",
        zIndex: 1
      }}
    />
  );
}

function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [appRole, setAppRole] = useState(null);
  const [factoryContext, setFactoryContext] = useState(null);
  const [carrierContext, setCarrierContext] = useState(null);
  const [factoryLoads, setFactoryLoads] = useState([]);
  const [factoryLoadsLoading, setFactoryLoadsLoading] = useState(false);
  const [factoryLoadsError, setFactoryLoadsError] = useState("");
  const [factoryLoadsNotice, setFactoryLoadsNotice] = useState("");
  const [factoryAddressEdits, setFactoryAddressEdits] = useState({});
  const [factoryAddressHistory, setFactoryAddressHistory] = useState({});
  const [factoryForm, setFactoryForm] = useState({
    pickup_address: "", pickup_city: "", pickup_country: "",
    delivery_address: "", delivery_city: "", delivery_country: "",
    cargo_type: "", cargo_description: "", tonnage: "",
    pickup_at: "", delivery_at: "", customs_location: "",
    factory_payment_due_at: "", pickup_customs_location: "",
    delivery_customs_location: "", vehicle_type: "",
    required_capacity_tons: "", required_length_mm: "",
    required_width_mm: "", required_height_mm: "",
    required_pallet_capacity: "", initial_factory_price: ""
  });

  const [authLoading, setAuthLoading] = useState(true);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [factoryApplicationOpen, setFactoryApplicationOpen] = useState(false);
  const [factoryApplicationLoading, setFactoryApplicationLoading] = useState(false);
  const [factoryApplicationError, setFactoryApplicationError] = useState("");
  const [factoryApplicationNotice, setFactoryApplicationNotice] = useState("");
  const [factoryApplicationForm, setFactoryApplicationForm] = useState({
    company_name: "", contact_full_name: "", email: "",
    phone: "", country: "", address: "", tax_number: "",
    password: "", password_confirm: ""
  });
  const [factoryLoadNumber, setFactoryLoadNumber] = useState("");
  const [factoryTracking, setFactoryTracking] = useState(null);
  const [factoryTrackingLoading, setFactoryTrackingLoading] = useState(false);
  const [factoryTrackingError, setFactoryTrackingError] = useState("");
  const [expandedFactoryLoadId, setExpandedFactoryLoadId] = useState(null);
  const [factoryGpsVisible, setFactoryGpsVisible] = useState(false);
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
        .select("id, role, active, company_id")
        .eq("id", session.user.id)
        .maybeSingle();

      if (!alive) return;

      if (error || !profile || profile.active !== true) {
        await supabase.auth.signOut();
        if (alive) {
          setCurrentUser(null);
          setAppRole(null);
          setFactoryContext(null);
          setLoginError("Bu hesap için erişim yetkisi bulunmuyor.");
          setAuthLoading(false);
        }
        return;
      }

      let nextCarrierContext = null;

      if (profile.role === "carrier") {
        if (!profile.company_id) {
          await supabase.auth.signOut();
          setCarrierContext(null);
          setLoginError("Taşıyıcı hesabına bağlı şirket bulunamadı.");
          setAuthLoading(false);
          return;
        }

        const { data: carrierCompany, error: carrierCompanyError } = await supabase
          .from("carrier_companies")
          .select("id, carrier_level, company_name")
          .eq("id", profile.company_id)
          .maybeSingle();

        if (carrierCompanyError || !carrierCompany) {
          await supabase.auth.signOut();
          setCarrierContext(null);
          setLoginError("Taşıyıcı şirket bilgileri alınamadı.");
          setAuthLoading(false);
          return;
        }

        nextCarrierContext = {
          companyId: carrierCompany.id,
          companyName: carrierCompany.company_name,
          carrierLevel: Number(carrierCompany.carrier_level)
        };
      }

      if (profile.role === "admin" || profile.role === "staff" || profile.role === "driver" || profile.role === "carrier") {
        setAppRole(profile.role);
        setFactoryContext(null);
      } else if (profile.role === "factory") {
        const { data: factoryRows, error: factoryError } = await supabase.rpc("get_my_factory_context");
        const factory = Array.isArray(factoryRows) ? factoryRows[0] : null;
        if (factoryError || !factory) {
          await supabase.auth.signOut();
          if (alive) {
            setCurrentUser(null);
            setAppRole(null);
            setFactoryContext(null);
            setLoginError("Bu hesap için fabrika erişimi bulunmuyor.");
            setAuthLoading(false);
          }
          return;
        }
        setAppRole("factory");
        setFactoryContext(factory);
      } else {
        await supabase.auth.signOut();
        if (alive) {
          setCurrentUser(null);
          setAppRole(null);
          setFactoryContext(null);
          setLoginError("Geçersiz hesap rolü.");
          setAuthLoading(false);
        }
        return;
      }

      setCarrierContext(nextCarrierContext);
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
const [expandedVehicleId, setExpandedVehicleId] = useState(null);
const [vehiclePlateSearch, setVehiclePlateSearch] = useState("");
const [searchedVehiclePlate, setSearchedVehiclePlate] = useState("");
const [activePage, setActivePage] = useState("Genel Bakış");
  const [carrierApplications, setCarrierApplications] = useState([]);
  const [applicationsLoading, setApplicationsLoading] = useState(false);
  const [applicationsError, setApplicationsError] = useState("");
  const [applicationsNotice, setApplicationsNotice] = useState("");
  const [showForm, setShowForm] = useState(false);

  const [loads, setLoads] = useState([]);
  const [loadsLoading, setLoadsLoading] = useState(false);
  const [loadsError, setLoadsError] = useState("");
  const [freightLoads, setFreightLoads] = useState([]);
  const [freightLoading, setFreightLoading] = useState(false);
  const [freightError, setFreightError] = useState("");
  const [freightNotice, setFreightNotice] = useState("");
  const [freightOfferPrices, setFreightOfferPrices] = useState({});
  const [freightQuickPay, setFreightQuickPay] = useState({});
  const [carrierFreightLoads, setCarrierFreightLoads] = useState([]);
  const [carrierFreightLoading, setCarrierFreightLoading] = useState(false);
  const [carrierFreightError, setCarrierFreightError] = useState("");
  const [carrierFreightNotice, setCarrierFreightNotice] = useState("");
  const [carrierFreightPaymentOptions, setCarrierFreightPaymentOptions] = useState({});
  const [carrierFreightBusyId, setCarrierFreightBusyId] = useState(null);
  const [factoryCompanies, setFactoryCompanies] = useState([]);
  const [factoryAdminLoading, setFactoryAdminLoading] = useState(false);
  const [factoryAdminError, setFactoryAdminError] = useState("");
  const [factoryAdminNotice, setFactoryAdminNotice] = useState("");
  const [newFactoryName, setNewFactoryName] = useState("");
  const [factoryMemberEmail, setFactoryMemberEmail] = useState("");
  const [selectedFactoryCompanyId, setSelectedFactoryCompanyId] = useState("");
  const [factoryApplications, setFactoryApplications] = useState([]);
  const [factoryApplicationsLoading, setFactoryApplicationsLoading] = useState(false);
  const [factoryApplicationsError, setFactoryApplicationsError] = useState("");
  const [factoryApplicationsNotice, setFactoryApplicationsNotice] = useState("");

  useEffect(() => {
    if (!currentUser || appRole !== "admin" || activePage !== "Fabrika Yönetimi") return;
    let alive = true;
    async function loadFactoryCompanies() {
      setFactoryAdminLoading(true);
      const { data, error } = await supabase.rpc("admin_get_factory_companies");
      if (!alive) return;
      if (error) setFactoryAdminError(error.message);
      else {
        const rows = Array.isArray(data) ? data : [];
        setFactoryCompanies(rows);
        setFactoryAdminError("");
        if (!selectedFactoryCompanyId && rows.length) setSelectedFactoryCompanyId(rows[0].id);
      }
      setFactoryAdminLoading(false);
    }
    loadFactoryCompanies();
    return () => { alive = false; };
  }, [currentUser, appRole, activePage]);

  useEffect(() => {
    if (!currentUser || appRole !== "admin" || activePage !== "Fabrika Başvuruları") return;
    let alive = true;
    async function loadApplications() {
      setFactoryApplicationsLoading(true);
      setFactoryApplicationsError("");
      const { data, error } = await supabase.functions.invoke("factory-applications", {
        body: { action: "list" }
      });
      if (!alive) return;
      if (error) setFactoryApplicationsError(error.message || "Başvurular yüklenemedi.");
      else setFactoryApplications(data?.applications || []);
      setFactoryApplicationsLoading(false);
    }
    loadApplications();
    return () => { alive = false; };
  }, [currentUser, appRole, activePage]);

  async function handleFactoryApplicationSubmit(event) {
    event.preventDefault();
    setFactoryApplicationError("");
    setFactoryApplicationNotice("");
    if (factoryApplicationForm.password.length < 8) {
      setFactoryApplicationError("Şifre en az 8 karakter olmalıdır.");
      return;
    }
    if (factoryApplicationForm.password !== factoryApplicationForm.password_confirm) {
      setFactoryApplicationError("Şifreler birbiriyle eşleşmiyor.");
      return;
    }
    setFactoryApplicationLoading(true);
    const { password_confirm, ...applicationData } = factoryApplicationForm;
    const { data, error } = await supabase.functions.invoke("factory-applications", {
      body: { action: "submit", ...applicationData }
    });
    if (error || data?.error) {
      setFactoryApplicationError(data?.error || error?.message || "Başvuru gönderilemedi.");
    } else {
      setFactoryApplicationNotice(data?.message || "Başvurunuz alındı.");
      setFactoryApplicationForm({
        company_name: "", contact_full_name: "", email: "",
        phone: "", country: "", address: "", tax_number: "",
        password: "", password_confirm: ""
      });
      setFactoryApplicationOpen(false);
    }
    setFactoryApplicationLoading(false);
  }

  async function handleFactoryApplicationDecision(applicationId, action) {
    setFactoryApplicationsError("");
    setFactoryApplicationsNotice("");
    let reason = "";
    if (action === "reject") {
      reason = window.prompt("Red nedeni (isteğe bağlı):") || "";
      if (!window.confirm("Bu fabrika başvurusunu reddetmek istiyor musunuz?")) return;
    } else if (!window.confirm("Başvuruyu onaylayıp fabrika hesabını etkinleştirmek istiyor musunuz?")) {
      return;
    }

    setFactoryApplicationsLoading(true);
    const { data, error } = await supabase.functions.invoke("factory-applications", {
      body: { action, application_id: applicationId, reason }
    });
    if (error || data?.error) {
      setFactoryApplicationsError(data?.error || error?.message || "İşlem tamamlanamadı.");
    } else {
      setFactoryApplicationsNotice(data?.message || "Başvuru güncellendi.");
      const refreshed = await supabase.functions.invoke("factory-applications", {
        body: { action: "list" }
      });
      if (refreshed.error) setFactoryApplicationsError(refreshed.error.message);
      else setFactoryApplications(refreshed.data?.applications || []);
    }
    setFactoryApplicationsLoading(false);
  }

  async function handleCreateFactoryCompany(event) {
    event.preventDefault();
    setFactoryAdminError("");
    setFactoryAdminNotice("");
    if (!newFactoryName.trim()) return setFactoryAdminError("Fabrika şirket adını girin.");
    setFactoryAdminLoading(true);
    const { data, error } = await supabase.rpc("admin_create_factory_company", {
      p_company_name: newFactoryName.trim()
    });
    if (error) setFactoryAdminError(error.message);
    else {
      setNewFactoryName("");
      setSelectedFactoryCompanyId(data);
      setFactoryAdminNotice("Fabrika şirketi oluşturuldu.");
      const refreshed = await supabase.rpc("admin_get_factory_companies");
      if (!refreshed.error) setFactoryCompanies(Array.isArray(refreshed.data) ? refreshed.data : []);
    }
    setFactoryAdminLoading(false);
  }

  async function handleAddFactoryMember(event) {
    event.preventDefault();
    setFactoryAdminError("");
    setFactoryAdminNotice("");
    if (!selectedFactoryCompanyId) return setFactoryAdminError("Önce bir fabrika seçin.");
    if (!factoryMemberEmail.trim()) return setFactoryAdminError("Kullanıcı e-posta adresini girin.");
    setFactoryAdminLoading(true);
    const { error } = await supabase.rpc("admin_add_factory_member", {
      p_factory_company_id: selectedFactoryCompanyId,
      p_user_email: factoryMemberEmail.trim()
    });
    if (error) setFactoryAdminError(error.message);
    else {
      setFactoryMemberEmail("");
      setFactoryAdminNotice("Kullanıcı fabrikaya bağlandı.");
      const refreshed = await supabase.rpc("admin_get_factory_companies");
      if (!refreshed.error) setFactoryCompanies(Array.isArray(refreshed.data) ? refreshed.data : []);
    }
    setFactoryAdminLoading(false);
  }


  async function runFreightAdminAction(rpcName, loadId, price, quickpayEnabled = false) {
    setFreightError("");
    setFreightNotice("");

    const args = { p_freight_load_id: loadId };
    if (price !== undefined) args.p_offered_price = Number(price);
    if (rpcName === "admin_publish_freight_load") args.p_quickpay_enabled = quickpayEnabled;

    const { error } = await supabase.rpc(rpcName, args);

    if (error) {
      setFreightError(error.message);
      return;
    }

    const { data, error: refreshError } = await supabase.rpc(
      "admin_get_lunaris_freight_loads"
    );

    if (refreshError) {
      setFreightError(refreshError.message);
      return;
    }

    setFreightLoads(Array.isArray(data) ? data : []);
    setFreightNotice("İşlem başarıyla tamamlandı.");
  }

  async function acceptCarrierFreight(load) {
    setCarrierFreightError("");
    setCarrierFreightNotice("");
    setCarrierFreightBusyId(load.freight_load_id);

    try {
      const { error } = await supabase.rpc("accept_lunaris_freight_load", {
        p_freight_load_id: load.freight_load_id,
        p_payment_option: carrierFreightPaymentOptions[load.freight_load_id] || "standard"
      });

      if (error) throw error;

      const { data, error: refreshError } = await supabase.rpc("get_my_lunaris_freight_loads");
      if (refreshError) throw refreshError;

      setCarrierFreightLoads(Array.isArray(data) ? data : []);
      setCarrierFreightNotice("Yük başarıyla kabul edildi.");
    } catch (error) {
      setCarrierFreightError(error.message || "Yük kabul edilemedi.");
    } finally {
      setCarrierFreightBusyId(null);
    }
  }

  const [carrierOfferBusyId, setCarrierOfferBusyId] = useState(null);
  const [carrierOfferNotice, setCarrierOfferNotice] = useState("");
  const [carrierOfferError, setCarrierOfferError] = useState("");
  const [carrierAssignmentLoad, setCarrierAssignmentLoad] = useState(null);
  const [carrierAssignmentDriverId, setCarrierAssignmentDriverId] = useState("");
  const [carrierAssignmentVehicleId, setCarrierAssignmentVehicleId] = useState("");
  const [carrierAssignmentBusy, setCarrierAssignmentBusy] = useState(false);

  const [approvedCompanies, setApprovedCompanies] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [companiesLoading, setCompaniesLoading] = useState(false);
  const [companiesError, setCompaniesError] = useState("");
  const [availabilityReports, setAvailabilityReports] = useState([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState("");
  const [availabilityVehicleId, setAvailabilityVehicleId] = useState("");
  const [availabilityCountry, setAvailabilityCountry] = useState("");
  const [availabilityCity, setAvailabilityCity] = useState("");
  const [availabilityDate, setAvailabilityDate] = useState("");
  const [availabilitySubmitBusy, setAvailabilitySubmitBusy] = useState(false);
  const [availabilityNotice, setAvailabilityNotice] = useState("");
  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [overviewEvidence, setOverviewEvidence] = useState([]);
  const [overviewLoads, setOverviewLoads] = useState([]);
  const [overviewFilter, setOverviewFilter] = useState(null);
  const [payments, setPayments] = useState([]);
  const [resourcesLoading, setResourcesLoading] = useState(false);
  const [resourcesError, setResourcesError] = useState("");
  const [trackingData, setTrackingData] = useState({
    vehicles: [],
    loads: [],
    locations: [],
    evidence: [],
    updatedAt: null
  });
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState("");
  const [selectedEvidence, setSelectedEvidence] = useState(null);
  const [evidencePreviewUrl, setEvidencePreviewUrl] = useState("");
  const [evidencePreviewLoading, setEvidencePreviewLoading] = useState(false);
  const [evidencePreviewError, setEvidencePreviewError] = useState("");
  const [documentReviewReason, setDocumentReviewReason] = useState("");
  const [documentReviewSaving, setDocumentReviewSaving] = useState(false);
  const [documentReviewError, setDocumentReviewError] = useState("");
  const [expandedEvidenceLoadId, setExpandedEvidenceLoadId] = useState(null);
  const [loadSearchQuery, setLoadSearchQuery] = useState("");
  const [searchedLoadId, setSearchedLoadId] = useState(null);
  const [focusedTrackingVehicleId, setFocusedTrackingVehicleId] = useState(null);
  const [trackingSearchMessage, setTrackingSearchMessage] = useState("");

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

  const [quickpayEnabled, setQuickpayEnabled] = useState(false);

  const [form, setForm] = useState({
    cargoType: "",
    tonnage: "",
    details: "",
    pickup: "",
    destination: "",
    customs: "",
    price: "",
    carrierCompanyId: "",
    pickupAt: "",
    deliveryAt: "",
    standardMaturityDays: ""
  });

  useEffect(() => {
    if (!currentUser || (activePage !== "Taşımalar" && activePage !== "Genel Bakış")) return;

    let alive = true;

    async function loadTransportData() {
      setLoadsLoading(true);
      setLoadsError("");

      // Taşıyıcı: yalnızca kendi firmasına ait yetkili RPC sonuçları.
      // Genel admin tablolarına toplu erişim yapılmaz.
      if (appRole === "carrier") {
        try {
          const [offersResult, historyResult] = await Promise.all([
            supabase.rpc("get_carrier_load_offers_v2"),
            supabase.rpc("get_my_carrier_completed_loads_v2")
          ]);

          if (!alive) return;

          if (offersResult.error || historyResult.error) {
            const error = offersResult.error || historyResult.error;
            setLoadsError("Taşıyıcı yükleri yüklenemedi: " + error.message);
            setLoads([]);
          } else {
            const offers = (offersResult.data || []).map(item => ({
              ...item,
              id: item.load_id,
              cargoType: item.cargo_type || "",
              details: item.cargo_description || "",
              pickup: item.pickup_address || "",
              destination: item.delivery_address || "",
              customs: item.customs_location || "",
              price: item.agreed_price ?? "",
              carrier_offer_status: item.offer_status,
              company_name: "Kendi taşıma firmanız",
              driver_name: "Atama bilgisi yüklenecek",
              vehicle_plate: "Atama bilgisi yüklenecek",
              status: item.offer_status === "accepted" ? "accepted" : "created",
              createdAt: item.created_at
                ? new Date(item.created_at).toLocaleString("tr-TR")
                : ""
            }));

            const history = (historyResult.data || []).map(item => ({
              ...item,
              id: item.id || item.load_id,
              cargoType: item.cargo_type || "",
              details: item.cargo_description || "",
              pickup: item.pickup_address || "",
              destination: item.delivery_address || "",
              customs: item.customs_location || "",
              price: item.agreed_price ?? "",
              carrier_offer_status: "accepted",
              company_name: "Kendi taşıma firmanız",
              createdAt: item.created_at
                ? new Date(item.created_at).toLocaleString("tr-TR")
                : ""
            }));

            setLoads([...offers, ...history]);
            setApprovedCompanies([]);
          }
        } catch (error) {
          if (alive) {
            setLoadsError("Taşıyıcı yükleri yüklenemedi: " + error.message);
            setLoads([]);
          }
        } finally {
          if (alive) setLoadsLoading(false);
        }
        return;
      }

      const [
        loadsResult,
        companiesResult,
        driversResult,
        profilesResult,
        vehiclesResult
      ] = await Promise.all([
        supabase
          .from("loads")
          .select("id, load_number, pickup_address, delivery_address, cargo_type, cargo_description, tonnage, agreed_price, standard_maturity_days, quickpay_enabled, quickpay_price, selected_payment_type, currency, status, carrier_offer_status, carrier_company_id, driver_id, vehicle_id, rejection_reason, customs_location, pickup_at, delivery_at, created_at")
          .order("created_at", { ascending: false }),
        supabase
          .from("carrier_companies")
          .select("id, company_name, approval_status, carrier_level")
          .eq("approval_status", "approved")
          .order("created_at", { ascending: false }),
        supabase
          .from("drivers")
          .select("id, profile_id, company_id, vehicle_id"),
        supabase
          .from("profiles")
          .select("id, full_name"),
        supabase
          .from("vehicles")
          .select("id, plate_number")
      ]);

      if (!alive) return;

      if (loadsResult.error) {
        setLoadsError("Taşımalar yüklenemedi: " + loadsResult.error.message);
      } else {
        const profileNames = new Map(
          (profilesResult.data || []).map(item => [item.id, item.full_name])
        );
        const companyNames = new Map(
          (companiesResult.data || []).map(item => [item.id, item.company_name])
        );
        const driverById = new Map(
          (driversResult.data || []).map(item => [item.id, item])
        );
        const vehiclePlates = new Map(
          (vehiclesResult.data || []).map(item => [item.id, item.plate_number])
        );

        setLoads((loadsResult.data || []).map(load => {
          const driver = driverById.get(load.driver_id);
          return {
            ...load,
            cargoType: load.cargo_type || "",
            details: load.cargo_description || "",
            pickup: load.pickup_address || "",
            destination: load.delivery_address || "",
            customs: load.customs_location || "",
            price: load.agreed_price ?? "",
            company_name: companyNames.get(load.carrier_company_id) || "Firma bulunamadı",
            driver_name: driver
              ? profileNames.get(driver.profile_id) || "İsimsiz sürücü"
              : "Henüz sürücü atanmamış",
            vehicle_plate: vehiclePlates.get(load.vehicle_id) || "Araç atanmamış",
            createdAt: load.created_at
              ? new Date(load.created_at).toLocaleString("tr-TR")
              : ""
          };
        }));
      }

      if (companiesResult.error) {
        setLoadsError(previous =>
          [previous, "Onaylı firmalar yüklenemedi: " + companiesResult.error.message]
            .filter(Boolean).join(" | ")
        );
      } else {
        setApprovedCompanies(companiesResult.data || []);
      }

      setLoadsLoading(false);
    }

    loadTransportData();

    return () => {
      alive = false;
    };
  }, [currentUser, activePage, appRole, carrierContext]);

  useEffect(() => {
    if (!currentUser || appRole !== "factory") return;
    let alive = true;
    async function loadFactoryFreight() {
      const { data, error } = await supabase.rpc("get_my_factory_freight_loads");
      if (!alive) return;
      if (error) setFactoryLoadsError(error.message);
      else {
        setFactoryLoads(Array.isArray(data) ? data : []);
        setFactoryLoadsError("");
      }
      setFactoryLoadsLoading(false);
    }
    setFactoryLoadsLoading(true);
    loadFactoryFreight();
    const timer = window.setInterval(loadFactoryFreight, 20000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [currentUser, appRole]);

  useEffect(() => {
    if (!currentUser || appRole !== "admin" || activePage !== "Lunaris Freight") return;

    let alive = true;

    async function loadFreightData() {
      setFreightLoading(true);
      setFreightError("");

      const { data, error } = await supabase.rpc("admin_get_lunaris_freight_loads");

      if (!alive) return;

      if (error) {
        setFreightError("Lunaris Freight yükleri alınamadı: " + error.message);
      } else {
        setFreightLoads(Array.isArray(data) ? data : []);
      }

      setFreightLoading(false);
    }

    loadFreightData();

    return () => {
      alive = false;
    };
  }, [currentUser, activePage]);

  useEffect(() => {
    if (!currentUser || appRole !== "carrier" || activePage !== "Lunaris Freight") return;

    let alive = true;
    async function loadCarrierFreight() {
      setCarrierFreightLoading(true);
      const { data, error } = await supabase.rpc("get_my_lunaris_freight_loads");
      if (!alive) return;
      if (error) {
        setCarrierFreightError("Freight yükleri alınamadı: " + error.message);
      } else {
        setCarrierFreightLoads(Array.isArray(data) ? data : []);
        setCarrierFreightError("");
      }
      setCarrierFreightLoading(false);
    }

    loadCarrierFreight();
    const timer = window.setInterval(loadCarrierFreight, 20000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [currentUser, appRole, activePage]);

  useEffect(() => {
    if (!currentUser || (activePage !== "Taşıyıcı Başvuruları" && activePage !== "Genel Bakış")) return;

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

  useEffect(() => {
    if (!currentUser) return;

    let alive = true;

    async function loadCompanies() {
      setCompaniesLoading(true);
      setCompaniesError("");

      const [companyResult, profileResult, vehicleResult, driverResult] = await Promise.all([
        supabase.from("carrier_companies").select(
          "id, owner_profile_id, company_name, company_email, company_phone, approval_status, carrier_level, created_at"
        ).order("created_at", { ascending: false }),
        supabase.from("profiles").select("id, full_name"),
        supabase.from("vehicles").select("id, company_id"),
        supabase.from("drivers").select("id, company_id, active")
      ]);

      if (!alive) return;

      const error =
        companyResult.error || profileResult.error ||
        vehicleResult.error || driverResult.error;

      if (error) {
        setCompaniesError("Firmalar yüklenemedi: " + error.message);
        setCompaniesLoading(false);
        return;
      }

      const profiles = new Map(
        (profileResult.data || []).map(item => [item.id, item.full_name])
      );

      const nextCompanies = (companyResult.data || []).map(company => ({
        ...company,
        owner_name: profiles.get(company.owner_profile_id) || "Firma sahibi bulunamadı",
        vehicle_count: (vehicleResult.data || []).filter(
          vehicle => vehicle.company_id === company.id
        ).length,
        driver_count: (driverResult.data || []).filter(
          driver => driver.company_id === company.id && driver.active
        ).length
      }));

      setCompanies(nextCompanies);
      setCompaniesLoading(false);
    }

    loadCompanies();

    return () => {
      alive = false;
    };
  }, [currentUser]);


  useEffect(() => {
    if (!currentUser || activePage !== "Boş Araç Bildirimleri") return;
    if (appRole === "carrier" && !carrierContext?.companyId) return;

    let alive = true;

    async function loadAvailabilityReports() {
      setAvailabilityLoading(true);
      setAvailabilityError("");

      let reportQuery = supabase.from("vehicle_availability_reports").select(
        "id, company_id, vehicle_id, country, city, available_date, created_at"
      ).order("available_date", { ascending: true });

      if (appRole === "carrier") {
        reportQuery = reportQuery.eq("company_id", carrierContext.companyId);
      }

      const [reportResult, vehicleResult, companyResult] = await Promise.all([
        reportQuery,
        appRole === "admin"
          ? supabase.from("vehicles").select("id, plate_number")
          : Promise.resolve({ data: vehicles, error: null }),
        appRole === "admin"
          ? supabase.from("carrier_companies").select("id, company_name")
          : Promise.resolve({ data: [], error: null })
      ]);

      if (!alive) return;

      const failed = [reportResult, vehicleResult, companyResult].find(result => result.error);
      if (failed) {
        setAvailabilityError("Boş araç bildirimleri yüklenemedi: " + failed.error.message);
        setAvailabilityLoading(false);
        return;
      }

      const vehicleMap = new Map((vehicleResult.data || []).map(item => [item.id, item.plate_number]));
      const companyMap = new Map((companyResult.data || []).map(item => [item.id, item.company_name]));

      setAvailabilityReports((reportResult.data || []).map(report => ({
        ...report,
        plate_number: vehicleMap.get(report.vehicle_id) || "-",
        company_name: appRole === "carrier"
          ? carrierContext?.companyName || "Kendi taşıma firmanız"
          : companyMap.get(report.company_id) || "-"
      })));
      setAvailabilityLoading(false);
    }

    loadAvailabilityReports();

    return () => {
      alive = false;
    };
  }, [currentUser, activePage, appRole, carrierContext, vehicles]);

  useEffect(() => {
    const resourcePages = ["Genel Bakış", "Sürücüler", "Araçlar", "Belgeler", "Ödemeler", "Boş Araç Bildirimleri"];
    if (!currentUser || !resourcePages.includes(activePage)) return;

    let alive = true;

    async function loadAdminResources() {
      setResourcesLoading(true);
      setResourcesError("");

      if (appRole === "carrier") {
        try {
          const [
            { data, error },
            { data: companyVehicles, error: vehicleError }
          ] = await Promise.all([
            supabase.rpc("get_my_company_drivers"),
            supabase.from("vehicles")
              .select("id, plate_number, trailer_plate, brand, model, capacity_tons, length_mm, width_mm, height_mm, pallet_capacity, active, assigned_driver_id")
              .eq("company_id", carrierContext.companyId)
              .eq("active", true)
              .order("created_at", { ascending: false })
          ]);
          if (!alive) return;
          if (error) throw error;
          if (vehicleError) throw vehicleError;

          const companyDrivers = (Array.isArray(data) ? data : []).map((driver, index) => ({
            ...driver,
            id: driver.profile_id || `carrier-driver-${index}`,
            company_name: carrierContext?.companyName || "Kendi taşıma firmanız",
            plate_number: driver.plate_number || "Araç atanmamış",
            gps_sharing_enabled: Boolean(driver.gps_sharing_enabled)
          }));

          setDrivers(companyDrivers);
          setVehicles(Array.isArray(companyVehicles) ? companyVehicles : []);
          setDocuments([]);
          setOverviewEvidence([]);
          setOverviewLoads([]);
          setPayments([]);
          setResourcesError("");
        } catch (error) {
          if (alive) {
            setResourcesError("Sürücü verileri yüklenemedi: " + error.message);
            setDrivers([]);
          }
        } finally {
          if (alive) setResourcesLoading(false);
        }
        return;
      }

      const [
        driverResult,
        vehicleResult,
        documentResult,
        paymentResult,
        profileResult,
        companyResult,
        loadResult
      ] = await Promise.all([
        supabase.from("drivers").select(
          "id, profile_id, phone, vehicle_id, company_id, active, is_available, gps_sharing_enabled"
        ).order("created_at", { ascending: false }),
        supabase.from("vehicles").select(
          "id, plate_number, trailer_plate, brand, model, manufacture_year, capacity_tons, length_mm, width_mm, height_mm, pallet_capacity, active, company_id, assigned_driver_id"
        ).order("created_at", { ascending: false }),
        supabase.from("load_stage_evidence").select(
          "id, load_id, driver_id, stage, evidence_type, file_path, uploaded_at, review_status, rejection_reason, invoice_amount, invoice_currency, invoice_matches_agreed"
        ).order("uploaded_at", { ascending: false }),
        supabase.from("payments").select(
          "id, load_id, amount, currency, paid, paid_at, payment_type, due_at"
        ).order("paid", { ascending: true }),
        supabase.from("profiles").select("id, full_name"),
        supabase.from("carrier_companies").select("id, company_name"),
        supabase.from("loads").select("id, load_number, carrier_company_id, vehicle_id, driver_id, status, tonnage, cargo_type, pickup_address, delivery_address, agreed_price, currency, pickup_at, delivery_at, created_at")
      ]);

      if (!alive) return;

      const results = [
        driverResult, vehicleResult, documentResult,
        paymentResult, profileResult, companyResult, loadResult
      ];
      const failed = results.find(result => result.error);

      if (failed) {
        setResourcesError("Yönetim verileri yüklenemedi: " + failed.error.message);
        setResourcesLoading(false);
        return;
      }

      const profileMap = new Map(
        (profileResult.data || []).map(item => [item.id, item.full_name])
      );
      const companyMap = new Map(
        (companyResult.data || []).map(item => [item.id, item.company_name])
      );
      const loadMap = new Map(
        (loadResult.data || []).map(item => [item.id, item])
      );
      const vehicleMap = new Map(
        (vehicleResult.data || []).map(item => [item.id, item])
      );

      setDrivers((driverResult.data || []).map(driver => ({
        ...driver,
        full_name: profileMap.get(driver.profile_id) || "İsimsiz sürücü",
        company_name: companyMap.get(driver.company_id) || "Firma bulunamadı",
        plate_number: vehicleMap.get(driver.vehicle_id)?.plate_number || "Araç atanmamış"
      })));

      const activeStatuses = ["assigned", "accepted", "loading", "in_transit"];
      const completedStatuses = ["delivered", "completed"];

      setVehicles((vehicleResult.data || []).map(vehicle => {
        const relatedLoads = (loadResult.data || []).filter(
          load => load.vehicle_id === vehicle.id
        );
        const activeLoad = relatedLoads
          .filter(load => activeStatuses.includes(load.status))
          .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))[0];

        return {
          ...vehicle,
          active_load_number: activeLoad?.load_number || "",
          company_name: companyMap.get(vehicle.company_id) || "Firma bulunamadı",
          assigned_driver: profileMap.get(vehicle.assigned_driver_id) || "Sürücü atanmamış",
          has_active_load: relatedLoads.some(load => activeStatuses.includes(load.status)),
          completed_load_count: relatedLoads.filter(load => completedStatuses.includes(load.status)).length,
          load_history: [...relatedLoads].sort(
            (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
          ),
          last_load_number: [...relatedLoads].sort(
            (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
          )[0]?.load_number || "Henüz yük yok",
        };
      }));

      const allEvidence = documentResult.data || [];
      setOverviewEvidence(allEvidence);
      setOverviewLoads((loadResult.data || []).map(load => ({
        ...load,
        company_name: companyMap.get(load.carrier_company_id) || "Firma bulunamadı",
        driver_name: profileMap.get(
          (driverResult.data || []).find(driver => driver.id === load.driver_id)?.profile_id
        ) || "Sürücü bulunamadı"
      })));

      const driverMap = new Map(
        (driverResult.data || []).map(item => [item.id, item])
      );

      setDocuments(allEvidence
        .filter(document => document.review_status === "pending")
        .map(document => {
          const load = loadMap.get(document.load_id);
          const driver = driverMap.get(document.driver_id || load?.driver_id);
          const vehicle = vehicleMap.get(load?.vehicle_id);

          return {
            ...document,
            load_number: load?.load_number || "Taşıma bulunamadı",
            company_name: companyMap.get(load?.carrier_company_id) || "Firma bulunamadı",
            driver_name: profileMap.get(driver?.profile_id) || "Sürücü belirtilmemiş",
            vehicle_plate: vehicle?.plate_number || "Araç atanmamış",
            trailer_plate: vehicle?.trailer_plate || "",
            pickup_address: load?.pickup_address || "-",
            delivery_address: load?.delivery_address || "-",
            tonnage: load?.tonnage,
            cargo_type: load?.cargo_type || "-",
            agreed_price: load?.agreed_price,
            currency: load?.currency || "EUR",
            load_status: load?.status || "-"
          };
        }));

      setPayments((paymentResult.data || []).map(payment => ({
        ...payment,
        load_number: loadMap.get(payment.load_id)?.load_number || "Taşıma bulunamadı",
        company_name: companyMap.get(
          loadMap.get(payment.load_id)?.carrier_company_id
        ) || "Firma bulunamadı"
      })));

      setResourcesLoading(false);
    }

    loadAdminResources();

    return () => {
      alive = false;
    };
  }, [currentUser, activePage, appRole, carrierContext]);


  useEffect(() => {
    if (!currentUser || (activePage !== "Araç Takip" && appRole !== "factory")) return;

    let alive = true;
    let refreshing = false;

    async function refreshTracking() {
      if (refreshing) return;
      refreshing = true;
      if (alive) {
        setTrackingLoading(true);
        setTrackingError("");
      }

      try {
        let vehicleQuery = supabase.from("vehicles").select(
          "id, plate_number, trailer_plate, length_mm, width_mm, height_mm, pallet_capacity, active, company_id, assigned_driver_id"
        );
        let driverQuery = supabase.from("drivers").select(
          "id, profile_id, vehicle_id, company_id, active, gps_sharing_enabled"
        );
        let loadQuery = supabase.from("loads").select(
          "id, load_number, pickup_address, delivery_address, pickup_city, delivery_city, driver_id, vehicle_id, cargo_type, tonnage, agreed_price, currency, status, carrier_company_id, created_at, pickup_at, delivery_at"
        );

        if (appRole === "carrier") {
          if (!carrierContext?.companyId) {
            throw new Error("Taşıyıcı şirket bilgisi bulunamadı.");
          }
          vehicleQuery = vehicleQuery.eq("company_id", carrierContext.companyId);
          driverQuery = driverQuery.eq("company_id", carrierContext.companyId);
          loadQuery = loadQuery.eq("carrier_company_id", carrierContext.companyId);
        }

        const [vehicleResult, driverResult, loadResult, gpsResult] =
          await Promise.all([
            vehicleQuery,
            driverQuery,
            loadQuery,
            appRole === "carrier"
              ? supabase.rpc("get_my_company_vehicle_locations")
              : supabase.rpc("get_live_vehicle_locations")
          ]);

        if (!alive) return;

        const firstResults = [vehicleResult, driverResult, loadResult, gpsResult];
        const firstFailed = firstResults.find(result => result.error);
        if (firstFailed) {
          setTrackingError("Araç takip verileri yüklenemedi: " + firstFailed.error.message);
          return;
        }

        const vehicles = vehicleResult.data || [];
        const drivers = driverResult.data || [];
        const loads = loadResult.data || [];
        const loadIds = loads.map(load => load.id);
        const profileIds = [...new Set(drivers.map(driver => driver.profile_id).filter(Boolean))];

        const evidenceQuery = loadIds.length
          ? supabase.from("load_stage_evidence").select(
              "id, load_id, driver_id, stage, evidence_type, file_path, uploaded_at, review_status, rejection_reason"
            ).in("load_id", loadIds).order("uploaded_at", { ascending: false })
          : Promise.resolve({ data: [], error: null });

        const profileQuery = profileIds.length
          ? supabase.from("profiles").select("id, full_name").in("id", profileIds)
          : Promise.resolve({ data: [], error: null });

        let companyQuery = supabase.from("carrier_companies").select("id, company_name");
        if (appRole === "carrier") {
          companyQuery = companyQuery.eq("id", carrierContext.companyId);
        }

        const [evidenceResult, profileResult, companyResult] = await Promise.all([
          evidenceQuery,
          profileQuery,
          companyQuery
        ]);

        if (!alive) return;

        const secondResults = [evidenceResult, profileResult, companyResult];
        const secondFailed = secondResults.find(result => result.error);
        if (secondFailed) {
          setTrackingError("Araç takip detayları yüklenemedi: " + secondFailed.error.message);
          return;
        }

        const evidence = evidenceResult.data || [];
        const profiles = new Map(
          (profileResult.data || []).map(item => [item.id, item.full_name])
        );
        const companies = new Map(
          (companyResult.data || []).map(item => [item.id, item.company_name])
        );
        const driverById = new Map(drivers.map(driver => [driver.id, driver]));
        const driverByVehicle = new Map(
          drivers.filter(driver => driver.vehicle_id)
            .map(driver => [driver.vehicle_id, driver])
        );
        const evidenceByLoad = new Map();

        evidence.forEach(item => {
          if (!evidenceByLoad.has(item.load_id)) {
            evidenceByLoad.set(item.load_id, []);
          }
          evidenceByLoad.get(item.load_id).push(item);
        });

        const enrichedLoads = loads.map(load => {
          const driver = driverById.get(load.driver_id);
          return {
            ...load,
            driver_name: driver
              ? profiles.get(driver.profile_id) || "İsimsiz sürücü"
              : "Sürücü atanmamış",
            company_name: companies.get(load.carrier_company_id) || "Firma bulunamadı",
            evidence: evidenceByLoad.get(load.id) || []
          };
        });

        const activeStatuses = ["assigned", "accepted", "loading", "in_transit"];
        const completedStatuses = ["delivered", "completed"];

        const enrichedVehicles = vehicles.map(vehicle => {
          const driver =
            driverByVehicle.get(vehicle.id) ||
            drivers.find(item => item.profile_id === vehicle.assigned_driver_id);

          const relatedLoads = enrichedLoads.filter(
            load => load.vehicle_id === vehicle.id
          );

          const currentLoad = relatedLoads.find(
            load => activeStatuses.includes(load.status)
          ) || null;

          const completedLoads = relatedLoads
            .filter(load => completedStatuses.includes(load.status))
            .sort((a, b) =>
              new Date(b.delivery_at || b.created_at || 0) -
              new Date(a.delivery_at || a.created_at || 0)
            );

          return {
            ...vehicle,
            driver_id: driver?.id || null,
            driver_name: driver
              ? profiles.get(driver.profile_id) || "İsimsiz sürücü"
              : "Sürücü atanmamış",
            gps_sharing_enabled: Boolean(driver?.active && driver?.gps_sharing_enabled),
            company_name: companies.get(vehicle.company_id) || "Firma bulunamadı",
            current_load: currentLoad,
            last_completed_load: completedLoads[0] || null,
            category: currentLoad?.status === "in_transit"
              ? "transit"
              : currentLoad
                ? "assigned"
                : "available"
          };
        });

        // RPC araç bazında son GPS kaydını döndürür.
        // Sürücü aktif değilse veya GPS izni kapalıysa konum gösterilmez.
        const consentByVehicle = new Map(
          enrichedVehicles.map(vehicle => [
            vehicle.id,
            vehicle.gps_sharing_enabled
          ])
        );

        const allowedLocations = (gpsResult.data || []).filter(location =>
          consentByVehicle.get(location.vehicle_id) === true
        );

        setTrackingData({
          vehicles: enrichedVehicles,
          loads: enrichedLoads,
          locations: allowedLocations,
          evidence,
          updatedAt: new Date().toISOString()
        });
      } catch (error) {
        if (alive) {
          setTrackingError("Araç takip hatası: " + (error?.message || String(error)));
        }
      } finally {
        refreshing = false;
        if (alive) setTrackingLoading(false);
      }
    }

    refreshTracking();
    const timer = window.setInterval(refreshTracking, 20000);

    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [currentUser, activePage, appRole]);

  async function openTrackingEvidence(item) {
    setSelectedEvidence(item);
    setEvidencePreviewUrl("");
    setEvidencePreviewError("");
    setEvidencePreviewLoading(true);

    try {
      const { data, error } = await supabase.storage
        .from("els-load-evidence")
        .createSignedUrl(item.file_path, 300);

      if (error) throw error;
      if (!data?.signedUrl) throw new Error("Evrak bağlantısı oluşturulamadı.");

      setEvidencePreviewUrl(data.signedUrl);
    } catch (error) {
      setEvidencePreviewError(
        "Evrak açılamadı: " + (error?.message || String(error))
      );
    } finally {
      setEvidencePreviewLoading(false);
    }
  }

  async function reviewLoadEvidence(documentId, decision) {
    const reason = documentReviewReason.trim();

    if (decision === "rejected" && reason.length < 3) {
      setDocumentReviewError("Belgeyi reddetmek için en az 3 karakterlik gerekçe yazmalısınız.");
      return;
    }

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      setDocumentReviewError("Yönetici oturumu doğrulanamadı.");
      return;
    }

    setDocumentReviewSaving(true);
    setDocumentReviewError("");

    const { data, error } = await supabase
      .from("load_stage_evidence")
      .update({
        review_status: decision,
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
        rejection_reason: decision === "rejected" ? reason : null
      })
      .eq("id", documentId)
      .eq("review_status", "pending")
      .select("id")
      .maybeSingle();

    setDocumentReviewSaving(false);

    if (error || !data) {
      setDocumentReviewError(
        "İşlem başarısız: " +
        (error?.message || "Belge artık beklemede değil veya işlem yetkiniz bulunmuyor.")
      );
      return;
    }

    setDocuments(previous => previous.filter(item => item.id !== documentId));
    setOverviewEvidence(previous => previous.map(item =>
      item.id === documentId
        ? {
            ...item,
            review_status: decision,
            reviewed_by: user.id,
            reviewed_at: new Date().toISOString(),
            rejection_reason: decision === "rejected" ? reason : null
          }
        : item
    ));

    setSelectedEvidence(null);
    setEvidencePreviewUrl("");
    setDocumentReviewReason("");
    setDocumentReviewError("");
  }

  async function updateCarrierLevel(companyId, level) {
    const { error } = await supabase.rpc("set_carrier_company_level", {
      p_company_id: companyId,
      p_level: Number(level)
    });

    if (error) {
      alert("Firma seviyesi güncellenemedi: " + error.message);
      return;
    }

    setCompanies(previous => previous.map(company =>
      company.id === companyId
        ? { ...company, carrier_level: Number(level) }
        : company
    ));
  }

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
    if (name === "carrierCompanyId") {
      const selectedCompany = approvedCompanies.find(company => company.id === value);
      setSelectedL12CompanyIds([]);
      setForm(previous => ({
        ...previous,
        carrierCompanyId: value,
        standardMaturityDays: Number(selectedCompany?.carrier_level) === 3 ? "30" : ""
      }));
      return;
    }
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

  async function saveLoad(event) {
    event.preventDefault();

    if (editingId !== null && !form.carrierCompanyId) {
      alert("Lütfen onaylı bir taşıyıcı firma seçin.");
      return;
    }

    if (editingId === null && !form.carrierCompanyId && selectedL12CompanyIds.length === 0) {
      alert("Lütfen en az bir L1/L2 veya bir L3 taşıyıcı firma seçin.");
      return;
    }

    const pickupDate = new Date(form.pickupAt);
    const deliveryDate = new Date(form.deliveryAt);

    if (!form.pickupAt || !form.deliveryAt ||
        Number.isNaN(pickupDate.getTime()) ||
        Number.isNaN(deliveryDate.getTime()) ||
        deliveryDate <= pickupDate) {
      alert("Geçerli yükleme ve teslimat tarihleri girin. Teslimat yüklemeden sonra olmalıdır.");
      return;
    }

    if (Number(form.price) <= 0 || Number(form.tonnage) <= 0) {
      alert("Navlun ve tonaj sıfırdan büyük olmalıdır.");
      return;
    }

    try {
      if (editingId !== null) {
        const { error } = await supabase
          .from("loads")
          .update({
            cargo_type: form.cargoType,
            cargo_description: form.details || null,
            tonnage: Number(form.tonnage),
            pickup_address: form.pickup.trim(),
            delivery_address: form.destination.trim(),
            customs_location: form.customs || null,
            agreed_price: Number(form.price),
            carrier_company_id: form.carrierCompanyId,
            pickup_at: pickupDate.toISOString(),
            delivery_at: deliveryDate.toISOString()
          })
          .eq("id", editingId);

        if (error) throw error;

        setEditingId(null);
        alert("Taşıma kaydı Supabase üzerinde güncellendi.");
      } else {
        const commonOfferData = {
          p_load_number: `LUN-${Date.now()}`,
          p_pickup_address: form.pickup.trim(),
          p_delivery_address: form.destination.trim(),
          p_agreed_price: Number(form.price),
          p_cargo_type: form.cargoType,
          p_cargo_description: form.details || null,
          p_tonnage: Number(form.tonnage),
          p_pickup_at: pickupDate.toISOString(),
          p_customs_location: form.customs || null,
          p_currency: "EUR",
          p_delivery_at: deliveryDate.toISOString(),
          p_quickpay_enabled: quickpayEnabled,
          p_standard_maturity_days: form.standardMaturityDays.trim() ? Number(form.standardMaturityDays) : null
        };

        const { error } = form.carrierCompanyId
          ? await supabase.rpc("create_carrier_load_offer", {
              ...commonOfferData,
              p_carrier_company_id: form.carrierCompanyId,
              p_carrier_offer_deadline: new Date(Date.now() + 60 * 60 * 1000).toISOString()
            })
          : await supabase.rpc("create_multi_carrier_load_offer", {
              ...commonOfferData,
              p_carrier_company_ids: selectedL12CompanyIds
            });

        if (error) throw error;

        alert(form.carrierCompanyId
          ? "Taşıma oluşturuldu ve L3 taşıyıcı firmaya gönderildi."
          : `Taşıma oluşturuldu ve ${selectedL12CompanyIds.length} L1/L2 firmasına gönderildi.`);
      }

      const [
        refreshResult,
        refreshCompanies,
        refreshDrivers,
        refreshProfiles,
        refreshVehicles
      ] = await Promise.all([
        supabase.from("loads")
          .select("id, load_number, pickup_address, delivery_address, cargo_type, cargo_description, tonnage, agreed_price, standard_maturity_days, quickpay_enabled, quickpay_price, selected_payment_type, currency, status, carrier_offer_status, carrier_company_id, driver_id, vehicle_id, rejection_reason, customs_location, pickup_at, delivery_at, created_at")
          .order("created_at", { ascending: false }),
        supabase.from("carrier_companies")
          .select("id, company_name"),
        supabase.from("drivers")
          .select("id, profile_id"),
        supabase.from("profiles")
          .select("id, full_name"),
        supabase.from("vehicles")
          .select("id, plate_number")
      ]);

      if (refreshResult.error) throw refreshResult.error;

      const refreshProfileNames = new Map(
        (refreshProfiles.data || []).map(item => [item.id, item.full_name])
      );
      const refreshCompanyNames = new Map(
        (refreshCompanies.data || []).map(item => [item.id, item.company_name])
      );
      const refreshDriverMap = new Map(
        (refreshDrivers.data || []).map(item => [item.id, item])
      );
      const refreshPlateMap = new Map(
        (refreshVehicles.data || []).map(item => [item.id, item.plate_number])
      );

      setLoads((refreshResult.data || []).map(load => {
        const driver = refreshDriverMap.get(load.driver_id);
        return {
          ...load,
          cargoType: load.cargo_type || "",
          details: load.cargo_description || "",
          pickup: load.pickup_address || "",
          destination: load.delivery_address || "",
          customs: load.customs_location || "",
          price: load.agreed_price ?? "",
          company_name: refreshCompanyNames.get(load.carrier_company_id) || "Firma bulunamadı",
          driver_name: driver
            ? refreshProfileNames.get(driver.profile_id) || "İsimsiz sürücü"
            : "Henüz sürücü atanmamış",
          vehicle_plate: refreshPlateMap.get(load.vehicle_id) || "Araç atanmamış",
          createdAt: load.created_at
            ? new Date(load.created_at).toLocaleString("tr-TR")
            : ""
        };
      }));

      setForm({
        cargoType: "",
        tonnage: "",
        details: "",
        pickup: "",
        destination: "",
        customs: "",
        price: "",
        carrierCompanyId: "",
        pickupAt: "",
        deliveryAt: "",
    standardMaturityDays: ""
      });

      setQuickpayEnabled(false);
      setSelectedL12CompanyIds([]);
      setShowForm(false);
      setViewingLoad(null);
    } catch (error) {
      console.error("Taşıma kaydetme hatası:", error);
      alert("Taşıma kaydedilemedi: " + error.message);
    }
  }

  function startEdit(load) {
    const toLocalDateTime = value => {
      if (!value) return "";
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "";
      const pad = number => String(number).padStart(2, "0");
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
    };

    setForm({
      cargoType: load.cargoType || "",
      tonnage: load.tonnage ?? "",
      details: load.details || "",
      pickup: load.pickup || "",
      destination: load.destination || "",
      customs: load.customs || "",
      price: load.price ?? "",
      carrierCompanyId: load.carrier_company_id || "",
      pickupAt: toLocalDateTime(load.pickup_at),
      deliveryAt: toLocalDateTime(load.delivery_at)
    });

    setQuickpayEnabled(false);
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

async function respondCarrierOffer(load, accept) {
  setCarrierOfferError("");
  setCarrierOfferNotice("");

  let paymentOption = null;
  let rejectionReason = null;

  if (accept) {
    if (load.quickpay_enabled) {
      const choice = window.prompt(
        "Ödeme tercihinizi seçin:\n1 = Standart vade\n2 = QuickPay" +
        (load.quickpay_price != null
          ? "\\nQuickPay tutarı: " + load.quickpay_price + " " + (load.currency || "EUR")
          : ""),
        "1"
      );

      if (choice === null) return;
      if (!["1", "2"].includes(choice.trim())) {
        setCarrierOfferError("Geçersiz ödeme tercihi.");
        return;
      }
      paymentOption = choice.trim() === "2" ? "quickpay" : "standard";
    } else {
      paymentOption = "standard";
    }
  } else {
    rejectionReason = window.prompt("Lütfen teklif ret nedenini yazın:");
    if (rejectionReason === null) return;
    if (rejectionReason.trim().length < 3) {
      setCarrierOfferError("Ret nedeni en az 3 karakter olmalıdır.");
      return;
    }
  }

  setCarrierOfferBusyId(load.id);

  try {
    const { error } = await supabase.rpc("respond_to_carrier_offer", {
      p_load_id: load.id,
      p_accept: accept,
      p_rejection_reason: rejectionReason,
      p_payment_option: paymentOption
    });

    if (error) throw error;

    const [offersResult, historyResult] = await Promise.all([
      supabase.rpc("get_carrier_load_offers_v2"),
      supabase.rpc("get_my_carrier_completed_loads_v2")
    ]);

    if (offersResult.error) throw offersResult.error;
    if (historyResult.error) throw historyResult.error;

    const offers = (offersResult.data || []).map(item => ({
      ...item,
      id: item.load_id,
      cargoType: item.cargo_type || "",
      details: item.cargo_description || "",
      pickup: item.pickup_address || "",
      destination: item.delivery_address || "",
      customs: item.customs_location || "",
      price: item.agreed_price ?? "",
      carrier_offer_status: item.offer_status,
      company_name: "Kendi taşıma firmanız",
      driver_name: "Sürücü ataması bekleniyor",
      vehicle_plate: "Araç ataması bekleniyor",
      status: item.offer_status === "accepted" ? "accepted" : "created",
      createdAt: item.created_at ? new Date(item.created_at).toLocaleString("tr-TR") : ""
    }));

    const history = (historyResult.data || []).map(item => ({
      ...item,
      id: item.load_id,
      cargoType: item.cargo_type || "",
      details: item.cargo_description || "",
      pickup: item.pickup_address || "",
      destination: item.delivery_address || "",
      customs: item.customs_location || "",
      price: item.agreed_price ?? "",
      carrier_offer_status: "accepted",
      company_name: "Kendi taşıma firmanız",
      createdAt: item.created_at ? new Date(item.created_at).toLocaleString("tr-TR") : ""
    }));

    setLoads([...offers, ...history]);
    setCarrierOfferNotice(accept
      ? "Teklif kabul edildi. Sürücü ve araç ataması sonraki aşamada yapılacak."
      : "Teklif reddedildi.");
  } catch (error) {
    setCarrierOfferError(error.message || "Teklif yanıtlanamadı.");
  } finally {
    setCarrierOfferBusyId(null);
  }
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
        .select("id, role, active, company_id")
        .eq("id", data.user.id)
        .maybeSingle();

      if (profileError || !profile || profile.active !== true) {
        await supabase.auth.signOut();
        throw new Error("Bu hesap için yönetici erişimi bulunmuyor.");
      }

      let nextCarrierContext = null;

      if (profile.role === "carrier") {
        if (!profile.company_id) {
          throw new Error("Taşıyıcı hesabına bağlı şirket bulunamadı.");
        }

        const { data: carrierCompany, error: carrierCompanyError } = await supabase
          .from("carrier_companies")
          .select("id, carrier_level")
          .eq("id", profile.company_id)
          .maybeSingle();

        if (carrierCompanyError || !carrierCompany) {
          throw new Error("Taşıyıcı şirket bilgileri alınamadı.");
        }

        nextCarrierContext = {
          companyId: carrierCompany.id,
          carrierLevel: Number(carrierCompany.carrier_level)
        };
      }

      if (["admin", "staff", "driver", "carrier"].includes(profile.role)) {
        setAppRole(profile.role);
        setFactoryContext(null);
      } else if (profile.role === "factory") {
        const { data: factoryRows, error: factoryError } = await supabase.rpc("get_my_factory_context");
        const factory = Array.isArray(factoryRows) ? factoryRows[0] : null;
        if (factoryError || !factory) {
          await supabase.auth.signOut();
          throw new Error("Bu hesap için fabrika erişimi bulunmuyor.");
        }
        setAppRole("factory");
        setFactoryContext(factory);
      } else {
        await supabase.auth.signOut();
        throw new Error("Geçersiz hesap rolü.");
      }

      setCarrierContext(nextCarrierContext);
      setCurrentUser(data.user);
      setLoginPassword("");
    } catch (error) {
      setLoginError(error.message || "Giriş başarısız. Bilgilerinizi kontrol edin.");
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleFactoryTrack(event) {
    event.preventDefault();
    setFactoryTrackingError("");
    setFactoryTracking(null);
    setFactoryGpsVisible(false);

    const query = factoryLoadNumber.trim().toLocaleLowerCase("tr-TR");
    if (!query) {
      setFactoryTrackingError("Lütfen bir yük numarası girin.");
      return;
    }

    setFactoryTrackingLoading(true);
    try {
      const { data, error } = await supabase.rpc("secure_lun_tracking_lookup", {
        p_load_number: factoryLoadNumber.trim()
      });

      if (error) throw error;
      if (!data?.load) throw new Error("Bu yük numarasıyla eşleşen kayıt bulunamadı.");

      const load = data.load;
      const vehicle = data.vehicle || null;
      const location = data.location || null;

      setFactoryTracking({
        load,
        vehicle,
        driver: load.driver_name ? { full_name: load.driver_name } : null,
        gps: load.status === "in_transit" && vehicle?.gps_sharing_enabled ? location : null,
        documents: (data.evidence || []).filter(item => item.review_status === "approved")
      });
    } catch (error) {
      setFactoryTrackingError(error?.message || "Yük sorgulanamadı.");
    } finally {
      setFactoryTrackingLoading(false);
    }
  }

  async function handleFactoryCounter(load, value) {
    const price = Number(value);
    if (!Number.isFinite(price) || price <= 200 || price % 50 !== 0) {
      setFactoryLoadsError("Fiyat 200 EUR üzerinde ve 50 EUR katı olmalıdır.");
      return;
    }
    setFactoryLoadsLoading(true);
    setFactoryLoadsError("");
    const { error } = await supabase.rpc("factory_counter_freight_price", { p_freight_load_id: load.id, p_offered_price: price });
    if (error) setFactoryLoadsError(error.message);
    else setFactoryLoadsNotice("Karşı teklifiniz Lunaris yönetimine iletildi.");
    const refreshed = await supabase.rpc("get_my_factory_freight_loads");
    if (!refreshed.error) setFactoryLoads(Array.isArray(refreshed.data) ? refreshed.data : []);
    setFactoryLoadsLoading(false);
  }

  async function handleFactoryAccept(load) {
    if (!window.confirm("Lunaris teklifini kabul ediyor musunuz? Kabul sonrası fabrika fiyatı sabitlenir.")) return;
    setFactoryLoadsLoading(true);
    setFactoryLoadsError("");
    const { error } = await supabase.rpc("factory_accept_freight_price", { p_freight_load_id: load.id });
    if (error) setFactoryLoadsError(error.message);
    else setFactoryLoadsNotice("Fiyat anlaşması tamamlandı. Yük Lunaris onayına gönderildi.");
    const refreshed = await supabase.rpc("get_my_factory_freight_loads");
    if (!refreshed.error) setFactoryLoads(Array.isArray(refreshed.data) ? refreshed.data : []);
    setFactoryLoadsLoading(false);
  }

  async function handleFactoryAddressUpdate(load) {
    const values = factoryAddressEdits[load.id] || {};
    setFactoryLoadsError("");
    setFactoryLoadsNotice("");
    setFactoryLoadsLoading(true);

    const { error } = await supabase.rpc("factory_update_freight_addresses", {
      p_freight_load_id: load.id,
      p_pickup_customs_location: values.pickup_customs_location ?? load.pickup_customs_location ?? null,
      p_delivery_customs_location: values.delivery_customs_location ?? load.delivery_customs_location ?? null,
      p_delivery_address: values.delivery_address ?? load.delivery_address ?? null
    });

    if (error) {
      setFactoryLoadsError(error.message);
    } else {
      setFactoryLoadsNotice("Adresler güncellendi. Sürücü paneline iletildi.");
      setFactoryAddressEdits(prev => {
        const next = { ...prev };
        delete next[load.id];
        return next;
      });
      const refreshed = await supabase.rpc("get_my_factory_freight_loads");
      if (!refreshed.error) setFactoryLoads(Array.isArray(refreshed.data) ? refreshed.data : []);
    }

    setFactoryLoadsLoading(false);
  }

  async function handleFactoryAddressHistory(load) {
    setFactoryAddressHistory(prev => ({
      ...prev,
      [load.id]: { ...(prev[load.id] || {}), loading: true, error: "" }
    }));

    const { data, error } = await supabase.rpc("factory_get_freight_address_history", {
      p_freight_load_id: load.id
    });

    setFactoryAddressHistory(prev => ({
      ...prev,
      [load.id]: {
        loading: false,
        error: error?.message || "",
        items: error ? (prev[load.id]?.items || []) : (Array.isArray(data) ? data : []),
        open: true
      }
    }));
  }

  async function handleFactoryLoadSubmit(event) {
    event.preventDefault();
    setFactoryLoadsError("");
    setFactoryLoadsNotice("");
    const f = factoryForm;
    const price = Number(f.initial_factory_price);
    if (!factoryContext?.factory_company_id) return setFactoryLoadsError("Fabrika hesabı bulunamadı.");
    if (!f.pickup_address || !f.pickup_city || !f.pickup_country || !f.delivery_address || !f.delivery_city || !f.delivery_country) return setFactoryLoadsError("Alış ve teslim adreslerinin tüm alanlarını doldurun.");
    if (!Number.isFinite(price) || price <= 200 || price % 50 !== 0) return setFactoryLoadsError("Fiyat 200 EUR üzerinde ve 50 EUR katı olmalıdır.");
    setFactoryLoadsLoading(true);
    const { data, error } = await supabase.rpc("factory_create_freight_load", {
      p_factory_company_id: factoryContext.factory_company_id,
      p_pickup_address: f.pickup_address,
      p_pickup_city: f.pickup_city,
      p_pickup_country: f.pickup_country,
      p_delivery_address: f.delivery_address,
      p_delivery_city: f.delivery_city,
      p_delivery_country: f.delivery_country,
      p_initial_factory_price: price,
      p_cargo_type: f.cargo_type || null,
      p_cargo_description: f.cargo_description || null,
      p_tonnage: f.tonnage ? Number(f.tonnage) : null,
      p_pickup_at: f.pickup_at ? new Date(f.pickup_at).toISOString() : null,
      p_delivery_at: f.delivery_at ? new Date(f.delivery_at).toISOString() : null,
      p_customs_location: f.customs_location || null,
      p_factory_payment_due_days: f.factory_payment_due_at ? Number(f.factory_payment_due_at) : null,
      p_pickup_customs_location: f.pickup_customs_location || null,
      p_delivery_customs_location: f.delivery_customs_location || null,
      p_vehicle_type: f.vehicle_type || null,
      p_required_capacity_tons: f.required_capacity_tons ? Number(f.required_capacity_tons) : null,
      p_required_length_mm: f.required_length_mm ? Number(f.required_length_mm) : null,
      p_required_width_mm: f.required_width_mm ? Number(f.required_width_mm) : null,
      p_required_height_mm: f.required_height_mm ? Number(f.required_height_mm) : null,
      p_required_pallet_capacity: f.required_pallet_capacity ? Number(f.required_pallet_capacity) : null
    });
    if (error) setFactoryLoadsError(error.message);
    else {
      setFactoryForm({
        pickup_address: "", pickup_city: "", pickup_country: "",
        delivery_address: "", delivery_city: "", delivery_country: "",
        cargo_type: "", cargo_description: "", tonnage: "",
        pickup_at: "", delivery_at: "", customs_location: "",
        factory_payment_due_at: "", pickup_customs_location: "",
        delivery_customs_location: "", vehicle_type: "",
        required_capacity_tons: "", required_length_mm: "",
        required_width_mm: "", required_height_mm: "",
        required_pallet_capacity: "", initial_factory_price: ""
      });
      const refreshed = await supabase.rpc("get_my_factory_freight_loads");
      if (!refreshed.error) setFactoryLoads(Array.isArray(refreshed.data) ? refreshed.data : []);
      setFactoryLoadsNotice("Yük talebiniz oluşturuldu.");
    }
    setFactoryLoadsLoading(false);
  }

  async function handleLogout() {
    const { error } = await supabase.auth.signOut();
    if (error) {
      alert("Çıkış yapılamadı: " + error.message);
      return;
    }
    setCurrentUser(null);
    setAppRole(null);
    setFactoryContext(null);
    setFactoryLoads([]);
    setFactoryTracking(null);
    setFactoryLoadNumber("");
    setFactoryTrackingError("");
    setFactoryTrackingLoading(false);
    setFactoryGpsVisible(false);
    setLoginPassword("");
    setActivePage("Genel Bakış");
  }

  async function searchTrackingLoad(event) {
    event.preventDefault();
    const query = loadSearchQuery.trim().toLocaleLowerCase("tr-TR");

    setTrackingSearchMessage("");
    setFocusedTrackingVehicleId(null);

    if (!query) {
      setSearchedLoadId(null);
      setTrackingSearchMessage("Lütfen bir yük numarası girin.");
      return;
    }

    let found = trackingData.loads.find(load =>
      String(load.load_number || "").trim().toLocaleLowerCase("tr-TR") === query
    );

    if (!found && appRole !== "carrier") {
      try {
        const { data, error } = await supabase.rpc("secure_lun_tracking_lookup", {
          p_load_number: loadSearchQuery.trim()
        });

        if (error) throw error;
        if (data?.load) {
          found = { ...data.load, evidence: data.evidence || [] };
          setTrackingData(previous => ({
            ...previous,
            loads: [...previous.loads.filter(item => item.id !== found.id), found]
          }));
        }
      } catch (error) {
        setTrackingSearchMessage("Yük sorgulanamadı: " + (error?.message || String(error)));
        setSearchedLoadId(null);
        setExpandedEvidenceLoadId(null);
        return;
      }
    }

    if (found) {
      setSearchedLoadId(found.id);
      setExpandedEvidenceLoadId(found.id);
    } else {
      setSearchedLoadId("__not_found__");
      setExpandedEvidenceLoadId(null);
    }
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

const searchedLoad = trackingData.loads.find(load => load.id === searchedLoadId) || null;
  const searchedVehicle = searchedLoad
    ? trackingData.vehicles.find(vehicle => vehicle.id === searchedLoad.vehicle_id) || null
    : null;
  const searchedLocation = searchedVehicle
    ? trackingData.locations.find(location => location.vehicle_id === searchedVehicle.id) || null
    : null;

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

    const factoryStatusLabels = {
      created: "Yeni oluşturuldu",
      assigned: "Taşıyıcıya atandı",
      accepted: "Taşıma kabul edildi",
      rejected: "Taşıma reddedildi",
      loading: "Yükleme aşamasında",
      in_transit: "Yolda",
      delivered: "Teslim edildi",
      completed: "Tamamlandı",
      cancelled: "İptal edildi"
    };

    const evidenceLabels = {
      delivery_note: "Teslim alma belgesi",
      packing_list: "Paketleme listesi",
      customs_document: "Gümrük belgesi",
      unloading_photo: "Boşaltma fotoğrafı",
      signed_cmr: "İmzalı CMR"
    };

  if (authLoading) {
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#f3f5f9", fontFamily: "Arial, sans-serif" }}>
        <p>ELS güvenli oturum kontrolü yapılıyor...</p>
      </div>
    );
  }

  if (!currentUser) {
    const factoryGps = factoryTracking?.gps;
    const factoryMapLocations = factoryGps ? [{
      vehicle_id: "factory-tracking",
      plate_number: factoryTracking?.vehicle?.plate_number || "Araç",
      driver_name: factoryTracking?.driver?.full_name || "Sürücü bilgisi yok",
      company_name: "LUNARIS GROUP",
      latitude: factoryGps.latitude,
      longitude: factoryGps.longitude,
      recorded_at: factoryGps.recorded_at
    }] : [];

    return (
      <div style={{
        minHeight: "100vh",
        width: "100%",
        position: "relative",
        backgroundImage: "linear-gradient(115deg, rgba(3,8,19,0.58), rgba(3,8,19,0.35)), url('/lunaris-truck-banner.png')",
        backgroundSize: "cover",
        backgroundPosition: "center center",
        backgroundRepeat: "no-repeat",
        backgroundAttachment: "fixed",
        padding: "30px clamp(16px, 4vw, 65px)",
        boxSizing: "border-box",
        fontFamily: "Arial, sans-serif"
      }}>
        <div style={{
          maxWidth: "1350px",
          minHeight: "calc(100vh - 60px)",
          margin: "0 auto",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 390px), 1fr))",
          alignContent: "center",
          alignItems: "center",
          gap: "24px",
          position: "relative",
          zIndex: 1
        }}>
          <div style={{
            gridColumn: "1 / -1",
            position: "relative",
            display: "flex",
            alignItems: "center",
            minHeight: "125px",
            padding: "12px 0 20px",
            filter: "drop-shadow(0 3px 8px rgba(0,0,0,0.85))"
          }}>
            <div style={{
              position: "absolute",
              top: "12px",
              right: "0",
              textAlign: "right",
              color: "#e4bd68",
              fontSize: "clamp(30px, 5vw, 60px)",
              fontWeight: 900,
              letterSpacing: "clamp(2px, 0.6vw, 7px)",
              lineHeight: 1.05,
              textShadow: "0 3px 12px rgba(0,0,0,0.9)"
            }}>
              <div style={{ fontSize: "clamp(30px, 5vw, 60px)" }}>LUNARIS GROUP</div>
              <div style={{ fontSize: "clamp(10px, 1.3vw, 15px)", letterSpacing: "4px", marginTop: "9px", color: "#f1dfb5" }}>LOGISTICS</div>
            </div>
          </div>
          <form onSubmit={handleLogin} style={{
            gridColumn: "1",
            width: "100%",
            maxWidth: "none",
            background: "rgba(8, 24, 48, 0.78)",
            backdropFilter: "blur(16px)",
            WebkitBackdropFilter: "blur(16px)",
            color: "#f8fafc",
            border: "1px solid rgba(218,177,91,0.75)",
            padding: "clamp(22px, 3vw, 34px)",
            borderRadius: "18px",
            boxSizing: "border-box",
            boxShadow: "0 18px 55px rgba(0,0,0,0.48)"
          }}>
            <div style={{
              width: "100%",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              marginBottom: "22px"
            }}>
              <img
                src="/lunaris-logo-transparent.png"
                alt="LUNARIS GROUP logosu"
                style={{
                  display: "block",
                  width: "clamp(130px, 16vw, 190px)",
                  maxHeight: "150px",
                  objectFit: "contain",
                  background: "transparent"
                }}
              />
            </div>
            <h2 style={{ marginTop: 0, color: "#f3d58d" }}>Yönetici ve Tedarikçi Girişi</h2>
            <p style={{ color: "#d1d9e6", fontSize: "14px", marginBottom: "25px" }}>
              Yönetim paneline erişmek için giriş yapın.
            </p>
            <label style={{ ...labelStyle, color: "#f1e7d0" }}>
              E-posta
              <input
                type="email"
                required
                autoComplete="username"
                value={loginEmail}
                onChange={event => setLoginEmail(event.target.value)}
                style={inputStyle}
              />
            </label>
            <label style={{ ...labelStyle, color: "#f1e7d0" }}>
              Şifre
              <input
                type="password"
                required
                autoComplete="current-password"
                value={loginPassword}
                onChange={event => setLoginPassword(event.target.value)}
                style={inputStyle}
              />
            </label>
            {loginError && (
              <p style={{ color: "#b42318", fontSize: "13px" }}>{loginError}</p>
            )}
            <button
              type="submit"
              disabled={loginLoading}
              style={{
                ...buttonStyle,
                width: "100%",
                opacity: loginLoading ? 0.6 : 1
              }}
            >
              {loginLoading ? "Giriş yapılıyor..." : "Giriş Yap"}
            </button>
            <button
              type="button"
              onClick={() => {
                setFactoryApplicationOpen(value => !value);
                setFactoryApplicationError("");
                setFactoryApplicationNotice("");
              }}
              style={{
                width: "100%", marginTop: "12px", padding: "11px",
                border: "1px solid #c9a452", borderRadius: "8px",
                background: "rgba(3,12,28,0.72)", color: "#e4bd68",
                fontWeight: 700, cursor: "pointer"
              }}
            >
              {factoryApplicationOpen ? "Başvuru formunu kapat" : "Fabrika Başvurusu"}
            </button>
          </form>

          {factoryApplicationOpen && (
            <form onSubmit={handleFactoryApplicationSubmit} style={{
              gridColumn: "1 / -1",
              width: "100%", maxWidth: "760px", justifySelf: "center",
              background: "rgba(8, 24, 48, 0.88)",
              backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)",
              color: "#f8fafc",
              border: "1px solid rgba(218,177,91,0.75)",
              padding: "25px", borderRadius: "16px", boxSizing: "border-box",
              boxShadow: "0 14px 40px rgba(0,0,0,0.45)"
            }}>
              <h3 style={{ marginTop: 0, color: "#ffffff" }}>Fabrika başvuru formu</h3>
              <p style={{ color: "#ffffff", fontSize: "13px" }}>
                Şirket ve yetkili iletişim bilgilerinizi doldurun.
              </p>
              {[
                ["company_name", "Şirketin tam ticari unvanı", "text", "Örn. ABC Lojistik ve Sanayi Ltd. Şti."],
                ["contact_full_name", "Yetkili kişinin adı ve soyadı", "text", "Örn. Ahmet Yılmaz"],
                ["email", "İş e-posta adresi", "email", "ornek@sirket.com"],
                ["password", "Şifre (en az 8 karakter)", "password", "Giriş şifrenizi belirleyin"],
                ["password_confirm", "Şifre tekrarı", "password", "Şifrenizi tekrar girin"],
                ["phone", "Telefon numarası", "tel", "+90 5XX XXX XX XX"],
                ["country", "Şirketin bulunduğu ülke", "text", "Örn. Türkiye"],
                ["address", "Şirketin açık adresi", "text", "Cadde, sokak, bina no, şehir ve posta kodu"],
                ["tax_number", "Vergi veya şirket kayıt numarası", "text", "Vergi numarası / ticaret sicil numarası"]
              ].map(([key, label, type, placeholder]) => (
                <label key={key} style={{
                  display: "block", marginBottom: "14px",
                  color: "#ffffff", fontSize: "13px", fontWeight: 700
                }}>
                  {label}
                  <input
                    type={type}
                    required
                    maxLength={key === "address" ? 500 : 254}
                    placeholder={placeholder}
                    value={factoryApplicationForm[key]}
                    onChange={event => setFactoryApplicationForm(prev => ({
                      ...prev, [key]: event.target.value
                    }))}
                    style={{
                      ...inputStyle,
                      display: "block",
                      color: "#172033",
                      backgroundColor: "#ffffff",
                      border: "1px solid #94a3b8",
                      fontSize: "14px",
                      outlineColor: "#2456a6"
                    }}
                  />
                </label>
              ))}
              {factoryApplicationError && (
                <p style={{ color: "#b42318", fontSize: "13px" }}>{factoryApplicationError}</p>
              )}
              <button type="submit" disabled={factoryApplicationLoading} style={{
                ...buttonStyle, width: "100%",
                opacity: factoryApplicationLoading ? 0.6 : 1
              }}>
                {factoryApplicationLoading ? "Gönderiliyor..." : "Başvuruyu Gönder"}
              </button>
            </form>
          )}

          <div style={{
            gridColumn: "2",
            width: "100%",
            background: "rgba(8, 24, 48, 0.82)",
            backdropFilter: "blur(16px)",
            WebkitBackdropFilter: "blur(16px)",
            color: "#f8fafc",
            border: "1px solid rgba(218,177,91,0.75)",
            padding: "clamp(22px, 3vw, 34px)",
            borderRadius: "18px",
            boxSizing: "border-box",
            boxShadow: "0 18px 55px rgba(0,0,0,0.48)"
          }}>
            <div style={{
              borderBottom: "1px solid rgba(218,177,91,0.4)",
              paddingBottom: "18px",
              marginBottom: "22px"
            }}>
              <div style={{
                color: "#e4bd68",
                fontSize: "12px",
                fontWeight: "bold",
                letterSpacing: "2px"
              }}>
                LUNARIS GROUP
              </div>
              <h2 style={{ margin: "8px 0", color: "#f3d58d" }}>
                Fabrika Yük Takibi
              </h2>
              <p style={{ color: "#d1d9e6", fontSize: "14px", margin: 0 }}>
                Taşımanızın güncel durumunu ve onaylanmış belgelerini görüntüleyin.
              </p>
            </div>

            <form onSubmit={handleFactoryTrack}>
              <label style={{ ...labelStyle, color: "#f1e7d0" }}>
                LUN Yük Numarası
                <input
                  type="text"
                  required
                  placeholder="Örnek: LUN-1766000000000"
                  value={factoryLoadNumber}
                  onChange={event => setFactoryLoadNumber(event.target.value.toUpperCase())}
                  style={inputStyle}
                />
              </label>
              {factoryTrackingError && (
                <p style={{
                  color: "#b42318",
                  background: "#fef2f2",
                  padding: "11px",
                  borderRadius: "7px",
                  fontSize: "13px"
                }}>
                  {factoryTrackingError}
                </p>
              )}
              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                <button
                  type="submit"
                  disabled={factoryTrackingLoading}
                  style={{
                    ...buttonStyle,
                    flex: "1 1 180px",
                    background: "#a98232",
                    color: "#ffffff",
                    opacity: factoryTrackingLoading ? 0.6 : 1
                  }}
                >
                  {factoryTrackingLoading ? "Yük aranıyor..." : "Yükü Sorgula"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFactoryLoadNumber("");
                    setFactoryTracking(null);
                    setFactoryTrackingError("");
                    setFactoryGpsVisible(false);
                  }}
                  style={{ ...buttonStyle, flex: "1 1 120px", background: "#475569" }}
                >
                  Temizle
                </button>
              </div>
            </form>

            {factoryTracking && (
              <div style={{ marginTop: "25px", color: "#172033" }}>
                <div style={{
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: "9px",
                  padding: "16px",
                  marginBottom: "16px"
                }}>
                  <div style={{
                    display: "flex",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: "10px"
                  }}>
                    <strong>{factoryTracking.load.load_number}</strong>
                    <span style={{
                      color: "#8a6418",
                      fontWeight: "bold",
                      fontSize: "13px"
                    }}>
                      {factoryStatusLabels[factoryTracking.load.status] || factoryTracking.load.status}
                    </span>
                  </div>
                  <div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                    gap: "15px",
                    marginTop: "18px",
                    fontSize: "13px"
                  }}>
                    <div>
                      <div style={{ color: "#64748b" }}>Araç plakası</div>
                      <strong>{factoryTracking.vehicle?.plate_number || "Henüz atanmadı"}</strong>
                    </div>
                    <div>
                      <div style={{ color: "#64748b" }}>Dorse plakası</div>
                      <strong>{factoryTracking.vehicle?.trailer_plate || "Bilgi yok"}</strong>
                    </div>
                    <div>
                      <div style={{ color: "#64748b" }}>Kasa ölçüleri</div>
                      <strong>{factoryTracking.vehicle?.length_mm != null && factoryTracking.vehicle?.width_mm != null && factoryTracking.vehicle?.height_mm != null
                        ? `${(factoryTracking.vehicle.length_mm / 1000).toFixed(2)} × ${(factoryTracking.vehicle.width_mm / 1000).toFixed(2)} × ${(factoryTracking.vehicle.height_mm / 1000).toFixed(2)} m`
                        : "Bilgi yok"}</strong>
                    </div>
                    <div>
                      <div style={{ color: "#64748b" }}>Euro palet</div>
                      <strong>{factoryTracking.vehicle?.pallet_capacity ?? "Bilgi yok"}</strong>
                    </div>
                    <div>
                      <div style={{ color: "#64748b" }}>Sürücü</div>
                      <strong>{factoryTracking.driver?.full_name || "Henüz atanmadı"}</strong>
                    </div>
                    <div>
                      <div style={{ color: "#64748b" }}>Yük türü</div>
                      <strong>{factoryTracking.load.cargo_type || factoryTracking.load.cargo_description || "Bilgi yok"}</strong>
                    </div>
                    <div>
                      <div style={{ color: "#64748b" }}>Tonaj</div>
                      <strong>{factoryTracking.load.tonnage != null ? `${factoryTracking.load.tonnage} ton` : "Bilgi yok"}</strong>
                    </div>
                    <div>
                      <div style={{ color: "#64748b" }}>Yükleme tarihi</div>
                      <strong>{factoryTracking.load.pickup_at ? new Date(factoryTracking.load.pickup_at).toLocaleString("tr-TR") : "Kayıt yok"}</strong>
                    </div>
                    <div>
                      <div style={{ color: "#64748b" }}>Teslim tarihi</div>
                      <strong>{factoryTracking.load.delivery_at ? new Date(factoryTracking.load.delivery_at).toLocaleString("tr-TR") : "Henüz teslim edilmedi / kayıt yok"}</strong>
                    </div>
                    <div>
                      <div style={{ color: "#64748b" }}>Kayıt tarihi</div>
                      <strong>{factoryTracking.load.created_at ? new Date(factoryTracking.load.created_at).toLocaleString("tr-TR") : "Kayıt yok"}</strong>
                    </div>
                  </div>
                </div>

                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
                  gap: "12px",
                  marginBottom: "18px",
                  fontSize: "13px"
                }}>
                  <div style={{ padding: "13px", background: "#f8fafc", borderRadius: "8px" }}>
                    <strong style={{ color: "#64748b" }}>Yükleme adresi</strong>
                    <p style={{ marginBottom: 0 }}>
                      {factoryTracking.load.pickup_address || "Bilgi yok"}
                      {factoryTracking.load.pickup_city ? `, ${factoryTracking.load.pickup_city}` : ""}
                    </p>
                  </div>
                  <div style={{ padding: "13px", background: "#f8fafc", borderRadius: "8px" }}>
                    <strong style={{ color: "#64748b" }}>Teslimat adresi</strong>
                    <p style={{ marginBottom: 0 }}>
                      {factoryTracking.load.delivery_address || "Bilgi yok"}
                      {factoryTracking.load.delivery_city ? `, ${factoryTracking.load.delivery_city}` : ""}
                    </p>
                  </div>
                </div>

                {factoryTracking.load.status === "in_transit" && (
                  <div style={{
                    marginBottom: "18px",
                    padding: "12px",
                    borderRadius: "8px",
                    background: "#102b25",
                    border: "1px solid #166534"
                  }}>
                    {factoryTracking.vehicle?.gps_sharing_enabled ? (
                      <>
                        <p style={{ margin: "0 0 9px", color: "#bbf7d0", fontSize: "13px" }}>
                          {factoryGps
                            ? `Son GPS sinyali: ${factoryGps.recorded_at ? new Date(factoryGps.recorded_at).toLocaleString("tr-TR") : "Zaman bilgisi yok"}`
                            : "GPS paylaşım izni açık ancak henüz konum sinyali alınamadı."}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            if (!factoryGps) {
                              setFactoryTrackingError("Bu araç için henüz görüntülenebilir GPS konumu bulunmuyor.");
                              return;
                            }
                            setFactoryTrackingError("");
                            setFactoryGpsVisible(value => !value);
                          }}
                          style={{ ...buttonStyle, background: "#15803d" }}
                        >
                          {factoryGpsVisible ? "Konumu Gizle" : "Güncel Konumu Göster"}
                        </button>
                        {factoryGpsVisible && factoryGps && (
                          <div style={{ marginTop: "14px" }}>
                            <VehicleTrackingMap locations={factoryMapLocations} />
                          </div>
                        )}
                      </>
                    ) : (
                      <p style={{ margin: 0, color: "#fde68a", fontSize: "13px" }}>
                        Bu sürücü için GPS paylaşım izni kapalı veya sürücü aktif değil. Konum gösterilemiyor.
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <h3 style={{ fontSize: "16px" }}>
                    YÜK EVRAKLARI ({factoryTracking.documents?.length || 0})
                  </h3>
                  {factoryTracking.documents?.length ? (
                    <div style={{ display: "grid", gap: "9px" }}>
                      {factoryTracking.documents.map(document => (
                        <div key={document.id} style={{
                          borderTop: "1px solid #e2e8f0",
                          padding: "10px 0"
                        }}>
                          <div style={{ fontSize: "13px", color: "#334155" }}>
                            {document.stage || "Aşama belirtilmemiş"} ·
                            {document.evidence_type || "Evrak"} ·
                            {document.review_status || "İnceleme durumu yok"}
                          </div>
                          <div style={{ fontSize: "12px", color: "#64748b", overflowWrap: "anywhere" }}>
                            {document.uploaded_at
                              ? new Date(document.uploaded_at).toLocaleString("tr-TR")
                              : "Yükleme tarihi yok"}
                          </div>
                          <button
                          type="button"
                          onClick={() => openTrackingEvidence(document)}
                          style={{
                            display: "block",
                            width: "100%",
                            textAlign: "left",
                            padding: "12px",
                            border: "1px solid #e2e8f0",
                            borderRadius: "8px",
                            color: "#2456a6",
                            background: "#ffffff",
                            cursor: "pointer",
                            fontSize: "13px"
                          }}
                        >
                            {evidenceLabels[document.evidence_type] || "Taşıma belgesi"} – Evrakı Aç
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p style={{ color: "#64748b", fontSize: "13px" }}>
                      Henüz görüntülenebilir, yönetici tarafından onaylanmış belge bulunmuyor.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (appRole === "factory") {
    const fieldStyle = { width: "100%", padding: "11px", border: "1px solid #d7deea", borderRadius: "8px", boxSizing: "border-box", fontSize: "14px" };
    const labelStyle = { display: "block", fontSize: "12px", fontWeight: 700, color: "#e2e8f0", marginBottom: "6px" };
    const fields = [
      ["pickup_address", "Alış açık adresi"], ["pickup_city", "Alış şehri"], ["pickup_country", "Alış ülkesi"],
      ["delivery_address", "Teslim açık adresi"], ["delivery_city", "Teslim şehri"], ["delivery_country", "Teslim ülkesi"],
      ["cargo_type", "Yük türü"], ["cargo_description", "Yük açıklaması"], ["tonnage", "Tonaj"],
      ["pickup_at", "Yükleme tarihi"], ["delivery_at", "Teslim tarihi"],
      ["factory_payment_due_at", "Fabrika ödeme vadesi"],
      ["customs_location", "Genel gümrük konumu"],
      ["pickup_customs_location", "Alış gümrük adresi (opsiyonel)"],
      ["delivery_customs_location", "Varış gümrük adresi (opsiyonel)"],
      ["vehicle_type", "Gerekli araç tipi (opsiyonel)"],
      ["required_capacity_tons", "Minimum taşıma kapasitesi (ton)"],
      ["required_length_mm", "Gerekli uzunluk (mm)"],
      ["required_width_mm", "Gerekli genişlik (mm)"],
      ["required_height_mm", "Gerekli yükseklik (mm)"],
      ["required_pallet_capacity", "Gerekli palet kapasitesi"],
      ["initial_factory_price", "Fabrika anlaşma fiyatı (EUR)"]
    ];
    return (
      <div style={{
        minHeight: "100vh",
        backgroundColor: "#101b30",
        backgroundImage: "linear-gradient(rgba(8, 18, 32, 0.58), rgba(8, 18, 32, 0.58)), url('/lunaris-truck-banner.png')",
        backgroundPosition: "center center",
        backgroundSize: "cover",
        backgroundAttachment: "fixed",
        color: "#172033",
        fontFamily: "Arial, sans-serif"
      }}>
        <header style={{ background: "rgba(8, 24, 48, 0.72)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)", borderBottom: "1px solid rgba(218,177,91,0.35)", color: "white", padding: "22px 5%", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "15px", flexWrap: "wrap" }}>
          <div><img src="/lunaris-logo-transparent.png" alt="Lunaris Group" style={{ display: "block", width: "210px", maxWidth: "48vw", height: "auto", objectFit: "contain" }} /><div style={{ color: "#d8c18a", fontSize: "12px", marginTop: "5px", letterSpacing: "1px" }}>FABRİKA YÖNETİM PANELİ · {factoryContext?.company_name}</div></div>
          <button onClick={handleLogout} style={{ padding: "10px 16px", border: 0, borderRadius: "8px", background: "#b42318", color: "white", cursor: "pointer" }}>Güvenli Çıkış</button>
        </header>
        <main style={{ maxWidth: "1150px", margin: "28px auto", padding: "0 18px" }}>
          <h2 style={{ marginBottom: "6px" }}>Yeni Lunaris Freight yükü</h2>
          <p style={{ color: "#64748b", marginTop: 0 }}>Yük bilgilerini ve üzerinde anlaştığınız fabrika fiyatını girin. Fiyat EUR olmalıdır.</p>
          <form onSubmit={handleFactoryLoadSubmit} style={{ background: "rgba(8, 24, 48, 0.84)", color: "#f8fafc", padding: "22px", borderRadius: "14px", border: "1px solid rgba(255,255,255,0.18)", boxShadow: "0 8px 28px rgba(0,0,0,0.22)" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: "16px" }}>
              {fields.map(([key, label]) => <label key={key} style={labelStyle}>{label}
                {key === "factory_payment_due_at" ? (
                  <select value={factoryForm[key]} onChange={e => setFactoryForm(prev => ({ ...prev, [key]: e.target.value }))} style={{ ...fieldStyle, marginTop: "6px" }}>
                    <option value="">Vade süresi seçin</option>
                    {[1, 7, 10, 15, 30].map(days => <option key={days} value={days}>{days} gün (teslimat/CMR onayından itibaren)</option>)}
                  </select>
                ) : (
                  <input required={["pickup_address","pickup_city","pickup_country","delivery_address","delivery_city","delivery_country","initial_factory_price"].includes(key)} type={["pickup_at","delivery_at"].includes(key) ? "datetime-local" : ["tonnage","initial_factory_price","required_capacity_tons","required_length_mm","required_width_mm","required_height_mm","required_pallet_capacity"].includes(key) ? "number" : "text"} min={["tonnage","required_capacity_tons","required_length_mm","required_width_mm","required_height_mm","required_pallet_capacity"].includes(key) ? "0" : key === "initial_factory_price" ? "250" : undefined} step={key === "initial_factory_price" ? "50" : ["tonnage","required_capacity_tons"].includes(key) ? "0.01" : undefined} value={factoryForm[key]} onChange={e => setFactoryForm(prev => ({ ...prev, [key]: e.target.value }))} style={{ ...fieldStyle, marginTop: "6px" }} />
                )}
              </label>)}
            </div>
            <p style={{ color: "#64748b", fontSize: "12px" }}>Fiyat 50 EUR katı olmalı ve 200 EUR üzerinde olmalıdır. Taşıyıcı fiyatı fabrika ekranında gösterilmez.</p>
            <button disabled={factoryLoadsLoading} type="submit" style={{ padding: "12px 22px", border: 0, borderRadius: "8px", background: "#155eef", color: "white", fontWeight: 700, cursor: "pointer" }}>{factoryLoadsLoading ? "İşleniyor..." : "Yük Talebi Oluştur"}</button>
            {factoryLoadsError && <p style={{ color: "#b42318" }}>{factoryLoadsError}</p>}
            {factoryLoadsNotice && <p style={{ color: "#067647" }}>{factoryLoadsNotice}</p>}
          </form>
          <section style={{ marginTop: "28px", background: "rgba(8, 24, 48, 0.86)", color: "#f8fafc", padding: "20px", borderRadius: "14px", border: "1px solid rgba(218,177,91,0.55)", boxShadow: "0 8px 28px rgba(0,0,0,0.22)" }}>
            <h2 style={{ marginTop: 0, color: "#f3d58d" }}>LUN No ile Yük Takibi</h2>
            <p style={{ color: "#d1d9e6", fontSize: "13px" }}>Yükünüzün durumunu, araç bilgilerini, GPS konumunu ve onaylanmış taşıma evraklarını sorgulayın.</p>
            <form onSubmit={handleFactoryTrack}>
              <label style={{ ...labelStyle, color: "#f1e7d0" }}>
                LUN Yük Numarası
                <input
                  type="text"
                  required
                  placeholder="Örnek: LUN-1766000000000"
                  value={factoryLoadNumber}
                  onChange={event => setFactoryLoadNumber(event.target.value.toUpperCase())}
                  style={{ ...fieldStyle, marginTop: "6px", background: "#ffffff", color: "#172033" }}
                />
              </label>
              {factoryTrackingError && <p style={{ color: "#fecaca", background: "rgba(127,29,29,0.35)", padding: "10px", borderRadius: "7px", fontSize: "13px" }}>{factoryTrackingError}</p>}
              <div style={{ display: "flex", gap: "9px", flexWrap: "wrap" }}>
                <button type="submit" disabled={factoryTrackingLoading} style={{ padding: "11px 18px", border: 0, borderRadius: "8px", background: "#a98232", color: "white", fontWeight: 700, cursor: "pointer", opacity: factoryTrackingLoading ? 0.6 : 1 }}>
                  {factoryTrackingLoading ? "Yük aranıyor..." : "Yükü Sorgula"}
                </button>
                <button type="button" onClick={() => { setFactoryLoadNumber(""); setFactoryTracking(null); setFactoryTrackingError(""); setFactoryGpsVisible(false); }} style={{ padding: "11px 18px", border: 0, borderRadius: "8px", background: "#475569", color: "white", cursor: "pointer" }}>Temizle</button>
              </div>
            </form>
            {factoryTracking && (
              <div style={{ marginTop: "18px", padding: "16px", background: "#f8fafc", color: "#172033", borderRadius: "10px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
                  <strong>{factoryTracking.load.load_number}</strong>
                  <strong style={{ color: "#8a6418" }}>{factoryStatusLabels[factoryTracking.load.status] || factoryTracking.load.status}</strong>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: "12px", marginTop: "14px", fontSize: "13px" }}>
                  <div><span style={{ color: "#64748b" }}>Araç plakası</span><br /><strong>{factoryTracking.vehicle?.plate_number || "Henüz atanmadı"}</strong></div>
                  <div><span style={{ color: "#64748b" }}>Dorse plakası</span><br /><strong>{factoryTracking.vehicle?.trailer_plate || "Bilgi yok"}</strong></div>
                  <div><span style={{ color: "#64748b" }}>Sürücü</span><br /><strong>{factoryTracking.driver?.full_name || "Henüz atanmadı"}</strong></div>
                  <div><span style={{ color: "#64748b" }}>Tonaj</span><br /><strong>{factoryTracking.load.tonnage != null ? `${factoryTracking.load.tonnage} ton` : "Bilgi yok"}</strong></div>
                  <div><span style={{ color: "#64748b" }}>Yükleme adresi</span><br /><strong>{factoryTracking.load.pickup_address || "Bilgi yok"}</strong></div>
                  <div><span style={{ color: "#64748b" }}>Teslimat adresi</span><br /><strong>{factoryTracking.load.delivery_address || "Bilgi yok"}</strong></div>
                </div>
                {factoryTracking.load.status === "in_transit" && (
                  <div style={{ marginTop: "15px", padding: "12px", background: "#ecfdf3", borderRadius: "8px" }}>
                    {factoryTracking.vehicle?.gps_sharing_enabled ? (
                      <>
                        <p style={{ marginTop: 0, fontSize: "13px", color: "#166534" }}>{factoryTracking.gps?.recorded_at ? `Son GPS sinyali: ${new Date(factoryTracking.gps.recorded_at).toLocaleString("tr-TR")}` : "GPS izni açık; henüz konum sinyali alınamadı."}</p>
                        <button type="button" onClick={() => { if (!factoryTracking.gps) { setFactoryTrackingError("Bu araç için henüz görüntülenebilir GPS konumu bulunmuyor."); return; } setFactoryTrackingError(""); setFactoryGpsVisible(value => !value); }} style={{ padding: "9px 13px", border: 0, borderRadius: "7px", background: "#15803d", color: "white", cursor: "pointer" }}>{factoryGpsVisible ? "Konumu Gizle" : "Güncel Konumu Göster"}</button>
                        {factoryGpsVisible && factoryTracking.gps && <div style={{ marginTop: "12px" }}><VehicleTrackingMap locations={factoryMapLocations} /></div>}
                      </>
                    ) : <p style={{ margin: 0, color: "#92400e", fontSize: "13px" }}>GPS paylaşım izni kapalı veya sürücü aktif değil.</p>}
                  </div>
                )}
                <h3 style={{ fontSize: "15px", marginBottom: "8px" }}>Onaylanmış yük evrakları ({factoryTracking.documents?.length || 0})</h3>
                {factoryTracking.documents?.length ? factoryTracking.documents.map(document => (
                  <div key={document.id} style={{ padding: "10px 0", borderTop: "1px solid #e2e8f0" }}>
                    <div style={{ fontSize: "13px", color: "#334155" }}>{document.stage || "Aşama"} · {evidenceLabels[document.evidence_type] || "Taşıma belgesi"}</div>
                    <div style={{ fontSize: "12px", color: "#64748b" }}>{document.uploaded_at ? new Date(document.uploaded_at).toLocaleString("tr-TR") : "Tarih yok"}</div>
                    <button type="button" onClick={() => openTrackingEvidence(document)} style={{ marginTop: "6px", padding: "9px 12px", border: "1px solid #cbd5e1", borderRadius: "7px", background: "white", color: "#2456a6", cursor: "pointer" }}>Evrakı Aç</button>
                  </div>
                )) : <p style={{ fontSize: "13px", color: "#64748b" }}>Henüz görüntülenebilir, onaylanmış evrak bulunmuyor.</p>}
              </div>
            )}
          </section>
          <section style={{ marginTop: "30px" }}>
            <h2>Yüklerim</h2>
            {factoryLoadsLoading && <p>Yükler yükleniyor...</p>}
            {!factoryLoadsLoading && factoryLoads.length === 0 && <p style={{ color: "#64748b" }}>Henüz oluşturulmuş yükünüz bulunmuyor.</p>}
            <div style={{ display: "grid", gap: "12px" }}>
              {factoryLoads.map(load => <article key={load.id} style={{ background: "rgba(8, 24, 48, 0.84)", color: "#f8fafc", padding: 0, borderRadius: "12px", border: "1px solid rgba(255,255,255,0.18)", overflow: "hidden" }}>
                <button
                  type="button"
                  aria-expanded={expandedFactoryLoadId === load.id}
                  onClick={() => setExpandedFactoryLoadId(current => current === load.id ? null : load.id)}
                  style={{ display: "block", width: "100%", padding: "17px 18px", border: 0, background: "transparent", color: "inherit", textAlign: "left", cursor: "pointer" }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                    <strong>{load.load_number || "Lunaris Freight"}</strong>
                    <span style={{ color: "#e4bd68", fontSize: "13px", fontWeight: 700 }}>{({ submitted: "Yeni talep", negotiating: "Fiyat görüşmesi", agreed: "Fiyat onaylandı", published: "Taşıyıcıya yayınlandı", assigned: "Taşıyıcı atandı", completed: "Tamamlandı" })[load.status] || load.status}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", marginTop: "9px" }}>
                    <span style={{ fontSize: "13px", color: "#e2e8f0" }}>{load.pickup_city}, {load.pickup_country} → {load.delivery_city}, {load.delivery_country}</span>
                    <span style={{ color: "#e4bd68", fontSize: "12px", whiteSpace: "nowrap" }}>{expandedFactoryLoadId === load.id ? "Detayları Kapat ▲" : "Detayları Aç ▼"}</span>
                  </div>
                </button>
                {expandedFactoryLoadId === load.id && (
                  <div style={{ padding: "0 18px 18px", borderTop: "1px solid rgba(255,255,255,0.14)" }}>
                  <div style={{ paddingTop: "14px" }}>
                <p style={{ margin: "8px 0" }}>Fabrika fiyatı: <strong>{load.agreed_factory_price ?? load.current_factory_price ?? load.initial_factory_price ?? "—"} EUR</strong></p>
                {load.factory_payment_due_at && <p style={{ margin: "6px 0", color: "#475569" }}>Fabrika ödeme vadesi: <strong>{load.factory_payment_due_at}</strong></p>}
                {(load.pickup_customs_location || load.delivery_customs_location) && (
                  <div style={{ marginTop: "10px", padding: "12px", background: "#f8fafc", borderRadius: "8px" }}>
                    <strong>Gümrük adresleri</strong>
                    {load.pickup_customs_location && <p style={{ margin: "6px 0" }}>Alış gümrüğü: {load.pickup_customs_location}</p>}
                    {load.delivery_customs_location && <p style={{ margin: "6px 0" }}>Varış gümrüğü: {load.delivery_customs_location}</p>}
                  </div>
                )}
                {(load.vehicle_type || load.required_capacity_tons != null || load.required_length_mm != null || load.required_width_mm != null || load.required_height_mm != null || load.required_pallet_capacity != null) && (
                  <div style={{ marginTop: "10px", padding: "12px", background: "#f8fafc", borderRadius: "8px" }}>
                    <strong>Araç gereksinimleri</strong>
                    {load.vehicle_type && <p style={{ margin: "6px 0" }}>Araç tipi: {load.vehicle_type}</p>}
                    {load.required_capacity_tons != null && <p style={{ margin: "6px 0" }}>Kapasite: {load.required_capacity_tons} ton</p>}
                    {(load.required_length_mm != null || load.required_width_mm != null || load.required_height_mm != null) && <p style={{ margin: "6px 0" }}>Ölçüler (U × G × Y): {load.required_length_mm ?? "—"} × {load.required_width_mm ?? "—"} × {load.required_height_mm ?? "—"} mm</p>}
                    {load.required_pallet_capacity != null && <p style={{ margin: "6px 0" }}>Palet kapasitesi: {load.required_pallet_capacity}</p>}
                  </div>
                )}
                {load.linked_load_id && (
                  <div style={{ marginTop: "12px", padding: "14px", background: "#fffaf0", border: "1px solid #ead7ad", borderRadius: "9px" }}>
                    <strong>Taşıma sırasında adres güncelleme</strong>
                    <p style={{ color: "#64748b", fontSize: "12px" }}>Güncellediğiniz adresler atanan sürücü paneline iletilir.</p>
                    {[
                      ["pickup_customs_location", "Alış gümrük adresi"],
                      ["delivery_customs_location", "Varış gümrük adresi"],
                      ["delivery_address", "Son teslimat açık adresi"]
                    ].map(([key, label]) => (
                      <label key={key} style={{ display: "block", marginTop: "9px", fontSize: "12px", fontWeight: 700, color: "#475569" }}>
                        {label}
                        <textarea
                          rows={2}
                          value={factoryAddressEdits[load.id]?.[key] ?? load[key] ?? ""}
                          onChange={e => setFactoryAddressEdits(prev => ({
                            ...prev,
                            [load.id]: { ...(prev[load.id] || {}), [key]: e.target.value }
                          }))}
                          style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: "5px", padding: "9px", border: "1px solid #d7deea", borderRadius: "7px" }}
                        />
                      </label>
                    ))}
                    <button type="button" disabled={factoryLoadsLoading} onClick={() => handleFactoryAddressUpdate(load)} style={{ marginTop: "12px", padding: "10px 16px", border: 0, borderRadius: "7px", background: "#155eef", color: "white", fontWeight: 700, cursor: "pointer" }}>
                      Adresleri Güncelle
                    </button>
                  </div>
                )}
                <div style={{ marginTop: "12px" }}>
                  <button
                    type="button"
                    disabled={factoryAddressHistory[load.id]?.loading}
                    onClick={() => handleFactoryAddressHistory(load)}
                    style={{ padding: "8px 12px", border: "1px solid #cbd5e1", borderRadius: "7px", background: "white", cursor: "pointer" }}
                  >
                    {factoryAddressHistory[load.id]?.loading ? "Geçmiş yükleniyor..." : "Adres değişiklik geçmişi"}
                  </button>
                  {factoryAddressHistory[load.id]?.error && (
                    <p style={{ color: "#b42318" }}>{factoryAddressHistory[load.id].error}</p>
                  )}
                  {factoryAddressHistory[load.id]?.open && (
                    <div style={{ marginTop: "8px", padding: "12px", background: "#f8fafc", borderRadius: "8px" }}>
                      {!factoryAddressHistory[load.id].items?.length && <p>Henüz adres değişikliği kaydı yok.</p>}
                      {(factoryAddressHistory[load.id].items || []).map((item, index) => (
                        <div key={`${item.created_at}-${index}`} style={{ padding: "9px 0", borderBottom: "1px solid #e2e8f0" }}>
                          <strong>{new Date(item.created_at).toLocaleString("tr-TR")}</strong>
                          <p style={{ margin: "6px 0", fontSize: "12px", color: "#64748b" }}>Önceki adresler</p>
                          <pre style={{ whiteSpace: "pre-wrap", fontSize: "12px" }}>{JSON.stringify(item.old_values, null, 2)}</pre>
                          <p style={{ margin: "6px 0", fontSize: "12px", color: "#067647" }}>Yeni adresler</p>
                          <pre style={{ whiteSpace: "pre-wrap", fontSize: "12px" }}>{JSON.stringify(item.new_values, null, 2)}</pre>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {load.status === "published" && <p style={{ color: "#067647" }}>Yük Lunaris onayıyla taşıyıcılara listelenmiştir.</p>}
                {load.status === "agreed" && <p style={{ color: "#067647" }}>Fiyat anlaşması tamamlandı. Lunaris yayın onayı bekleniyor.</p>}
                {["submitted", "negotiating"].includes(load.status) && load.negotiation_turn === "factory" && (
                  <div style={{ marginTop: "14px", padding: "14px", background: "#f8fafc", borderRadius: "9px", border: "1px solid #e2e8f0" }}>
                    <strong style={{ display: "block", marginBottom: "9px" }}>Yeni fabrika karşı teklifiniz</strong>
                    <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                      <button type="button" disabled={factoryLoadsLoading} onClick={() => setFreightOfferPrices(prev => ({ ...prev, [load.id]: String(Number(prev[load.id] ?? load.current_factory_price ?? load.initial_factory_price ?? 0) - 50) }))} style={{ padding: "10px 14px", border: "1px solid #cbd5e1", borderRadius: "7px", background: "white", cursor: "pointer" }}>−50 €</button>
                      <input
                        type="number"
                        min="250"
                        step="50"
                        value={freightOfferPrices[load.id] ?? String(load.current_factory_price ?? load.initial_factory_price ?? "")}
                        onChange={e => setFreightOfferPrices(prev => ({ ...prev, [load.id]: e.target.value }))}
                        style={{ padding: "10px", border: "1px solid #cbd5e1", borderRadius: "7px", width: "150px" }}
                      />
                      <button type="button" disabled={factoryLoadsLoading} onClick={() => setFreightOfferPrices(prev => ({ ...prev, [load.id]: String(Number(prev[load.id] ?? load.current_factory_price ?? load.initial_factory_price ?? 0) + 50) }))} style={{ padding: "10px 14px", border: "1px solid #cbd5e1", borderRadius: "7px", background: "white", cursor: "pointer" }}>+50 €</button>
                      <button type="button" disabled={factoryLoadsLoading || !Number.isFinite(Number(freightOfferPrices[load.id] ?? load.current_factory_price ?? load.initial_factory_price)) || Number(freightOfferPrices[load.id] ?? load.current_factory_price ?? load.initial_factory_price) <= 200 || Number(freightOfferPrices[load.id] ?? load.current_factory_price ?? load.initial_factory_price) % 50 !== 0} onClick={() => handleFactoryCounter(load, freightOfferPrices[load.id] ?? load.current_factory_price ?? load.initial_factory_price)} style={{ padding: "10px 16px", border: 0, borderRadius: "7px", background: "#155eef", color: "white", fontWeight: 700, cursor: "pointer" }}>Teklif Gönder</button>
                    </div>
                    <small style={{ display: "block", color: "#64748b", marginTop: "8px" }}>Fiyat 50 EUR katı ve 200 EUR üzerinde olmalıdır.</small>
                    <button type="button" disabled={factoryLoadsLoading} onClick={() => handleFactoryAccept(load)} style={{ marginTop: "10px", padding: "10px 16px", border: 0, borderRadius: "8px", background: "#067647", color: "white", cursor: "pointer" }}>Lunaris Teklifini Kabul Et</button>
                  </div>
                )}
                {["submitted", "negotiating"].includes(load.status) && load.negotiation_turn === "admin" && <p style={{ color: "#64748b" }}>Karşı teklifiniz Lunaris yönetiminin değerlendirmesinde.</p>}
                  </div>
                  </div>
                )}
              </article>)}
            </div>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div style={{
      display: "flex",
      minHeight: "100vh",
      backgroundColor: "#101b30",
      backgroundImage: appRole === "carrier"
        ? "linear-gradient(rgba(8, 18, 32, 0.58), rgba(8, 18, 32, 0.58)), url('/lunaris-truck-banner.png')"
        : undefined,
      backgroundPosition: appRole === "carrier" ? "center center" : undefined,
      backgroundSize: appRole === "carrier" ? "cover" : undefined,
      backgroundAttachment: appRole === "carrier" ? "fixed" : undefined,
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
        <div style={{
          display: "flex",
          alignItems: "center",
          gap: "12px",
          marginBottom: "8px"
        }}>
          <img
            src={nFirtinaLogo}
            alt="N’Fırtına"
            style={{
              width: "52px",
              height: "52px",
              objectFit: "contain",
              flexShrink: 0
            }}
          />
          <h2 style={{
            margin: 0,
            fontSize: "27px",
            fontWeight: 900,
            letterSpacing: "1px"
          }}>LUNARIS GROUP</h2>
        </div>

        <div style={{
          fontSize: "11px",
          color: "#aab6ca",
          marginBottom: "35px"
        }}>
          EUROPE LOGISTIC SERVICE
        </div>

        {menu.filter(item => appRole === "admin" ? true : appRole === "carrier" ? (["Genel Bakış", "Taşımalar", "Lunaris Freight", "Sürücüler", "Araçlar", "Araç Takip"].includes(item) || (item === "Boş Araç Bildirimleri" && [1, 2].includes(Number(carrierContext?.carrierLevel)))) : item !== "Fabrika Yönetimi").map(item => (
          <button
            key={item}
            onClick={() => {
              setActivePage(item);
              setShowForm(false);
            }}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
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
            <span>{item}</span>
            {item === "Belgeler" && documents.length > 0 && (
              <span style={{
                minWidth: "24px",
                height: "24px",
                padding: "0 6px",
                borderRadius: "50px",
                background: "#dc2626",
                color: "#ffffff",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "12px",
                fontWeight: 800,
                boxSizing: "border-box"
              }}>
                {documents.length}
              </span>
            )}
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

              {appRole !== "carrier" && (
                <button
                  onClick={() => setShowForm(!showForm)}
                  style={buttonStyle}
                >
                  + Yeni Taşıma Oluştur
                </button>
              )}
            </div>

            {appRole !== "carrier" && showForm && (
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
                  {editingId !== null ? (
                    <label style={labelStyle}>
                      Onaylı taşıyıcı firma
                      <select name="carrierCompanyId" value={form.carrierCompanyId} onChange={updateField} required style={inputStyle}>
                        <option value="">Firma seçin</option>
                        {approvedCompanies.map(company => (
                          <option key={company.id} value={company.id}>{company.company_name}</option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <>
                      <div style={{ ...labelStyle, gridColumn: "1 / -1" }}>
                        L1 / L2 taşıyıcı firmalar (birden fazla seçebilirsiniz)
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: "8px", marginTop: "8px" }}>
                          {approvedCompanies.filter(company => [1, 2].includes(Number(company.carrier_level))).map(company => (
                            <label key={company.id} style={{ display: "flex", alignItems: "center", gap: "8px", padding: "10px", border: "1px solid #cbd5e1", borderRadius: "8px", fontWeight: 400 }}>
                              <input
                                type="checkbox"
                                checked={selectedL12CompanyIds.includes(company.id)}
                                onChange={event => {
                                  setForm(previous => ({ ...previous, carrierCompanyId: "", standardMaturityDays: "" }));
                                  setSelectedL12CompanyIds(previous =>
                                    event.target.checked
                                      ? [...previous, company.id]
                                      : previous.filter(id => id !== company.id)
                                  );
                                }}
                              />
                              {company.company_name} (L{Number(company.carrier_level)})
                            </label>
                          ))}
                        </div>
                      </div>

                      <label style={labelStyle}>
                        L3 taşıyıcı firma (tek seçim)
                        <select name="carrierCompanyId" value={form.carrierCompanyId} onChange={updateField} style={inputStyle}>
                          <option value="">L3 firma seçin (isteğe bağlı)</option>
                          {approvedCompanies.filter(company => Number(company.carrier_level) === 3).map(company => (
                            <option key={company.id} value={company.id}>{company.company_name}</option>
                          ))}
                        </select>
                      </label>
                    </>
                  )}

                  <label style={labelStyle}>
                    Yükleme tarihi ve saati
                    <input name="pickupAt" type="datetime-local" value={form.pickupAt} onChange={updateField} required style={inputStyle} />
                  </label>

                  <label style={labelStyle}>
                    Teslimat tarihi ve saati
                    <input name="deliveryAt" type="datetime-local" value={form.deliveryAt} onChange={updateField} required style={inputStyle} />
                  </label>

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

                  <label style={labelStyle}>
                    Standart vade (gün) · Seviye 3: 30 gün
                    <input
                      name="standardMaturityDays"
                      type="number"
                      min="1"
                      step="1"
                      value={form.standardMaturityDays}
                      onChange={updateField}
                      placeholder="Örn. 15"
                      style={inputStyle}
                    />
                  </label>


                </div>

                <label style={{ ...labelStyle, display: "flex", flexDirection: "row", alignItems: "center", gap: "10px", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={quickpayEnabled}
                    onChange={event => setQuickpayEnabled(event.target.checked)}
                    disabled={editingId !== null}
                  />
                  <span>
                    QuickPay (%6,5 indirim) — {quickpayEnabled ? "AÇIK" : "KAPALI"}
                  </span>
                </label>

                {form.price !== "" && Number.isFinite(Number(form.price)) && Number(form.price) > 0 && (
                  <div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: "12px",
                    marginTop: "12px",
                    marginBottom: "16px"
                  }}>
                    <div style={{
                      padding: "16px",
                      borderRadius: "10px",
                      background: "#f1f5f9",
                      border: "1px solid #cbd5e1"
                    }}>
                      <div style={{ fontSize: "13px", color: "#64748b" }}>Standart vade</div>
                      <div style={{ fontSize: "23px", fontWeight: "700", color: "#1e293b" }}>
                        {Number(form.price).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                      </div>
                      <div style={{ fontSize: "12px", color: "#64748b" }}>Standart navlun bedeli</div>
                    </div>

                    {quickpayEnabled && (
                      <div style={{
                        padding: "16px",
                        borderRadius: "10px",
                        background: "#ecfdf5",
                        border: "1px solid #86efac"
                      }}>
                        <div style={{ fontSize: "13px", color: "#15803d" }}>QuickPay (%6,5 indirim)</div>
                        <div style={{ fontSize: "23px", fontWeight: "700", color: "#15803d" }}>
                          {(Math.round(Number(form.price) * 0.935 * 100) / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                        </div>
                        <div style={{ fontSize: "12px", color: "#15803d" }}>Teslimat onayından itibaren 4 gün içinde ödeme</div>
                      </div>
                    )}
                  </div>
                )}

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

            {appRole === "carrier" && carrierOfferError && (
              <p style={{ color: "#b42318", background: "#fee2e2", padding: "12px", borderRadius: "8px" }}>
                {carrierOfferError}
              </p>
            )}
            {appRole === "carrier" && carrierOfferNotice && (
              <p style={{ color: "#166534", background: "#dcfce7", padding: "12px", borderRadius: "8px" }}>
                {carrierOfferNotice}
              </p>
            )}

            <section style={{
              background: "white",
              padding: "20px",
              borderRadius: "12px",
              overflowX: "auto"
            }}>
              <div style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "12px",
                marginBottom: "16px"
              }}>
                <div>
                  <h3 style={{ margin: "0 0 5px", color: "#17243a" }}>
                    Taşıma Yönetimi
                  </h3>
                  <small style={{ color: "#68758a" }}>
                    Toplam {loads.length} taşıma kaydı
                  </small>
                </div>
              </div>

              {loadsLoading ? (
                <p style={{ color: "#68758a" }}>Taşımalar yükleniyor...</p>
              ) : loads.length === 0 ? (
                <p style={{ color: "#68758a" }}>
                  Henüz taşıma kaydı bulunmuyor.
                </p>
              ) : (
                <table style={{
                  width: "100%",
                  minWidth: "1120px",
                  borderCollapse: "separate",
                  borderSpacing: 0,
                  fontSize: "13px",
                  color: "#263449"
                }}>
                  <thead>
                    <tr style={{ background: "#f1f4f9", textAlign: "left" }}>
                      {["Yük numarası", "Yük / Firma", "Sürücü / Araç", "Firma yanıtı", "Taşıma durumu", "Ret nedeni", "İşlemler"].map(title => (
                        <th key={title} style={{
                          padding: "13px 11px",
                          borderBottom: "1px solid #dce3ed",
                          color: "#45546b",
                          whiteSpace: "nowrap",
                          fontWeight: 700
                        }}>
                          {title}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {loads.map(load => {
                      const offerStatus = load.carrier_offer_status;
                      const offerLabel =
                        offerStatus === "accepted" ? "Firma kabul etti" :
                        offerStatus === "pending" ? "Yanıt bekleniyor" :
                        ["rejected", "declined"].includes(offerStatus) ? "Firma reddetti" :
                        offerStatus || "Atama bekliyor";

                      const offerColor =
                        offerStatus === "accepted" ? "#16834b" :
                        offerStatus === "pending" ? "#b7791f" :
                        ["rejected", "declined"].includes(offerStatus) ? "#c0392b" :
                        "#64748b";

                      const statusLabels = {
                        created: "Yeni oluşturuldu",
                        assigned: "Sürücüye atandı",
                        accepted: "Sürücü kabul etti",
                        loading: "Yükleme aşamasında",
                        in_transit: "Yolda",
                        delivered: "Teslim edildi",
                        completed: "Tamamlandı",
                        cancelled: "İptal edildi",
                        rejected: "Reddedildi"
                      };

                      return (
                        <tr key={load.id}>
                          <td colSpan={7} style={{ padding: 0, borderBottom: "1px solid #e5eaf1" }}>
                            <table style={{
                              width: "100%",
                              borderCollapse: "collapse",
                              tableLayout: "fixed"
                            }}>
                              <tbody>
                                <tr>
                                  <td style={{ padding: "13px 11px", width: "13%", verticalAlign: "top" }}>
                                    <strong style={{ color: "#1756a9" }}>
                                      {load.load_number || "Numara yok"}
                                    </strong>
                                    <div style={{ marginTop: "5px", color: "#78869a", fontSize: "11px" }}>
                                      {load.createdAt}
                                    </div>
                                  </td>

                                  <td style={{ padding: "13px 11px", width: "17%", verticalAlign: "top" }}>
                                    <strong>{load.cargoType || "Yük belirtilmemiş"}</strong>
                                    <div style={{ marginTop: "5px", color: "#68758a" }}>
                                      {load.company_name}
                                    </div>
                                  </td>

                                  <td style={{ padding: "13px 11px", width: "16%", verticalAlign: "top" }}>
                                    <div>{load.driver_name}</div>
                                    <div style={{ marginTop: "5px", color: "#68758a" }}>
                                      {load.vehicle_plate}
                                    </div>
                                  </td>

                                  <td style={{ padding: "13px 11px", width: "14%", verticalAlign: "top" }}>
                                    <span style={{
                                      display: "inline-block",
                                      padding: "5px 8px",
                                      borderRadius: "20px",
                                      background: offerColor + "18",
                                      color: offerColor,
                                      fontWeight: 700,
                                      fontSize: "11px"
                                    }}>
                                      {offerLabel}
                                    </span>
                                    {offerStatus === "accepted" && (
                                      <div style={{ marginTop: "7px", fontSize: "11px", fontWeight: 700, color: load.selected_payment_type === "quickpay" ? "#16834b" : "#475569" }}>
                                        {load.selected_payment_type === "quickpay"
                                          ? "QUICKPAY KABUL EDİLDİ"
                                          : load.selected_payment_type === "standard"
                                            ? "STANDART VADE KABUL EDİLDİ"
                                            : "ÖDEME TÜRÜ BİLGİSİ YOK"}
                                      </div>
                                    )}
                                  </td>

                                  <td style={{ padding: "13px 11px", width: "15%", verticalAlign: "top" }}>
                                    <div style={{ fontWeight: 600, marginBottom: "7px" }}>
                                      {statusLabels[load.status] || load.status || "Belirtilmedi"}
                                    </div>
                                    {appRole !== "carrier" && (
                                      <select
                                        value={load.status || "Yeni oluşturuldu"}
                                        onChange={event => updateLoadStatus(load.id, event.target.value)}
                                        style={{
                                          width: "100%",
                                          maxWidth: "150px",
                                          padding: "6px",
                                          border: "1px solid #d8deea",
                                          borderRadius: "6px",
                                          background: "white",
                                          fontSize: "11px"
                                        }}
                                      >
                                        {loadStatuses.map(status => (
                                          <option key={status} value={status}>{status}</option>
                                        ))}
                                      </select>
                                    )}
                                  </td>

                                  <td style={{
                                    padding: "13px 11px",
                                    width: "13%",
                                    verticalAlign: "top",
                                    color: load.rejection_reason ? "#c0392b" : "#94a0b1"
                                  }}>
                                    {load.rejection_reason || "—"}
                                  </td>

                                  <td style={{ padding: "13px 11px", width: "12%", verticalAlign: "top" }}>
                                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                      <button onClick={() => viewLoad(load)} style={{ ...buttonStyle, padding: "7px 9px", fontSize: "11px" }}>
                                        Görüntüle
                                      </button>

                                      {appRole === "carrier" && load.carrier_offer_status === "pending" && (
                                        <>
                                          <button
                                            disabled={carrierOfferBusyId === load.id}
                                            onClick={() => respondCarrierOffer(load, true)}
                                            style={{ ...buttonStyle, background: "#16834b", padding: "7px 9px", fontSize: "11px", opacity: carrierOfferBusyId === load.id ? 0.6 : 1 }}
                                          >
                                            {carrierOfferBusyId === load.id ? "İşleniyor..." : "Teklifi Kabul Et"}
                                          </button>
                                          <button
                                            disabled={carrierOfferBusyId === load.id}
                                            onClick={() => respondCarrierOffer(load, false)}
                                            style={{ ...buttonStyle, background: "#c0392b", padding: "7px 9px", fontSize: "11px" }}
                                          >
                                            Teklifi Reddet
                                          </button>
                                        </>
                                      )}

                                      {appRole !== "carrier" && (
                                        <>
                                          <button onClick={() => startEdit(load)} style={{ ...buttonStyle, background: "#d18a18", padding: "7px 9px", fontSize: "11px" }}>
                                            Düzenle
                                          </button>
                                          <button onClick={() => deleteLoad(load.id)} style={{ ...buttonStyle, background: "#c0392b", padding: "7px 9px", fontSize: "11px" }}>
                                            Sil
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                                <tr>
                                  <td colSpan={7} style={{ padding: "0 11px 12px" }}>
                                    <details>
                                      <summary style={{
                                        cursor: "pointer",
                                        color: "#1756a9",
                                        fontWeight: 600,
                                        padding: "5px 0"
                                      }}>
                                        Yükün tüm detaylarını göster
                                      </summary>
                                      <div style={{
                                        display: "grid",
                                        gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
                                        gap: "10px",
                                        padding: "14px",
                                        marginTop: "8px",
                                        background: "#f7f9fc",
                                        border: "1px solid #e5eaf1",
                                        borderRadius: "8px"
                                      }}>
                                        <div><strong>Yük numarası:</strong><br />{load.load_number || "Numara yok"}</div>
                                        <div><strong>Taşıyıcı firma:</strong><br />{load.company_name}</div>
                                        <div><strong>Sürücü:</strong><br />{load.driver_name}</div>
                                        <div><strong>Araç plakası:</strong><br />{load.vehicle_plate}</div>
                                        <div><strong>Yük türü:</strong><br />{load.cargoType || "Belirtilmedi"}</div>
                                        <div><strong>Tonaj:</strong><br />{load.tonnage ?? "Belirtilmedi"} ton</div>
                                        <div><strong>Navlun:</strong><br />{load.price !== "" ? `${load.price} ${load.currency || "EUR"}` : "Belirtilmedi"}</div>
                                        <div><strong>Ödeme tercihi:</strong><br />{load.carrier_offer_status === "accepted" ? (load.selected_payment_type === "quickpay" ? "QuickPay (%6,5 indirim)" : load.selected_payment_type === "standard" ? "Standart vade" : "Bilgi yok") : "Taşıyıcı yanıtı bekleniyor"}</div>
                                        <div><strong>Yükleme adresi:</strong><br />{load.pickup || "Belirtilmedi"}</div>
                                        <div><strong>Teslimat adresi:</strong><br />{load.destination || "Belirtilmedi"}</div>
                                        <div><strong>Varış gümrüğü:</strong><br />{load.customs || "Belirtilmedi"}</div>
                                        <div><strong>Yükleme tarihi:</strong><br />{load.pickup_at ? new Date(load.pickup_at).toLocaleString("tr-TR") : "Belirtilmedi"}</div>
                                        <div><strong>Teslimat tarihi:</strong><br />{load.delivery_at ? new Date(load.delivery_at).toLocaleString("tr-TR") : "Belirtilmedi"}</div>
                                        <div style={{ gridColumn: "1 / -1" }}>
                                          <strong>Yük açıklaması:</strong><br />
                                          {load.details || "Açıklama bulunmuyor."}
                                        </div>
                                        {load.rejection_reason && (
                                          <div style={{ gridColumn: "1 / -1", color: "#c0392b" }}>
                                            <strong>Ret nedeni:</strong><br />
                                            {load.rejection_reason}
                                          </div>
                                        )}
                                      </div>
                                    </details>
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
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
      <p><strong style={{ color: "#f59e0b" }}>Yük türü:</strong> {viewingLoad.cargoType}</p>
      <p><strong style={{ color: "#f59e0b" }}>Tonaj:</strong> {viewingLoad.tonnage} ton</p>
      <p><strong style={{ color: "#f59e0b" }}>Yükleme:</strong> {viewingLoad.pickup}</p>
      <p><strong style={{ color: "#f59e0b" }}>Teslimat:</strong> {viewingLoad.destination}</p>
      <p><strong style={{ color: "#f59e0b" }}>Varış gümrüğü:</strong> {viewingLoad.customs}</p>
      <p><strong style={{ color: "#f59e0b" }}>Navlun:</strong> {viewingLoad.price} €</p>
      <p><strong style={{ color: "#f59e0b" }}>Yük detayları:</strong> {viewingLoad.details || "Belirtilmedi"}</p>
      <p><strong>Durum:</strong> {viewingLoad.status || "Belirtilmedi"}</p>
      {appRole !== "carrier" && (
        <p>
          <strong>Durumu güncelle:</strong>
          <select
            value={viewingLoad.status || "Yeni kayıt"}
            onChange={(event) => updateLoadStatus(viewingLoad.id, event.target.value)}
            style={{
              marginLeft: "10px",
              padding: "6px",
              border: "1px solid #d8deea",
              borderRadius: "6px"
            }}
          >
            {loadStatuses.map(status => (
              <option key={status} value={status}>{status}</option>
            ))}
          </select>
        </p>
      )}
      <p><strong style={{ color: "#f59e0b" }}>Oluşturulma:</strong> {viewingLoad.createdAt}</p>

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
        ) : activePage === "Lunaris Freight" && appRole === "carrier" ? (
          <div style={{ marginTop: "20px" }}>
            {carrierFreightError && <p style={{ color: "#b42318", background: "#fee2e2", padding: "12px", borderRadius: "8px" }}>{carrierFreightError}</p>}
            {carrierFreightNotice && <p style={{ color: "#166534", background: "#dcfce7", padding: "12px", borderRadius: "8px" }}>{carrierFreightNotice}</p>}
            {carrierFreightLoading && carrierFreightLoads.length === 0 ? (
              <p>Freight yükleri yükleniyor...</p>
            ) : carrierFreightLoads.length === 0 ? (
              <section style={{ background: "rgba(8, 24, 48, 0.84)", color: "#f8fafc", padding: "22px", borderRadius: "12px", border: "1px solid rgba(255,255,255,0.18)" }}>Şu anda uygun Lunaris Freight yükü bulunmuyor.</section>
            ) : (
              <div style={{ display: "grid", gap: "18px" }}>
                {carrierFreightLoads.map(load => (
                  <section key={load.freight_load_id} style={{ background: "rgba(8, 24, 48, 0.84)", color: "#f8fafc", border: "1px solid rgba(255,255,255,0.18)", borderRadius: "12px", padding: "20px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
                      <h2 style={{ margin: 0, color: "#f8fafc" }}>{load.load_number}</h2>
                      <strong>{load.freight_status === "published" ? "Yayında" : load.freight_status === "carrier_accepted" ? "Kabul edildi" : load.freight_status === "assigned" ? "Araç ve sürücü atandı" : "Tamamlandı"}</strong>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: "12px", marginTop: "18px" }}>
                      <div><strong>Alış:</strong><p>{load.pickup_address}, {load.pickup_city}, {load.pickup_country}</p></div>
                      <div><strong>Teslimat:</strong><p>{load.delivery_address}, {load.delivery_city}, {load.delivery_country}</p></div>
                      <div><strong>Yük:</strong><p>{load.cargo_type || "-"} · {load.tonnage ?? "-"} ton</p></div>
                      <div><strong>Açıklama:</strong><p>{load.cargo_description || "-"}</p></div>
                      <div><strong>Alış tarihi:</strong><p>{load.pickup_at ? new Date(load.pickup_at).toLocaleString("tr-TR") : "-"}</p></div>
                      <div><strong>Teslim tarihi:</strong><p>{load.delivery_at ? new Date(load.delivery_at).toLocaleString("tr-TR") : "-"}</p></div>
                    </div>
                    <div style={{ background: "rgba(255,255,255,0.10)", color: "#f8fafc", padding: "14px", borderRadius: "9px", marginTop: "12px" }}>
                      <div><small>Standart taşıyıcı navlunu</small><h2 style={{ margin: "5px 0" }}>{Number(load.carrier_offer_price).toFixed(2)} €</h2></div>
                      {load.quickpay_enabled && <div style={{ marginTop: "10px" }}><small>QuickPay (%6,5 indirimli)</small><h3 style={{ margin: "5px 0", color: "#86efac" }}>{Number(load.quickpay_price).toFixed(2)} €</h3><small>4 gün içinde ödeme</small></div>}
                    </div>
                    {load.freight_status === "published" && (
                      <div style={{ marginTop: "16px" }}>
                        <strong>Ödeme tercihi</strong>
                        <div style={{ display: "flex", gap: "18px", flexWrap: "wrap", margin: "12px 0" }}>
                          <label><input type="radio" name={"freight-payment-" + load.freight_load_id} checked={(carrierFreightPaymentOptions[load.freight_load_id] || "standard") === "standard"} onChange={() => setCarrierFreightPaymentOptions(prev => ({ ...prev, [load.freight_load_id]: "standard" }))} /> Standart ödeme</label>
                          {load.quickpay_enabled && <label><input type="radio" name={"freight-payment-" + load.freight_load_id} checked={carrierFreightPaymentOptions[load.freight_load_id] === "quickpay"} onChange={() => setCarrierFreightPaymentOptions(prev => ({ ...prev, [load.freight_load_id]: "quickpay" }))} /> QuickPay</label>}
                        </div>
                        <button onClick={() => acceptCarrierFreight(load)} disabled={carrierFreightBusyId === load.freight_load_id} style={{ background: "#17365f", color: "#fff", border: 0, borderRadius: "8px", padding: "11px 18px", cursor: "pointer", fontWeight: 700 }}>
                          {carrierFreightBusyId === load.freight_load_id ? "İşleniyor..." : "Yükü Kabul Et"}
                        </button>
                      </div>
                    )}
                    {load.freight_status !== "published" && <p style={{ color: "#166534", fontWeight: 700, marginBottom: 0 }}>Bu yük tarafınızdan kabul edildi. Araç ve sürücü atama sürecini mevcut Taşımalar bölümünden takip edin.</p>}
                  </section>
                ))}
              </div>
            )}
          </div>
        ) : activePage === "Lunaris Freight" && appRole === "admin" ? (
          <div style={{ marginTop: "20px" }}>
            {freightError && (
              <p style={{ color: "#b42318", background: "#fee2e2", padding: "12px", borderRadius: "8px" }}>
                {freightError}
              </p>
            )}
            {freightNotice && (
              <p style={{ color: "#166534", background: "#dcfce7", padding: "12px", borderRadius: "8px" }}>
                {freightNotice}
              </p>
            )}

            {freightLoading ? (
              <p>Freight yükleri yükleniyor...</p>
            ) : freightLoads.length === 0 ? (
              <section style={{ background: "rgba(8, 24, 48, 0.84)", color: "#f8fafc", padding: "22px", borderRadius: "12px", border: "1px solid rgba(255,255,255,0.18)" }}>
                Henüz Lunaris Freight yükü bulunmuyor.
              </section>
            ) : (
              <div style={{ display: "grid", gap: "18px" }}>
                {freightLoads.map(load => (
                  <section key={load.id} style={{
                    background: "#fff",
                    border: "1px solid #dce3ed",
                    borderRadius: "12px",
                    padding: "20px",
                    boxShadow: "0 2px 8px rgba(15,23,42,0.04)"
                  }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
                      <div>
                        <h2 style={{ margin: "0 0 6px", color: "#f8fafc" }}>{load.load_number}</h2>
                        <strong>{load.factory_company_name}</strong>
                      </div>
                      <span style={{
                        padding: "7px 12px",
                        borderRadius: "20px",
                        background: "#eaf1ff",
                        color: "#2456a6",
                        fontWeight: 700,
                        height: "fit-content"
                      }}>{load.status}</span>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: "12px", marginTop: "18px" }}>
                      <div><strong>Alış:</strong><p>{load.pickup_address}, {load.pickup_city}, {load.pickup_country}</p></div>
                      <div><strong>Teslimat:</strong><p>{load.delivery_address}, {load.delivery_city}, {load.delivery_country}</p></div>
                      <div><strong>Yük:</strong><p>{load.cargo_type || "-"} · {load.tonnage ?? "-"} ton</p></div>
                      <div><strong>Açıklama:</strong><p>{load.cargo_description || "-"}</p></div>
                      <div><strong>Alış tarihi:</strong><p>{load.pickup_at ? new Date(load.pickup_at).toLocaleString("tr-TR") : "-"}</p></div>
                      <div><strong>Teslim tarihi:</strong><p>{load.delivery_at ? new Date(load.delivery_at).toLocaleString("tr-TR") : "-"}</p></div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: "12px", background: "rgba(255,255,255,0.10)", color: "#f8fafc", padding: "14px", borderRadius: "9px", marginTop: "12px" }}>
                      <div><small>Fabrikanın ilk fiyatı</small><h3>{load.initial_factory_price} €</h3></div>
                      <div><small>Güncel fabrika fiyatı</small><h3>{load.current_factory_price} €</h3></div>
                      <div><small>Anlaşılan fabrika fiyatı</small><h3>{load.agreed_factory_price ?? "Henüz anlaşılmadı"}{load.agreed_factory_price != null ? " €" : ""}</h3></div>
                      <div><small>Taşıyıcıya sunulacak fiyat</small><h3 style={{ color: "#166534" }}>{load.carrier_offer_price ?? "Anlaşma bekleniyor"}{load.carrier_offer_price != null ? " €" : ""}</h3></div>
                    </div>

                    <div style={{ marginTop: "16px" }}>
                      <strong>Fiyat pazarlığı geçmişi</strong>
                      {(load.price_history || []).length === 0 ? (
                        <p>Henüz teklif geçmişi yok.</p>
                      ) : (
                        <div style={{ overflowX: "auto" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "8px" }}>
                            <thead><tr style={{ background: "#f1f5f9" }}>
                              <th style={{ padding: "9px", textAlign: "left" }}>Teklif sahibi</th>
                              <th style={{ padding: "9px", textAlign: "left" }}>Fiyat</th>
                              <th style={{ padding: "9px", textAlign: "left" }}>Tarih</th>
                            </tr></thead>
                            <tbody>
                              {load.price_history.map(item => (
                                <tr key={item.id}>
                                  <td style={{ padding: "9px", borderBottom: "1px solid #e2e8f0" }}>{item.offered_by === "admin" ? "Lunaris" : "Fabrika"}</td>
                                  <td style={{ padding: "9px", borderBottom: "1px solid #e2e8f0" }}>{item.offered_price} €</td>
                                  <td style={{ padding: "9px", borderBottom: "1px solid #e2e8f0" }}>{new Date(item.created_at).toLocaleString("tr-TR")}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    {["submitted", "negotiating"].includes(load.status) && (
                      <div style={{ marginTop: "18px", paddingTop: "16px", borderTop: "1px solid #e2e8f0" }}>
                        <label style={{ display: "block", fontWeight: 700, marginBottom: "7px" }}>Lunaris karşı teklifi (€50 artışlarla)</label>
                        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                          <button
                            type="button"
                            onClick={() => setFreightOfferPrices(prev => ({ ...prev, [load.id]: String(Number(prev[load.id] || load.agreed_factory_price || 0) - 50) }))}
                            style={{ ...buttonStyle, background: "#64748b" }}
                          >−50 €</button>
                          <input
                            type="number"
                            min="250"
                            step="50"
                            value={freightOfferPrices[load.id] ?? ""}
                            onChange={e => setFreightOfferPrices(prev => ({ ...prev, [load.id]: e.target.value }))}
                            placeholder="Örn. 2500"
                            style={{ padding: "10px", border: "1px solid #cbd5e1", borderRadius: "7px", maxWidth: "180px" }}
                          />
                          <button
                            type="button"
                            onClick={() => setFreightOfferPrices(prev => ({ ...prev, [load.id]: String(Number(prev[load.id] || load.agreed_factory_price || 0) + 50) }))}
                            style={{ ...buttonStyle, background: "#64748b" }}
                          >+50 €</button>
                          {load.negotiation_turn === "admin" && (
                            <>
                              <button
                                onClick={() => runFreightAdminAction("admin_offer_freight_price", load.id, freightOfferPrices[load.id])}
                                disabled={!freightOfferPrices[load.id] || Number(freightOfferPrices[load.id]) <= 200 || Number(freightOfferPrices[load.id]) % 50 !== 0}
                                style={buttonStyle}
                              >Karşı Teklif Gönder</button>
                              <button
                                onClick={() => runFreightAdminAction("admin_accept_freight_price", load.id)}
                                style={{ ...buttonStyle, background: "#15803d" }}
                              >Fiyatı Kabul Et</button>
                            </>
                          )}
                        </div>
                        <small style={{ display: "block", color: "#64748b", marginTop: "7px" }}>
                          Fabrika sırası bekleniyorsa yeni teklif gönderilemez. Anlaşma sağlandığında yayınlama butonu açılır.
                        </small>
                      </div>
                    )}

                    {load.status === "agreed" && (
                      <div style={{ marginTop: "18px" }}>
                        <p style={{ color: "#166534", fontWeight: 700 }}>Fiyat üzerinde anlaşma sağlandı. Taşıyıcı fiyatı fabrika fiyatından 200 € düşülerek hesaplandı.</p>
                        {isEuropeToTurkeyFreight(load) && (
                          <label style={{ display: "flex", alignItems: "center", gap: "9px", marginBottom: "12px", fontWeight: 700 }}>
                            <input
                              type="checkbox"
                              checked={Boolean(freightQuickPay[load.id])}
                              onChange={e => setFreightQuickPay(prev => ({ ...prev, [load.id]: e.target.checked }))}
                            />
                            QuickPay (%6,5 indirim) – 4 gün içinde ödeme
                          </label>
                        )}
                        <button
                          onClick={() => runFreightAdminAction("admin_publish_freight_load", load.id, undefined, Boolean(freightQuickPay[load.id]))}
                          style={{ ...buttonStyle, background: "#166534" }}
                        >Yayınla</button>
                      </div>
                    )}

                    {load.status === "published" && (
                      <p style={{ color: "#166534", fontWeight: 700 }}>Yük taşıyıcı listesinde yayınlandı.</p>
                    )}
                    {load.status === "carrier_accepted" && (
                      <p style={{ color: "#166534", fontWeight: 700 }}>Taşıyıcı kabul etti: {load.accepted_carrier_company_name || "-"}</p>
                    )}
                    {load.status === "assigned" && (
                      <p style={{ color: "#166534", fontWeight: 700 }}>Taşıyıcı sürücü ve araç atamasını tamamladı.</p>
                    )}
                  </section>
                ))}
              </div>
            )}
          </div>
        ) : activePage === "Araç Takip" ? (
          <div style={{ marginTop: "20px" }}>
            {trackingError && (
              <p style={{ color: "#ffffff" }}>{trackingError}</p>
            )}

            <section style={{
              background: "#111c2e",
              border: "1px solid #354b68",
              borderLeft: "5px solid #f59e0b",
              borderRadius: "12px",
              padding: "18px",
              marginBottom: "20px"
            }}>
              <h3 style={{ color: "#f59e0b", margin: "0 0 8px" }}>
                YÜK NUMARASI İLE SORGULAMA
              </h3>
              <p style={{ color: "#cbd5e1", fontSize: "13px", marginTop: 0 }}>
                Yük numarasını girerek taşıma durumunu, fiyatını, güzergâhını,
                aracını, GPS konumunu ve yük evraklarını görüntüleyin.
              </p>

              <form onSubmit={searchTrackingLoad} style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "10px",
                alignItems: "center"
              }}>
                <input
                  type="text"
                  value={loadSearchQuery}
                  onChange={event => setLoadSearchQuery(event.target.value)}
                  placeholder="Yük numarasını girin"
                  aria-label="Sorgulanacak yük numarası"
                  style={{
                    flex: "1 1 240px",
                    minWidth: 0,
                    padding: "12px",
                    border: "1px solid #64748b",
                    borderRadius: "7px",
                    background: "#ffffff",
                    color: "#172033",
                    fontSize: "14px",
                    boxSizing: "border-box"
                  }}
                />
                <button type="submit" style={{ ...buttonStyle, background: "#d97706" }}>
                  Yükü Sorgula
                </button>
                <button type="button" onClick={() => {
                  setLoadSearchQuery("");
                  setSearchedLoadId(null);
                  setFocusedTrackingVehicleId(null);
                  setTrackingSearchMessage("");
                }} style={{ ...buttonStyle, background: "#475569" }}>
                  Temizle
                </button>
              </form>

              {trackingSearchMessage && (
                <p style={{ color: "#fbbf24" }}>{trackingSearchMessage}</p>
              )}

              {searchedLoadId === "__not_found__" && (
                <p style={{ color: "#fca5a5" }}>
                  Bu yük numarasıyla eşleşen kayıt bulunamadı. Numarayı kontrol edin.
                </p>
              )}

              {searchedLoad && (
                <div style={{
                  marginTop: "18px",
                  padding: "16px",
                  border: "1px solid #475569",
                  borderRadius: "9px",
                  background: "#17263b",
                  color: "#ffffff"
                }}>
                  <div style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "10px"
                  }}>
                    <h3 style={{ margin: 0, color: "#f59e0b" }}>
                      YÜK: {searchedLoad.load_number || "Numara yok"}
                    </h3>
                    <strong style={{
                      padding: "7px 11px",
                      borderRadius: "20px",
                      background: searchedLoad.status === "in_transit" ? "#166534" :
                        ["delivered", "completed"].includes(searchedLoad.status) ? "#1d4ed8" : "#92400e"
                    }}>
                      {{
                        created: "Yeni oluşturuldu",
                        assigned: "Sürücüye atandı",
                        accepted: "Sürücü kabul etti",
                        loading: "Yükleniyor",
                        in_transit: "Yolda",
                        delivered: "Teslim edildi",
                        completed: "Tamamlandı",
                        rejected: "Reddedildi",
                        cancelled: "İptal edildi"
                      }[searchedLoad.status] || searchedLoad.status || "Durum bilinmiyor"}
                    </strong>
                  </div>

                  <div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: "8px 18px",
                    marginTop: "14px"
                  }}>
                    <p><strong style={{ color: "#f59e0b" }}>Taşıma ücreti:</strong> {searchedLoad.agreed_price != null ? `${Number(searchedLoad.agreed_price).toLocaleString("tr-TR")} ${searchedLoad.currency || ""}` : "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Yük türü:</strong> {searchedLoad.cargo_type || "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Tonaj:</strong> {searchedLoad.tonnage != null ? `${searchedLoad.tonnage} ton` : "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Alım adresi:</strong> {searchedLoad.pickup_address || searchedLoad.pickup_city || "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Teslimat adresi:</strong> {searchedLoad.delivery_address || searchedLoad.delivery_city || "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Yükleme tarihi:</strong> {searchedLoad.pickup_at ? new Date(searchedLoad.pickup_at).toLocaleString("tr-TR") : "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Teslim tarihi:</strong> {searchedLoad.delivery_at ? new Date(searchedLoad.delivery_at).toLocaleString("tr-TR") : "Henüz teslim edilmedi / kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Kayıt tarihi:</strong> {searchedLoad.created_at ? new Date(searchedLoad.created_at).toLocaleString("tr-TR") : "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Taşıyıcı firma:</strong> {searchedLoad.company_name || searchedVehicle?.company_name || "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Sürücü:</strong> {searchedLoad.driver_name || searchedVehicle?.driver_name || "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Araç plakası:</strong> {searchedVehicle?.plate_number || "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Kasa ölçüleri:</strong> {searchedVehicle?.length_mm != null && searchedVehicle?.width_mm != null && searchedVehicle?.height_mm != null
                      ? `${(searchedVehicle.length_mm / 1000).toFixed(2)} × ${(searchedVehicle.width_mm / 1000).toFixed(2)} × ${(searchedVehicle.height_mm / 1000).toFixed(2)} m`
                      : "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Euro palet kapasitesi:</strong> {searchedVehicle?.pallet_capacity ?? "Kayıt yok"}</p>
                  </div>

                  {searchedLoad.status === "in_transit" && (
                    <div style={{
                      marginTop: "12px",
                      padding: "12px",
                      borderRadius: "8px",
                      background: "#102b25",
                      border: "1px solid #166534"
                    }}>
                      {searchedVehicle?.gps_sharing_enabled ? (
                        <>
                          <p style={{ margin: "0 0 9px", color: "#bbf7d0" }}>
                            {searchedLocation
                              ? `Son GPS sinyali: ${searchedLocation.recorded_at ? new Date(searchedLocation.recorded_at).toLocaleString("tr-TR") : "Zaman bilgisi yok"}`
                              : "GPS paylaşım izni açık ancak henüz konum sinyali alınamadı."}
                          </p>
                          <button type="button" onClick={() => {
                            if (!searchedLocation) {
                              setTrackingSearchMessage("Bu araç için henüz görüntülenebilir GPS konumu bulunmuyor.");
                              return;
                            }
                            setFocusedTrackingVehicleId(searchedVehicle.id);
                            setTrackingSearchMessage("");
                            document.getElementById("live-vehicle-map")?.scrollIntoView({
                              behavior: "smooth",
                              block: "center"
                            });
                          }} style={{ ...buttonStyle, background: "#15803d" }}>
                            Güncel Konumu Göster
                          </button>
                        </>
                      ) : (
                        <p style={{ margin: 0, color: "#fde68a" }}>
                          Bu sürücü için GPS paylaşım izni kapalı veya sürücü aktif değil.
                          Konum gösterilemiyor.
                        </p>
                      )}
                    </div>
                  )}

                  <div style={{ marginTop: "18px" }}>
                    <h4 style={{ color: "#f59e0b", marginBottom: "8px" }}>
                      YÜK EVRAKLARI ({searchedLoad.evidence?.length || 0})
                    </h4>
                    {(searchedLoad.evidence || []).length === 0 ? (
                      <p>Bu yük için yüklenmiş evrak bulunmuyor.</p>
                    ) : searchedLoad.evidence.map(item => (
                      <div key={item.id} style={{
                        borderTop: "1px solid #475569",
                        padding: "10px 0"
                      }}>
                        <div>
                          {item.stage || "Aşama belirtilmemiş"} ·
                          {item.evidence_type || "Evrak"} ·
                          {item.review_status || "İnceleme durumu yok"}
                        </div>
                        <div style={{
                          fontSize: "12px",
                          overflowWrap: "anywhere",
                          color: "#cbd5e1"
                        }}>
                          {item.file_path}
                        </div>
                        <div style={{ fontSize: "12px", color: "#cbd5e1" }}>
                          {item.uploaded_at
                            ? new Date(item.uploaded_at).toLocaleString("tr-TR")
                            : "Yükleme tarihi yok"}
                        </div>
                        <button type="button" onClick={() => openTrackingEvidence(item)} style={{
                          marginTop: "8px",
                          padding: "8px 13px",
                          background: "#2456a6",
                          color: "#ffffff",
                          border: 0,
                          borderRadius: "6px",
                          cursor: "pointer"
                        }}>
                          Evrakı Aç
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))",
              gap: "12px",
              marginBottom: "20px"
            }}>
              {[
                ["Toplam araç", trackingData.vehicles.length],
                ["Müsait", trackingData.vehicles.filter(v => v.active && v.category === "available").length],
                ["Atanmış", trackingData.vehicles.filter(v => v.active && v.category === "assigned").length],
                ["Taşımada", trackingData.vehicles.filter(v => v.active && v.category === "transit").length],
                ["GPS sinyali", trackingData.locations.length]
              ].map(([label, value]) => (
                <div key={label} style={{
                  background: "#111c2e",
                  border: "1px solid #26364c",
                  borderRadius: "10px",
                  padding: "16px"
                }}>
                  <div style={{ color: "#ffffff", fontSize: "13px" }}>{label}</div>
                  <strong style={{ display: "block", fontSize: "25px", marginTop: "8px", color: "#ffffff" }}>{value}</strong>
                </div>
              ))}
            </div>

            <div style={{
              background: "#111c2e",
              border: "1px solid #26364c",
              borderRadius: "12px",
              padding: "16px",
              marginBottom: "22px"
            }}>
              <h3 style={{ marginTop: 0 }}>Canlı araç konumları</h3>
              <p style={{ fontSize: "13px" }}>
                Yalnızca GPS paylaşım izni açık aktif sürücülerin gerçek konumları gösterilir.
                Harita 20 saniyede bir yenilenir.
              </p>
              <VehicleTrackingMap
                locations={trackingData.locations}
                focusVehicleId={focusedTrackingVehicleId}
              />
              <p style={{ fontSize: "12px", color: "#ffffff", marginBottom: 0 }}>
                {trackingLoading ? "Veriler yenileniyor..." : "Son veri yenileme: "}
                {trackingData.updatedAt
                  ? new Date(trackingData.updatedAt).toLocaleTimeString("tr-TR")
                  : "Henüz alınmadı"}
                {" · "}Turuncu işaret eski GPS sinyalini belirtir.
              </p>
            </div>

            {trackingLoading && trackingData.vehicles.length === 0 && (
              <p style={{ color: "#ffffff" }}>Araç ve konum verileri yükleniyor...</p>
            )}

            <div style={{ background: "#D9A441", borderLeft: "5px solid #f59e0b", borderRadius: "8px", padding: "12px 16px", margin: "22px 0 14px" }}>
              <h3 style={{ color: "#172033", margin: 0 }}>MÜSAİT ARAÇLAR ({trackingData.vehicles.filter(v => v.active && v.category === "available").length})</h3>
              <p style={{ color: "#263449", margin: "5px 0 0", fontSize: "13px" }}>Şu anda aktif taşıması bulunmayan araçlar.</p>
            </div>
            {trackingData.vehicles.filter(v => v.active && v.category === "available").length === 0
              ? <p>Şu anda müsait araç bulunmuyor.</p>
              : trackingData.vehicles.filter(v => v.active && v.category === "available").map(vehicle => (
                <div key={vehicle.id} style={{
                  background: "#111c2e", color: "#ffffff", border: "1px solid #26364c",
                  borderRadius: "10px", padding: "15px", marginBottom: "10px"
                }}>
                  <h4 style={{ margin: "0 0 14px", color: "#f59e0b" }}>Araç Plakası: {vehicle.plate_number}</h4>
                  <p><strong style={{ color: "#f59e0b" }}>Firma:</strong> {vehicle.company_name}</p>
                  <p><strong style={{ color: "#f59e0b" }}>Sürücü:</strong> {vehicle.driver_name}</p>
                  <p><strong style={{ color: "#f59e0b" }}>Son Teslim Edilen Yük:</strong> {vehicle.last_completed_load?.load_number || "Kayıt yok"}</p>
                  <p><strong style={{ color: "#f59e0b" }}>Son Teslimat Adresi:</strong> {vehicle.last_completed_load?.delivery_address || "Kayıt yok"}</p>
                  <p><strong style={{ color: "#f59e0b" }}>GPS Paylaşımı:</strong> {vehicle.gps_sharing_enabled ? "Açık" : "Kapalı"}</p>
                </div>
              ))}

            <div style={{ background: "#D9A441", borderLeft: "5px solid #f59e0b", borderRadius: "8px", padding: "12px 16px", margin: "22px 0 14px" }}>
              <h3 style={{ color: "#172033", margin: 0 }}>ATANMIŞ ARAÇLAR ({trackingData.vehicles.filter(v => v.active && v.category === "assigned").length})</h3>
              <p style={{ color: "#263449", margin: "5px 0 0", fontSize: "13px" }}>Sürücüye atanmış, kabul edilmiş veya yükleme aşamasındaki araçlar. Henüz yola çıkmamışlardır.</p>
            </div>
            {trackingData.vehicles.filter(v => v.active && v.category === "assigned").length === 0
              ? <p>Atanmış ve yükleme aşamasında araç bulunmuyor.</p>
              : trackingData.vehicles.filter(v => v.active && v.category === "assigned").map(vehicle => (
                <div key={vehicle.id} style={{
                  background: "#111c2e", color: "#ffffff", border: "1px solid #26364c",
                  borderRadius: "10px", padding: "15px", marginBottom: "10px"
                }}>
                  <h4 style={{ margin: "0 0 14px", color: "#f59e0b" }}>Araç Plakası: {vehicle.plate_number}</h4>
                  <p><strong style={{ color: "#f59e0b" }}>Yük Numarası:</strong> {vehicle.current_load?.load_number || "Yok"}</p>
                  <p><strong style={{ color: "#f59e0b" }}>Firma:</strong> {vehicle.company_name}</p>
                  <p><strong style={{ color: "#f59e0b" }}>Sürücü:</strong> {vehicle.driver_name}</p>
                  <p><strong style={{ color: "#f59e0b" }}>Taşıma Durumu:</strong> {vehicle.current_load?.status || "Bilinmiyor"}</p>
                  <p><strong style={{ color: "#f59e0b" }}>Yükleme Adresi:</strong> {vehicle.current_load?.pickup_address || vehicle.current_load?.pickup_city || "Adres yok"}</p>
                  <p><strong style={{ color: "#f59e0b" }}>Teslimat Adresi:</strong> {vehicle.current_load?.delivery_address || vehicle.current_load?.delivery_city || "Adres yok"}</p>
                  <p><strong style={{ color: "#f59e0b" }}>GPS Paylaşımı:</strong> {vehicle.gps_sharing_enabled ? "Açık" : "Kapalı"}</p>
                </div>
              ))}

            <div style={{ background: "#D9A441", borderLeft: "5px solid #f59e0b", borderRadius: "8px", padding: "12px 16px", margin: "22px 0 14px" }}>
              <h3 style={{ color: "#172033", margin: 0 }}>YOLDA OLAN ARAÇLAR ({trackingData.vehicles.filter(v => v.active && v.category === "transit").length})</h3>
              <p style={{ color: "#263449", margin: "5px 0 0", fontSize: "13px" }}>Yükü teslimat adresine doğru taşınmakta olan araçlar.</p>
            </div>
            {trackingData.vehicles.filter(v => v.active && v.category === "transit").length === 0
              ? <p>Şu anda yolda olan araç bulunmuyor.</p>
              : trackingData.vehicles.filter(v => v.active && v.category === "transit").map(vehicle => (
                <div key={vehicle.id} style={{
                  background: "#111c2e", color: "#ffffff", border: "1px solid #26364c",
                  borderRadius: "10px", padding: "15px", marginBottom: "12px"
                }}>
                  <h4 style={{ margin: "0 0 14px", color: "#f59e0b" }}>Araç Plakası: {vehicle.plate_number}</h4>
                  <p><strong style={{ color: "#f59e0b" }}>Yük Numarası:</strong> {vehicle.current_load?.load_number || "Yok"}</p>
                  <p><strong style={{ color: "#f59e0b" }}>Firma:</strong> {vehicle.company_name}</p>
                  <p><strong style={{ color: "#f59e0b" }}>Sürücü:</strong> {vehicle.driver_name}</p>
                  <p><strong style={{ color: "#f59e0b" }}>Yükleme Adresi:</strong> {vehicle.current_load?.pickup_address || vehicle.current_load?.pickup_city || "Adres yok"}</p>
                  <p><strong style={{ color: "#f59e0b" }}>Teslimat Adresi:</strong> {vehicle.current_load?.delivery_address || vehicle.current_load?.delivery_city || "Adres yok"}</p>
                  <p><strong style={{ color: "#f59e0b" }}>GPS Paylaşımı:</strong> {vehicle.gps_sharing_enabled ? "Açık" : "Kapalı"}</p>
                  <button
                    type="button"
                    onClick={() => setExpandedEvidenceLoadId(
                      expandedEvidenceLoadId === vehicle.current_load?.id
                        ? null
                        : vehicle.current_load?.id
                    )}
                    style={{
                      marginTop: "8px",
                      padding: "10px 14px",
                      background: "#2456a6",
                      color: "#ffffff",
                      border: 0,
                      borderRadius: "6px",
                      cursor: "pointer"
                    }}
                  >
                    {expandedEvidenceLoadId === vehicle.current_load?.id
                      ? "Evrakları Gizle"
                      : `Yük Evraklarını Göster (${vehicle.current_load?.evidence?.length || 0})`}
                  </button>
                  {expandedEvidenceLoadId === vehicle.current_load?.id && (
                    (vehicle.current_load?.evidence || []).length === 0
                      ? <p>Bu yük için yüklenmiş evrak bulunmuyor.</p>
                      : vehicle.current_load.evidence.map(item => (
                      <div key={item.id} style={{
                        borderTop: "1px solid #26364c",
                        padding: "8px 0",
                        fontSize: "13px"
                      }}>
                        <div>{item.stage} · {item.evidence_type} · {item.review_status}</div>
                        <div style={{ color: "#ffffff", overflowWrap: "anywhere" }}>
                          {item.file_path}
                        </div>
                        <div style={{ color: "#ffffff" }}>
                          {item.uploaded_at ? new Date(item.uploaded_at).toLocaleString("tr-TR") : ""}
                        </div>
                        <button
                          type="button"
                          onClick={() => openTrackingEvidence(item)}
                          style={{
                            marginTop: "8px",
                            padding: "8px 13px",
                            background: "#2456a6",
                            color: "#ffffff",
                            border: 0,
                            borderRadius: "6px",
                            cursor: "pointer"
                          }}
                        >
                          Evrakı Aç
                        </button>
                      </div>
                    )))}
                </div>
              ))}
            <div style={{ background: "#D9A441", borderLeft: "5px solid #f59e0b", borderRadius: "8px", padding: "12px 16px", margin: "28px 0 14px" }}>
              <h3 style={{ color: "#172033", margin: 0 }}>GEÇMİŞ TAŞIMA EVRAKLARI ({trackingData.loads.filter(load => ["delivered", "completed"].includes(load.status) && load.evidence?.length > 0).length})</h3>
              <p style={{ color: "#263449", margin: "5px 0 0", fontSize: "13px" }}>Teslim edilmiş ve evrakı bulunan geçmiş yükler.</p>
            </div>
            {trackingData.loads
              .filter(load => ["delivered", "completed"].includes(load.status))
              .filter(load => load.evidence?.length > 0)
              .sort((a, b) =>
                new Date(b.delivery_at || b.created_at || 0) -
                new Date(a.delivery_at || a.created_at || 0)
              )
              .map(load => (
                <div key={load.id} style={{
                  background: "#111c2e",
                  color: "#ffffff",
                  border: "1px solid #26364c",
                  borderRadius: "10px",
                  padding: "15px",
                  marginBottom: "12px"
                }}>
                  <button
                    type="button"
                    onClick={() => setExpandedEvidenceLoadId(
                      expandedEvidenceLoadId === load.id ? null : load.id
                    )}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      padding: "10px 12px",
                      background: "#1b2c45",
                      color: "#ffffff",
                      border: "1px solid #354b68",
                      borderRadius: "7px",
                      cursor: "pointer",
                      fontWeight: "bold"
                    }}
                  >
                    {load.load_number || "Yük"} · {load.status}
                    {" · "}
                    {expandedEvidenceLoadId === load.id
                      ? "Evrakları Gizle"
                      : `Evrakları Göster (${load.evidence.length})`}
                  </button>
                  <div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: "8px 18px",
                    marginTop: "14px"
                  }}>
                    <p><strong style={{ color: "#f59e0b" }}>Firma:</strong> {load.company_name || "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Sürücü:</strong> {load.driver_name || "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Araç Plakası:</strong> {trackingData.vehicles.find(vehicle => vehicle.id === load.vehicle_id)?.plate_number || "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Yük Türü:</strong> {load.cargo_type || "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Tonaj:</strong> {load.tonnage != null ? `${load.tonnage} ton` : "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Taşıma Ücreti:</strong> {load.agreed_price != null ? `${Number(load.agreed_price).toLocaleString("tr-TR")} ${load.currency || ""}` : "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Nereden:</strong> {load.pickup_address || load.pickup_city || "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Nereye:</strong> {load.delivery_address || load.delivery_city || "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Yükleme Tarihi:</strong> {load.pickup_at ? new Date(load.pickup_at).toLocaleString("tr-TR") : "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Teslim Tarihi:</strong> {load.delivery_at ? new Date(load.delivery_at).toLocaleString("tr-TR") : "Kayıt yok"}</p>
                    <p><strong style={{ color: "#f59e0b" }}>Oluşturulma Tarihi:</strong> {load.created_at ? new Date(load.created_at).toLocaleString("tr-TR") : "Kayıt yok"}</p>
                  </div>
                  {expandedEvidenceLoadId === load.id && load.evidence.map(item => (
                    <div key={item.id} style={{
                      borderTop: "1px solid #26364c",
                      padding: "10px 0"
                    }}>
                      <div>
                        {item.stage} · {item.evidence_type} · {item.review_status}
                      </div>
                      <div style={{ fontSize: "12px", overflowWrap: "anywhere" }}>
                        {item.file_path}
                      </div>
                      <div style={{ fontSize: "12px" }}>
                        {item.uploaded_at
                          ? new Date(item.uploaded_at).toLocaleString("tr-TR")
                          : ""}
                      </div>
                      <button
                        type="button"
                        onClick={() => openTrackingEvidence(item)}
                        style={{
                          marginTop: "8px",
                          padding: "8px 13px",
                          background: "#2456a6",
                          color: "#ffffff",
                          border: 0,
                          borderRadius: "6px",
                          cursor: "pointer"
                        }}
                      >
                        Evrakı Tekrar Aç
                      </button>
                    </div>
                  ))}
                </div>
              ))}

            {selectedEvidence && (
              <div
                onClick={() => {
                  setSelectedEvidence(null);
                  setEvidencePreviewUrl("");
                }}
                style={{
                  position: "fixed",
                  inset: 0,
                  zIndex: 2000,
                  background: "rgba(0,0,0,0.82)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "20px"
                }}
              >
                <div
                  onClick={event => event.stopPropagation()}
                  style={{
                    width: "100%",
                    maxWidth: "1000px",
                    height: "90vh",
                    background: "#111c2e",
                    color: "#ffffff",
                    borderRadius: "12px",
                    padding: "16px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                    boxSizing: "border-box"
                  }}
                >
                  <div style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "10px"
                  }}>
                    <strong style={{ overflowWrap: "anywhere" }}>
                      {selectedEvidence.file_path.split("/").pop()}
                    </strong>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEvidence(null);
                        setEvidencePreviewUrl("");
                      }}
                      style={{
                        background: "#b42318",
                        color: "white",
                        border: 0,
                        borderRadius: "6px",
                        padding: "9px 14px",
                        cursor: "pointer",
                        flexShrink: 0
                      }}
                    >
                      Kapat
                    </button>
                  </div>

                  {evidencePreviewLoading ? (
                    <p>Evrak güvenli şekilde açılıyor...</p>
                  ) : evidencePreviewError ? (
                    <p>{evidencePreviewError}</p>
                  ) : evidencePreviewUrl ? (
                    /\.(png|jpe?g|gif|webp|bmp)$/i.test(selectedEvidence.file_path) ? (
                      <div style={{
                        flex: 1,
                        minHeight: 0,
                        display: "grid",
                        placeItems: "center",
                        overflow: "auto"
                      }}>
                        <img
                          src={evidencePreviewUrl}
                          alt="Yük evrakı"
                          style={{
                            maxWidth: "100%",
                            maxHeight: "100%",
                            objectFit: "contain"
                          }}
                        />
                      </div>
                    ) : /\.pdf$/i.test(selectedEvidence.file_path) ? (
                      <iframe
                        title="Yük evrakı PDF"
                        src={evidencePreviewUrl}
                        style={{
                          flex: 1,
                          width: "100%",
                          border: 0,
                          background: "white",
                          borderRadius: "6px"
                        }}
                      />
                    ) : (
                      <div>
                        <p>Bu dosya türü panel içinde önizlenemiyor.</p>
                        <a
                          href={evidencePreviewUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: "#93c5fd" }}
                        >
                          Dosyayı yeni sekmede aç / indir
                        </a>
                      </div>
                    )
                  ) : null}
                </div>
              </div>
            )}
          </div>
        ) : activePage === "Boş Araç Bildirimleri" ? (
          <div style={{ padding: "20px" }}>
            <h2 style={{ color: "#D9A441", marginBottom: "6px" }}>Boş Araç Bildirimleri</h2>
            <p style={{ color: "#94a3b8", marginTop: 0 }}>Firmaların bildirdiği tahmini araç müsaitlik tarihleri.</p>
            {appRole === "carrier" && [1, 2].includes(Number(carrierContext?.carrierLevel)) && (
              <form
                onSubmit={async event => {
                  event.preventDefault();
                  if (!carrierContext?.companyId || !availabilityVehicleId || !availabilityCountry.trim() || !availabilityCity.trim() || !availabilityDate) {
                    setAvailabilityError("Lütfen araç, ülke, şehir ve müsaitlik tarihini doldurun.");
                    return;
                  }
                  setAvailabilitySubmitBusy(true);
                  setAvailabilityError("");
                  setAvailabilityNotice("");
                  try {
                    const { error } = await supabase.from("vehicle_availability_reports").insert({
                      company_id: carrierContext.companyId,
                      vehicle_id: availabilityVehicleId,
                      country: availabilityCountry.trim(),
                      city: availabilityCity.trim(),
                      available_date: availabilityDate
                    });
                    if (error) throw error;
                    const selectedVehicle = vehicles.find(vehicle => vehicle.id === availabilityVehicleId);
                    setAvailabilityReports(previous => [{
                      id: `local-${Date.now()}`,
                      company_id: carrierContext.companyId,
                      vehicle_id: availabilityVehicleId,
                      plate_number: selectedVehicle?.plate_number || "-",
                      company_name: carrierContext.companyName || "Kendi taşıma firmanız",
                      country: availabilityCountry.trim(),
                      city: availabilityCity.trim(),
                      available_date: availabilityDate
                    }, ...previous]);
                    setAvailabilityVehicleId("");
                    setAvailabilityCountry("");
                    setAvailabilityCity("");
                    setAvailabilityDate("");
                    setAvailabilityNotice("Boş araç bildiriminiz başarıyla gönderildi.");
                  } catch (error) {
                    setAvailabilityError("Bildirim gönderilemedi: " + (error.message || "Bilinmeyen hata"));
                  } finally {
                    setAvailabilitySubmitBusy(false);
                  }
                }}
                style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "18px", marginBottom: "18px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "12px" }}
              >
                <label style={{ display: "grid", gap: "6px", color: "#334155", fontWeight: 700, fontSize: "13px" }}>
                  Araç plakası
                  <select required value={availabilityVehicleId} onChange={event => setAvailabilityVehicleId(event.target.value)} style={{ padding: "11px", border: "1px solid #cbd5e1", borderRadius: "8px", background: "#fff" }}>
                    <option value="">Kayıtlı araç seçin</option>
                    {vehicles.filter(vehicle => vehicle.active).map(vehicle => (
                      <option key={vehicle.id} value={vehicle.id}>{vehicle.plate_number}</option>
                    ))}
                  </select>
                </label>
                <label style={{ display: "grid", gap: "6px", color: "#334155", fontWeight: 700, fontSize: "13px" }}>
                  Ülke
                  <input required value={availabilityCountry} onChange={event => setAvailabilityCountry(event.target.value)} placeholder="Örn. Almanya" style={{ padding: "11px", border: "1px solid #cbd5e1", borderRadius: "8px" }} />
                </label>
                <label style={{ display: "grid", gap: "6px", color: "#334155", fontWeight: 700, fontSize: "13px" }}>
                  Şehir
                  <input required value={availabilityCity} onChange={event => setAvailabilityCity(event.target.value)} placeholder="Örn. Köln" style={{ padding: "11px", border: "1px solid #cbd5e1", borderRadius: "8px" }} />
                </label>
                <label style={{ display: "grid", gap: "6px", color: "#334155", fontWeight: 700, fontSize: "13px" }}>
                  Müsait olacağı tarih
                  <input required type="date" value={availabilityDate} onChange={event => setAvailabilityDate(event.target.value)} style={{ padding: "11px", border: "1px solid #cbd5e1", borderRadius: "8px" }} />
                </label>
                <div style={{ display: "flex", alignItems: "end" }}>
                  <button type="submit" disabled={availabilitySubmitBusy || vehicles.filter(vehicle => vehicle.active).length === 0} style={{ width: "100%", padding: "12px 18px", border: 0, borderRadius: "8px", background: "#D9A441", color: "#172033", fontWeight: 800, cursor: availabilitySubmitBusy ? "wait" : "pointer" }}>
                    {availabilitySubmitBusy ? "Gönderiliyor..." : "Boş Araç Bildir"}
                  </button>
                </div>
                {vehicles.filter(vehicle => vehicle.active).length === 0 && <p style={{ color: "#b45309", gridColumn: "1 / -1", margin: 0 }}>Bildirilecek aktif kayıtlı aracınız bulunmuyor.</p>}
              </form>
            )}
            {availabilityNotice && <p style={{ color: "#15803d", fontWeight: 700 }}>{availabilityNotice}</p>}
            {appRole === "carrier" && ![1, 2].includes(Number(carrierContext?.carrierLevel)) && <p style={{ color: "#b45309" }}>Bu özellik yalnızca Seviye 1 ve Seviye 2 taşıyıcı firmalara açıktır.</p>}
            {availabilityLoading ? (
              <p>Bildirimler yükleniyor...</p>
            ) : availabilityError ? (
              <p style={{ color: "#ef4444" }}>{availabilityError}</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "700px" }}>
                  <thead>
                    <tr style={{ background: "#D9A441", color: "#172033", textAlign: "left" }}>
                      {["Plaka", "Firma", "Ülke", "Şehir", "Tahmini Müsaitlik Tarihi"].map(title => (
                        <th key={title} style={{ padding: "13px 12px" }}>{title}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {availabilityReports.length === 0 ? (
                      <tr><td colSpan={5} style={{ padding: "20px", textAlign: "center" }}>Henüz boş araç bildirimi bulunmuyor.</td></tr>
                    ) : availabilityReports.map(report => (
                      <tr key={report.id} style={{ borderBottom: "1px solid #334155" }}>
                        <td style={{ padding: "13px 12px", fontWeight: 700 }}>{report.plate_number}</td>
                        <td style={{ padding: "13px 12px" }}>{report.company_name}</td>
                        <td style={{ padding: "13px 12px" }}>{report.country}</td>
                        <td style={{ padding: "13px 12px" }}>{report.city}</td>
                        <td style={{ padding: "13px 12px" }}>{report.available_date ? new Date(report.available_date + "T00:00:00").toLocaleDateString("tr-TR") : "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : activePage === "Genel Bakış" ? (
          (() => {
            const activeStatuses = ["assigned", "accepted", "loading", "in_transit"];
            const sortedLoads = [...overviewLoads].sort((a, b) =>
              new Date(b.created_at || 0) - new Date(a.created_at || 0)
            );
            const fleetRows = vehicles.map(vehicle => {
              const currentLoad = sortedLoads.find(load =>
                load.vehicle_id === vehicle.id && activeStatuses.includes(load.status)
              ) || null;
              const evidence = currentLoad
                ? overviewEvidence.filter(item => item.load_id === currentLoad.id)
                : [];
              const customs = evidence.filter(item => item.stage === "customs");
              const packingApproved = customs.some(item =>
                item.evidence_type === "packing_list" && item.review_status === "approved"
              );
              const customsDocApproved = customs.some(item =>
                item.evidence_type === "customs_document" && item.review_status === "approved"
              );
              const customsPending = customs.some(item => item.review_status === "pending");
              const customsReady = Boolean(
                currentLoad?.status === "in_transit" &&
                packingApproved && customsDocApproved && !customsPending
              );
              const cmr = evidence.filter(item =>
                item.stage === "delivery" && item.evidence_type === "signed_cmr"
              );
              const photo = evidence.filter(item =>
                item.stage === "delivery" && item.evidence_type === "unloading_photo"
              );
              const cmrUploaded = cmr.length > 0;
              const cmrApproved = cmr.some(item => item.review_status === "approved");
              const photoUploaded = photo.length > 0;
              const photoApproved = photo.some(item => item.review_status === "approved");
              const driver = drivers.find(item =>
                item.id === currentLoad?.driver_id ||
                item.id === vehicle.assigned_driver_id ||
                item.vehicle_id === vehicle.id
              );
              return {
                ...vehicle,
                currentLoad,
                evidence,
                customsUploaded: customs.length > 0,
                customsReady,
                cmrUploaded,
                cmrApproved,
                photoUploaded,
                photoApproved,
                deliveryPending: customsReady && (!cmrApproved || !photoApproved),
                driverPhone: driver?.phone || "-"
              };
            });

            const uniqueCount = predicate =>
              fleetRows.filter(predicate).length;
            const filterDefinitions = [
              { key: "total", label: "Toplam araç", count: fleetRows.length },
              { key: "available", label: "Boşta araç", count: uniqueCount(row => row.active && !row.currentLoad) },
              { key: "transit", label: "Taşımada", count: uniqueCount(row => row.currentLoad?.status === "in_transit") },
              { key: "customsUploaded", label: "Gümrük evrağı yüklenen", count: uniqueCount(row => row.customsUploaded) },
              { key: "customsApproved", label: "Gümrük evrakları onaylanan", count: uniqueCount(row => row.customsReady) },
              { key: "deliveryPending", label: "CMR / fotoğraf bekleyen", count: uniqueCount(row => row.deliveryPending) },
              { key: "cmrUploaded", label: "CMR yüklenen", count: uniqueCount(row => row.cmrUploaded) },
              { key: "cmrApproved", label: "CMR onaylanan", count: uniqueCount(row => row.cmrApproved) }
            ];

            const selectedRows = overviewFilter === "total" ? fleetRows :
              overviewFilter === "available" ? fleetRows.filter(row => row.active && !row.currentLoad) :
              overviewFilter === "transit" ? fleetRows.filter(row => row.currentLoad?.status === "in_transit") :
              overviewFilter === "customsUploaded" ? fleetRows.filter(row => row.customsUploaded) :
              overviewFilter === "customsApproved" ? fleetRows.filter(row => row.customsReady) :
              overviewFilter === "deliveryPending" ? fleetRows.filter(row => row.deliveryPending) :
              overviewFilter === "cmrUploaded" ? fleetRows.filter(row => row.cmrUploaded) :
              overviewFilter === "cmrApproved" ? fleetRows.filter(row => row.cmrApproved) : [];

            const companyRows = companies.map(company => {
              const companyVehicles = fleetRows.filter(row => row.company_id === company.id);
              return {
                ...company,
                total: companyVehicles.length,
                available: companyVehicles.filter(row => row.active && !row.currentLoad).length,
                transit: companyVehicles.filter(row => row.currentLoad?.status === "in_transit").length,
                customsReady: companyVehicles.filter(row => row.customsReady).length
              };
            });

            const th = {
              padding: "12px 10px",
              textAlign: "left",
              fontSize: "12px",
              color: "#475569",
              whiteSpace: "nowrap",
              borderBottom: "1px solid #e2e8f0"
            };
            const td = {
              padding: "12px 10px",
              fontSize: "13px",
              borderBottom: "1px solid #edf0f4",
              verticalAlign: "top"
            };
            const statusLabel = status => ({
              assigned: "Atandı",
              accepted: "Kabul edildi",
              loading: "Yükleniyor",
              in_transit: "Taşımada"
            }[status] || status || "-");
            const evidenceLabel = (uploaded, approved) =>
              approved ? "Onaylandı" : uploaded ? "Yüklendi / Onay bekliyor" : "Bekleniyor";

            return (
              <div style={{ marginTop: "22px" }}>
                {resourcesError && <p style={{ color: "#b42318" }}>{resourcesError}</p>}
                {resourcesLoading && <p>Filo ve evrak verileri yükleniyor...</p>}

                <h3 style={{ margin: "0 0 14px" }}>Filo ve evrak özeti</h3>
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))",
                  gap: "13px"
                }}>
                  {filterDefinitions.map((item, index) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setOverviewFilter(overviewFilter === item.key ? null : item.key)}
                      style={{
                        textAlign: "left",
                        cursor: "pointer",
                        border: overviewFilter === item.key ? "2px solid #D9A441" : "1px solid #e2e8f0",
                        background: overviewFilter === item.key ? "#fff8e7" : "#fff",
                        borderRadius: "12px",
                        padding: "17px",
                        boxShadow: "0 2px 8px rgba(15,23,42,0.05)"
                      }}
                    >
                      <div style={{ color: "#64748b", fontSize: "12px", fontWeight: 600 }}>{item.label}</div>
                      <div style={{ fontSize: "27px", fontWeight: 800, color: "#172033", marginTop: "7px" }}>{item.count}</div>
                      <div style={{ fontSize: "11px", color: "#9a6b13", marginTop: "5px" }}>Detayları görmek için tıkla</div>
                    </button>
                  ))}
                </div>

                {overviewFilter && (
                  <div style={{
                    marginTop: "22px",
                    border: "1px solid #e2e8f0",
                    borderRadius: "12px",
                    overflow: "hidden",
                    background: "#fff"
                  }}>
                    <div style={{
                      padding: "15px 17px",
                      background: "#f8fafc",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "12px",
                      flexWrap: "wrap"
                    }}>
                      <strong>{filterDefinitions.find(item => item.key === overviewFilter)?.label} – Araç listesi ({selectedRows.length})</strong>
                      <button type="button" onClick={() => setOverviewFilter(null)} style={{
                        border: "1px solid #cbd5e1",
                        borderRadius: "7px",
                        background: "#fff",
                        padding: "7px 11px",
                        cursor: "pointer"
                      }}>Listeyi kapat</button>
                    </div>
                    {selectedRows.length === 0 ? <p style={{ padding: "16px" }}>Bu kategoride araç bulunmuyor.</p> : (
                      <div style={{ overflowX: "auto" }}>
                        <table style={{ width: "100%", minWidth: "1450px", borderCollapse: "collapse" }}>
                          <thead>
                            <tr style={{ background: "#f8fafc" }}>
                              {["Plaka", "Yük numarası", "Tonaj", "Yük türü", "Firma", "Sürücü", "Telefon", "Taşıma durumu", "Gümrük evrakları", "CMR", "Teslimat fotoğrafı", "Alış adresi", "Teslimat adresi"].map(label => (
                                <th key={label} style={th}>{label}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {selectedRows.map((row, index) => (
                              <tr key={row.id} style={{ background: index % 2 ? "#f8fafc" : "#fff" }}>
                                <td style={{ ...td, fontWeight: 800, whiteSpace: "nowrap" }}>{row.plate_number || "-"}</td>
                                <td style={td}>{row.currentLoad?.load_number || "-"}</td>
                                <td style={{ ...td, whiteSpace: "nowrap" }}>{row.currentLoad?.tonnage ?? row.capacity_tons ?? "-"} ton</td>
                                <td style={td}>{row.currentLoad?.cargo_type || "-"}</td>
                                <td style={td}>{row.company_name || "-"}</td>
                                <td style={td}>{row.currentLoad?.driver_name || row.assigned_driver || "-"}</td>
                                <td style={td}>{row.driverPhone}</td>
                                <td style={td}>{row.currentLoad ? statusLabel(row.currentLoad.status) : "Boşta"}</td>
                                <td style={td}>{row.customsReady ? "İki belge onaylı" : row.customsUploaded ? "Yüklendi / işlem sürüyor" : "Yüklenmedi"}</td>
                                <td style={td}>{evidenceLabel(row.cmrUploaded, row.cmrApproved)}</td>
                                <td style={td}>{evidenceLabel(row.photoUploaded, row.photoApproved)}</td>
                                <td style={{ ...td, minWidth: "180px" }}>{row.currentLoad?.pickup_address || "-"}</td>
                                <td style={{ ...td, minWidth: "180px" }}>{row.currentLoad?.delivery_address || "-"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                <div style={{
                  marginTop: "25px",
                  border: "1px solid #e2e8f0",
                  borderRadius: "12px",
                  overflow: "hidden",
                  background: "#fff"
                }}>
                  <div style={{ padding: "16px 18px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                    <h3 style={{ margin: 0 }}>Firma bazında filo durumu</h3>
                  </div>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", minWidth: "850px", borderCollapse: "collapse" }}>
                      <thead>
                        <tr style={{ background: "#f8fafc" }}>
                          {["Firma", "Toplam araç", "Boşta", "Taşımada", "Gümrük onaylı / CMR aşaması"].map(label => (
                            <th key={label} style={th}>{label}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {companyRows.map((company, index) => (
                          <tr key={company.id} style={{ background: index % 2 ? "#f8fafc" : "#fff" }}>
                            <td style={{ ...td, fontWeight: 700 }}>{company.company_name}</td>
                            <td style={td}>{company.total}</td>
                            <td style={td}>{company.available}</td>
                            <td style={td}>{company.transit}</td>
                            <td style={td}>{company.customsReady}</td>
                          </tr>
                        ))}
                        {companyRows.length === 0 && (
                          <tr><td style={td} colSpan={5}>Firma kaydı bulunamadı.</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()
        ) : (
          <section style={{
            background: "white",
            padding: "22px",
            borderRadius: "12px",
            marginTop: "25px"
          }}>
            <h3>{activePage}</h3>
            {activePage === "Fabrika Başvuruları" && appRole === "admin" && (
              <div style={{ marginTop: "20px" }}>
                {factoryApplicationsError && <p style={{ color: "#b42318" }}>{factoryApplicationsError}</p>}
                {factoryApplicationsNotice && <p style={{ color: "#067647" }}>{factoryApplicationsNotice}</p>}
                {factoryApplicationsLoading ? <p>Başvurular yükleniyor...</p> : (
                  <div style={{ display: "grid", gap: "14px" }}>
                    {factoryApplications.map(application => (
                      <article key={application.id} style={{
                        border: "1px solid #e2e8f0", borderRadius: "10px",
                        padding: "18px", background: "#fff"
                      }}>
                        <div style={{
                          display: "flex", justifyContent: "space-between",
                          gap: "12px", flexWrap: "wrap"
                        }}>
                          <strong>{application.company_name}</strong>
                          <span style={{ fontSize: "13px", color:
                            application.status === "approved" ? "#067647" :
                            application.status === "rejected" ? "#b42318" : "#946c17"
                          }}>
                            {application.status === "pending" ? "Bekliyor" :
                             application.status === "approved" ? "Onaylandı" : "Reddedildi"}
                          </span>
                        </div>
                        <div style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))",
                          gap: "9px", marginTop: "14px", fontSize: "13px",
                          color: "#475569"
                        }}>
                          <div><strong>Yetkili:</strong> {application.contact_full_name}</div>
                          <div><strong>E-posta:</strong> {application.email}</div>
                          <div><strong>Telefon:</strong> {application.phone}</div>
                          <div><strong>Ülke:</strong> {application.country}</div>
                          <div><strong>Vergi / kayıt no:</strong> {application.tax_number}</div>
                          <div><strong>Başvuru:</strong> {application.created_at ? new Date(application.created_at).toLocaleString("tr-TR") : "-"}</div>
                          <div style={{ gridColumn: "1 / -1" }}><strong>Adres:</strong> {application.address}</div>
                        </div>
                        {application.status === "pending" && (
                          <div style={{ display: "flex", gap: "9px", marginTop: "16px", flexWrap: "wrap" }}>
                            <button
                              type="button"
                              disabled={factoryApplicationsLoading}
                              onClick={() => handleFactoryApplicationDecision(application.id, "approve")}
                              style={{ padding: "10px 16px", border: 0, borderRadius: "7px", background: "#067647", color: "white", cursor: "pointer" }}
                            >Onayla ve davet gönder</button>
                            <button
                              type="button"
                              disabled={factoryApplicationsLoading}
                              onClick={() => handleFactoryApplicationDecision(application.id, "reject")}
                              style={{ padding: "10px 16px", border: 0, borderRadius: "7px", background: "#b42318", color: "white", cursor: "pointer" }}
                            >Reddet</button>
                          </div>
                        )}
                        {application.rejection_reason && (
                          <p style={{ color: "#b42318", fontSize: "13px" }}>Red nedeni: {application.rejection_reason}</p>
                        )}
                      </article>
                    ))}
                    {!factoryApplications.length && <p>Henüz fabrika başvurusu bulunmuyor.</p>}
                  </div>
                )}
              </div>
            )}
            {activePage === "Fabrika Yönetimi" && appRole === "admin" && (
              <div style={{ marginTop: "20px", maxWidth: "900px" }}>
                <div style={{ background: "#f7f9fc", padding: "20px", borderRadius: "10px", marginBottom: "20px" }}>
                  <h3>Yeni fabrika şirketi</h3>
                  <form onSubmit={handleCreateFactoryCompany} style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                    <input value={newFactoryName} onChange={e => setNewFactoryName(e.target.value)} placeholder="Fabrika şirket adı" style={{ flex: "1", minWidth: "220px", padding: "12px", border: "1px solid #ccd4e0", borderRadius: "7px" }} />
                    <button disabled={factoryAdminLoading} type="submit" style={{ padding: "12px 20px", border: 0, borderRadius: "7px", background: "#2456a6", color: "white", cursor: "pointer" }}>Fabrika oluştur</button>
                  </form>
                </div>
                <div style={{ background: "#f7f9fc", padding: "20px", borderRadius: "10px", marginBottom: "20px" }}>
                  <h3>Fabrika kullanıcısı bağla</h3>
                  <form onSubmit={handleAddFactoryMember} style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                    <select value={selectedFactoryCompanyId} onChange={e => setSelectedFactoryCompanyId(e.target.value)} style={{ flex: "1", minWidth: "220px", padding: "12px", border: "1px solid #ccd4e0", borderRadius: "7px" }}>
                      <option value="">Fabrika seçin</option>
                      {factoryCompanies.map(company => <option key={company.id} value={company.id}>{company.company_name}</option>)}
                    </select>
                    <input type="email" value={factoryMemberEmail} onChange={e => setFactoryMemberEmail(e.target.value)} placeholder="Kullanıcının e-posta adresi" style={{ flex: "1", minWidth: "220px", padding: "12px", border: "1px solid #ccd4e0", borderRadius: "7px" }} />
                    <button disabled={factoryAdminLoading} type="submit" style={{ padding: "12px 20px", border: 0, borderRadius: "7px", background: "#2456a6", color: "white", cursor: "pointer" }}>Kullanıcıyı bağla</button>
                  </form>
                  <p style={{ color: "#64748b", fontSize: "13px" }}>Bağlanacak kullanıcının Supabase hesabı önceden oluşturulmuş ve rolü factory olarak tanımlanmış olmalıdır.</p>
                </div>
                {factoryAdminError && <p style={{ color: "#dc2626" }}>{factoryAdminError}</p>}
                {factoryAdminNotice && <p style={{ color: "#15803d" }}>{factoryAdminNotice}</p>}
                <h3>Kayıtlı fabrikalar</h3>
                {factoryAdminLoading ? <p>Fabrikalar yükleniyor...</p> : (
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead><tr><th style={td}>Fabrika</th><th style={td}>Durum</th><th style={td}>Aktif kullanıcı</th><th style={td}>Oluşturulma</th></tr></thead>
                      <tbody>
                        {factoryCompanies.map(company => (
                          <tr key={company.id}>
                            <td style={td}>{company.company_name}</td>
                            <td style={td}>{company.active ? "Aktif" : "Pasif"}</td>
                            <td style={td}>{company.member_count}</td>
                            <td style={td}>{company.created_at ? new Date(company.created_at).toLocaleDateString("tr-TR") : "-"}</td>
                          </tr>
                        ))}
                        {!factoryCompanies.length && <tr><td style={td} colSpan={4}>Henüz fabrika kaydı bulunmuyor.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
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
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "12px",
                  marginBottom: "18px"
                }}>
                  <div>
                    <h2 style={{ margin: 0 }}>Kayıtlı Taşıyıcı Firmalar</h2>
                    <p style={{ color: "#64748b", marginBottom: 0 }}>
                      Supabase kayıtlarından alınan firma bilgileri
                    </p>
                  </div>
                  <div style={{
                    background: "#eff6ff",
                    color: "#1d4ed8",
                    padding: "10px 16px",
                    borderRadius: "10px",
                    fontWeight: 600
                  }}>
                    Toplam firma: {companies.length}
                  </div>
                </div>

                {companiesLoading && <p>Firmalar yükleniyor...</p>}
                {companiesError && (
                  <p style={{ color: "#b42318" }}>{companiesError}</p>
                )}

                {!companiesLoading && !companiesError && companies.length === 0 && (
                  <p>Henüz kayıtlı taşıyıcı firma bulunmuyor.</p>
                )}

                {!companiesLoading && !companiesError && companies.length > 0 && (
                  <div style={{
                    overflowX: "auto",
                    background: "#fff",
                    border: "1px solid #e2e8f0",
                    borderRadius: "12px",
                    boxShadow: "0 2px 8px rgba(15,23,42,0.04)"
                  }}>
                    <table style={{
                      width: "100%",
                      minWidth: "1050px",
                      borderCollapse: "collapse",
                      textAlign: "left"
                    }}>
                      <thead>
                        <tr style={{ background: "#f1f5f9" }}>
                          {["Firma", "Yetkili", "E-posta / Telefon", "Araç", "Aktif sürücü", "Seviye", "Onay durumu", "Kayıt tarihi"].map(title => (
                            <th key={title} style={{
                              padding: "14px 12px",
                              color: "#475569",
                              fontSize: "12px",
                              fontWeight: 700,
                              whiteSpace: "nowrap",
                              borderBottom: "1px solid #e2e8f0"
                            }}>
                              {title}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {companies.map((company, index) => {
                          const statusText =
                            company.approval_status === "approved" ? "Onaylandı" :
                            company.approval_status === "pending" ? "Onay bekliyor" :
                            company.approval_status === "rejected" ? "Reddedildi" :
                            company.approval_status === "suspended" ? "Askıya alındı" :
                            company.approval_status || "Belirsiz";

                          const statusColor =
                            company.approval_status === "approved" ? "#15803d" :
                            company.approval_status === "pending" ? "#b45309" :
                            company.approval_status === "rejected" ? "#b42318" :
                            "#64748b";

                          return (
                            <tr key={company.id} style={{
                              background: index % 2 === 0 ? "#fff" : "#f8fafc"
                            }}>
                              <td style={{ padding: "14px 12px", borderBottom: "1px solid #edf0f4", fontWeight: 700 }}>
                                {company.company_name || "-"}
                              </td>
                              <td style={{ padding: "14px 12px", borderBottom: "1px solid #edf0f4" }}>
                                {company.owner_name || "-"}
                              </td>
                              <td style={{ padding: "14px 12px", borderBottom: "1px solid #edf0f4" }}>
                                <div>{company.company_email || "E-posta yok"}</div>
                                <div style={{ color: "#64748b", fontSize: "12px", marginTop: "4px" }}>
                                  {company.company_phone || "Telefon yok"}
                                </div>
                              </td>
                              <td style={{ padding: "14px 12px", borderBottom: "1px solid #edf0f4", textAlign: "center", fontWeight: 600 }}>
                                {company.vehicle_count ?? 0}
                              </td>
                              <td style={{ padding: "14px 12px", borderBottom: "1px solid #edf0f4", textAlign: "center", fontWeight: 600 }}>
                                {company.driver_count ?? 0}
                              </td>
                              <td style={{ padding: "14px 12px", borderBottom: "1px solid #edf0f4" }}>
                                <select value={company.carrier_level ?? 1} onChange={event => updateCarrierLevel(company.id, event.target.value)} style={{ padding: "7px", borderRadius: "8px", border: "1px solid #cbd5e1" }}>
                                  <option value="1">Seviye 1</option>
                                  <option value="2">Seviye 2</option>
                                  <option value="3">Seviye 3</option>
                                </select>
                              </td>
                              <td style={{ padding: "14px 12px", borderBottom: "1px solid #edf0f4" }}>
                                <span style={{
                                  display: "inline-block",
                                  padding: "6px 10px",
                                  borderRadius: "20px",
                                  background: statusColor + "15",
                                  color: statusColor,
                                  fontSize: "12px",
                                  fontWeight: 700,
                                  whiteSpace: "nowrap"
                                }}>
                                  {statusText}
                                </span>
                              </td>
                              <td style={{ padding: "14px 12px", borderBottom: "1px solid #edf0f4", whiteSpace: "nowrap", color: "#64748b" }}>
                                {company.created_at
                                  ? new Date(company.created_at).toLocaleDateString("tr-TR")
                                  : "-"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activePage === "Taşıyıcı Başvuruları" && (
              <div style={{ marginTop: "20px" }}>
                {applicationsLoading && <p>Başvurular yükleniyor...</p>}
                {applicationsError && <p style={{ color: "#b42318" }}>{applicationsError}</p>}
                {applicationsNotice && <p style={{ color: "#16834a" }}>{applicationsNotice}</p>}

                <div style={{
                  background: "#fff",
                  border: "1px solid #e2e8f0",
                  borderRadius: "12px",
                  overflowX: "auto",
                  boxShadow: "0 2px 8px rgba(15,23,42,0.04)"
                }}>
                  <div style={{ padding: "16px 18px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                    <h3 style={{ margin: 0 }}>Taşıyıcı Başvuruları ({carrierApplications.length})</h3>
                  </div>

                  {!applicationsLoading && carrierApplications.length === 0 && !applicationsError ? (
                    <p style={{ padding: "16px" }}>Henüz taşıyıcı başvurusu bulunmuyor.</p>
                  ) : (
                    <table style={{ width: "100%", minWidth: "1250px", borderCollapse: "collapse", textAlign: "left" }}>
                      <thead>
                        <tr style={{ background: "#f1f5f9" }}>
                          {["Firma", "Yetkili", "E-posta", "Telefon", "Araçlar", "Başvuru tarihi", "Durum", "İşlemler"].map(label => (
                            <th key={label} style={{ padding: "13px 12px", fontSize: "12px", color: "#475569", whiteSpace: "nowrap", borderBottom: "1px solid #e2e8f0" }}>{label}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {carrierApplications.map((app, index) => {
                          const vehicles = Array.isArray(app.vehicles_data) ? app.vehicles_data : [];
                          const statusLabels = {
                            pending: "Beklemede",
                            approved: "Onaylandı",
                            rejected: "Reddedildi"
                          };
                          const statusColor = app.application_status === "approved"
                            ? "#15803d"
                            : app.application_status === "rejected" ? "#b42318" : "#b7791f";

                          return (
                            <tr key={app.id} style={{ background: index % 2 === 0 ? "#fff" : "#f8fafc" }}>
                              <td style={{ padding: "13px 12px", fontWeight: 700, borderBottom: "1px solid #edf0f4" }}>{app.company_name || "-"}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>{app.contact_name || "-"}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>{app.contact_email || "-"}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>{app.contact_phone || "-"}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4", whiteSpace: "normal", minWidth: "220px" }}>
                                {vehicles.length === 0 ? "-" : vehicles.map((v, i) => (
                                  <div key={i} style={{ marginBottom: "5px" }}>
                                    <strong>{v.plate || "-"}</strong>
                                    {" "}· {v.trailerPlate || "Dorse yok"}
                                    <div style={{ fontSize: "12px", color: "#64748b" }}>
                                      {[v.make, v.model].filter(Boolean).join(" ") || "-"} · {v.capacity || "-"} ton
                                      <div style={{ fontSize: "12px", color: "#64748b" }}>
                                        Kasa: {v.length_mm != null && v.width_mm != null && v.height_mm != null
                                          ? `${(v.length_mm / 1000).toFixed(2)} × ${(v.width_mm / 1000).toFixed(2)} × ${(v.height_mm / 1000).toFixed(2)} m`
                                          : "Belirtilmedi"} · Euro palet: {v.pallet_capacity ?? "Belirtilmedi"}
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4", whiteSpace: "nowrap" }}>
                                {app.created_at ? new Date(app.created_at).toLocaleDateString("tr-TR") : "-"}
                              </td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>
                                <span style={{ color: statusColor, fontWeight: 700 }}>
                                  {statusLabels[app.application_status] || app.application_status || "-"}
                                </span>
                              </td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4", whiteSpace: "nowrap" }}>
                                {app.application_status === "pending" ? (
                                  <>
                                    <button type="button" onClick={() => reviewCarrierApplication(app.id, "approved")} style={{ ...buttonStyle, marginRight: "6px" }}>Onayla</button>
                                    <button type="button" onClick={() => reviewCarrierApplication(app.id, "rejected")} style={{ ...buttonStyle, background: "#b42318" }}>Reddet</button>
                                  </>
                                ) : (
                                  <span style={{ color: "#64748b" }}>İşlem tamamlandı</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}

            {["Sürücüler", "Araçlar", "Belgeler", "Ödemeler"].includes(activePage) && (
              <div style={{ marginTop: "20px" }}>
                <p>Veriler Android yönetici paneliyle aynı Supabase kayıtlarından yüklenir.</p>
                {resourcesLoading && <p>Veriler yükleniyor...</p>}
                {resourcesError && <p style={{ color: "#b42318" }}>{resourcesError}</p>}

                {activePage === "Sürücüler" && !resourcesLoading && !resourcesError && (
                  <div style={{
                    background: "#fff",
                    border: "1px solid #e2e8f0",
                    borderRadius: "12px",
                    overflowX: "auto",
                    boxShadow: "0 2px 8px rgba(15,23,42,0.04)"
                  }}>
                    <div style={{ padding: "16px 18px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                      <h3 style={{ margin: 0 }}>Kayıtlı Sürücüler ({drivers.length})</h3>
                    </div>
                    {drivers.length === 0 ? <p style={{ padding: "16px" }}>Kayıtlı sürücü bulunmuyor.</p> : (
                      <table style={{ width: "100%", minWidth: "1050px", borderCollapse: "collapse", textAlign: "left" }}>
                        <thead>
                          <tr style={{ background: "#f1f5f9" }}>
                            {["Sürücü", "Telefon", "Firma", "Araç plakası", "Durum", "Müsaitlik", "GPS paylaşımı"].map(label => (
                              <th key={label} style={{ padding: "13px 12px", fontSize: "12px", color: "#475569", whiteSpace: "nowrap", borderBottom: "1px solid #e2e8f0" }}>{label}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {drivers.map((driver, index) => (
                            <tr key={driver.id} style={{ background: index % 2 === 0 ? "#fff" : "#f8fafc" }}>
                              <td style={{ padding: "13px 12px", fontWeight: 700, borderBottom: "1px solid #edf0f4" }}>{driver.full_name || "-"}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>{driver.phone || "-"}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>{driver.company_name || "-"}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4", fontWeight: 600 }}>{driver.plate_number || "-"}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>
                                <span style={{ color: driver.active ? "#15803d" : "#b42318", fontWeight: 700 }}>{driver.active ? "Aktif" : "Pasif"}</span>
                              </td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>
                                <span style={{ color: driver.is_available ? "#15803d" : "#64748b", fontWeight: 600 }}>{driver.is_available ? "Müsait" : "Müsait değil"}</span>
                              </td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>
                                <span style={{ color: driver.gps_sharing_enabled ? "#15803d" : "#64748b", fontWeight: 600 }}>{driver.gps_sharing_enabled ? "Açık" : "Kapalı"}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}

                {activePage === "Araçlar" && !resourcesLoading && !resourcesError && (
                  <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "18px", marginBottom: "16px", boxShadow: "0 2px 8px rgba(15,23,42,0.04)" }}>
                    <h3 style={{ margin: "0 0 14px", color: "#1e293b" }}>Plakaya Göre Araç ve Yük Sorgulama</h3>
                    <form
                      onSubmit={event => {
                        event.preventDefault();
                        setSearchedVehiclePlate(vehiclePlateSearch.trim());
                      }}
                      style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}
                    >
                      <input
                        value={vehiclePlateSearch}
                        onChange={event => setVehiclePlateSearch(event.target.value)}
                        placeholder="Plaka, şehir veya ülke girin"
                        style={{ flex: "1 1 260px", minWidth: 0, padding: "12px 14px", border: "1px solid #cbd5e1", borderRadius: "8px", fontSize: "14px" }}
                      />
                      <button type="submit" style={{ padding: "12px 24px", border: 0, borderRadius: "8px", background: "#D9A441", color: "#172033", fontWeight: 800, cursor: "pointer" }}>
                        Ara
                      </button>
                    </form>

                    {searchedVehiclePlate && (() => {
                      const normalizePlate = value => (value || "").toLocaleUpperCase("tr-TR").replace(/\s+/g, "");
                      const foundVehicle = vehicles.find(vehicle =>
                        normalizePlate(vehicle.plate_number) === normalizePlate(searchedVehiclePlate)
                      );

                      return (
                        <div style={{ overflowX: "auto", marginTop: "18px" }}>
                          {foundVehicle ? (
                            <table style={{ width: "100%", minWidth: "600px", borderCollapse: "collapse", textAlign: "left" }}>
                              <thead>
                                <tr style={{ background: "#f1f5f9" }}>
                                  {["LUN Yük No", "Araç plakası", "Kasa ölçüleri", "Euro palet", "Bağlı firma", "Yük durumu"].map(label => (
                                    <th key={label} style={{ padding: "13px 12px", fontSize: "12px", color: "#475569", borderBottom: "1px solid #e2e8f0" }}>{label}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                <tr>
                                  <td style={{ padding: "14px 12px", fontWeight: 800, borderBottom: "1px solid #edf0f4" }}>
                                    {foundVehicle.active_load_number || "Yük Yok"}
                                  </td>
                                  <td style={{ padding: "14px 12px", fontWeight: 800, borderBottom: "1px solid #edf0f4" }}>
                                    {foundVehicle.plate_number || "-"}
                                  </td>
                                  <td style={{ padding: "14px 12px", borderBottom: "1px solid #edf0f4", whiteSpace: "nowrap" }}>
                                    {foundVehicle.length_mm != null && foundVehicle.width_mm != null && foundVehicle.height_mm != null
                                      ? `${(foundVehicle.length_mm / 1000).toFixed(2)} × ${(foundVehicle.width_mm / 1000).toFixed(2)} × ${(foundVehicle.height_mm / 1000).toFixed(2)} m`
                                      : "-"}
                                  </td>
                                  <td style={{ padding: "14px 12px", borderBottom: "1px solid #edf0f4" }}>{foundVehicle.pallet_capacity ?? "-"}</td>
                                  <td style={{ padding: "14px 12px", borderBottom: "1px solid #edf0f4" }}>
                                    {foundVehicle.company_name || "-"}
                                  </td>
                                  <td style={{ padding: "14px 12px", fontWeight: 800, color: foundVehicle.has_active_load ? "#15803d" : "#b45309", borderBottom: "1px solid #edf0f4" }}>
                                    {foundVehicle.has_active_load ? "Yük Var" : "Boşta"}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          ) : (
                            <VehicleAreaSearch query={searchedVehiclePlate} vehicles={vehicles} drivers={drivers} supabase={supabase} />
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {activePage === "Araçlar" && !resourcesLoading && !resourcesError && (
                  <div style={{
                    background: "#fff",
                    border: "1px solid #e2e8f0",
                    borderRadius: "12px",
                    overflowX: "auto",
                    boxShadow: "0 2px 8px rgba(15,23,42,0.04)"
                  }}>
                    <div style={{ padding: "16px 18px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                      <h3 style={{ margin: 0 }}>Kayıtlı Araçlar ({vehicles.length})</h3>
                    </div>
                    {vehicles.length === 0 ? <p style={{ padding: "16px" }}>Kayıtlı araç bulunmuyor.</p> : (
                      <table style={{ width: "100%", minWidth: "1250px", borderCollapse: "collapse", textAlign: "left" }}>
                        <thead>
                          <tr style={{ background: "#f1f5f9" }}>
                            {["Plaka", "Dorse plakası", "Marka / Model", "Yıl", "Kapasite", "Kasa ölçüleri", "Euro palet", "Firma", "Sürücü", "Durum", "Aktif taşıma", "Son taşıdığı yük", "Tamamlanan taşıma", "Kademe bakım hakkı", "Sadakat programı"].map(label => (
                              <th key={label} style={{ padding: "13px 12px", fontSize: "12px", color: "#475569", whiteSpace: "nowrap", borderBottom: "1px solid #e2e8f0" }}>{label}</th>
                            ))}
                          </tr>
                        </thead>
                        {vehicles.map((vehicle, index) => (
                          <tbody key={vehicle.id}>
                            <tr
                              onClick={() => setExpandedVehicleId(
                                expandedVehicleId === vehicle.id ? null : vehicle.id
                              )}
                              title="Geçmiş taşımaları görmek için tıklayın"
                              style={{
                                background: expandedVehicleId === vehicle.id ? "#eff6ff" : (index % 2 === 0 ? "#fff" : "#f8fafc"),
                                cursor: "pointer"
                              }}
                            >
                              <td style={{ padding: "13px 12px", fontWeight: 700, borderBottom: "1px solid #edf0f4", whiteSpace: "nowrap" }}>{vehicle.plate_number || "-"}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>{vehicle.trailer_plate || "-"}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>{[vehicle.brand, vehicle.model].filter(Boolean).join(" ") || "-"}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>{vehicle.manufacture_year || "-"}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4", whiteSpace: "nowrap" }}>{vehicle.capacity_tons ?? "-"} ton</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4", whiteSpace: "nowrap" }}>
                                {vehicle.length_mm != null && vehicle.width_mm != null && vehicle.height_mm != null
                                  ? `${(vehicle.length_mm / 1000).toFixed(2)} × ${(vehicle.width_mm / 1000).toFixed(2)} × ${(vehicle.height_mm / 1000).toFixed(2)} m`
                                  : "-"}
                              </td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>{vehicle.pallet_capacity ?? "-"}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>{vehicle.company_name || "-"}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>{vehicle.assigned_driver || "-"}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>
                                <span style={{ color: vehicle.active ? "#15803d" : "#b42318", fontWeight: 700 }}>{vehicle.active ? "Aktif" : "Pasif"}</span>
                              </td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>
                                <span style={{ color: vehicle.has_active_load ? "#15803d" : "#64748b", fontWeight: 600 }}>{vehicle.has_active_load ? "Var" : "Yok"}</span>
                              </td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4", fontWeight: 700, whiteSpace: "nowrap" }}>{vehicle.last_load_number || "Henüz yük yok"}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4", textAlign: "center" }}>{vehicle.completed_load_count ?? 0}</td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4", minWidth: "170px" }}>
                                <div style={{ fontSize: "12px", fontWeight: 700, marginBottom: "6px" }}>
                                  {Math.min(vehicle.completed_load_count ?? 0, 10)}/10
                                  {(vehicle.completed_load_count ?? 0) >= 10 ? " • Hak kazanıldı" : ""}
                                </div>
                                <div style={{ height: "9px", background: "#e7ebf1", borderRadius: "6px", overflow: "hidden" }}>
                                  <div style={{ height: "100%", width: `${Math.min((vehicle.completed_load_count ?? 0) / 10, 1) * 100}%`, background: "#D9A441", borderRadius: "6px" }} />
                                </div>
                              </td>
                              <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4", minWidth: "170px" }}>
                                <div style={{ fontSize: "12px", fontWeight: 700, marginBottom: "6px" }}>
                                  {Math.min(vehicle.completed_load_count ?? 0, 20)}/20
                                  {(vehicle.completed_load_count ?? 0) >= 20 ? " • Hak kazanıldı" : ""}
                                </div>
                                <div style={{ height: "9px", background: "#e7ebf1", borderRadius: "6px", overflow: "hidden" }}>
                                  <div style={{ height: "100%", width: `${Math.min((vehicle.completed_load_count ?? 0) / 20, 1) * 100}%`, background: "#D9A441", borderRadius: "6px" }} />
                                </div>
                              </td>
                            </tr>


                            {expandedVehicleId === vehicle.id && (
                              <tr>
                                <td colSpan={13} style={{ padding: "18px", background: "#f1f5f9", borderBottom: "2px solid #cbd5e1" }}>
                                  <div style={{ fontWeight: 800, fontSize: "14px", color: "#1e293b", marginBottom: "14px" }}>
                                    GEÇMİŞ TAŞIMALAR — {vehicle.plate_number || "Plaka yok"}
                                  </div>
                                  {!vehicle.load_history?.length ? (
                                    <p style={{ margin: 0, color: "#64748b" }}>Bu araca ait geçmiş taşıma kaydı bulunmuyor.</p>
                                  ) : (
                                    <div style={{ overflowX: "auto" }}>
                                      <table style={{ width: "100%", minWidth: "900px", borderCollapse: "collapse", background: "#fff" }}>
                                        <thead>
                                          <tr style={{ background: "#e2e8f0" }}>
                                            {["Yük numarası", "Tarih", "Tonaj", "Yük cinsi", "Durum", "Yükleme adresi", "Teslimat adresi"].map(label => (
                                              <th key={label} style={{ padding: "10px", textAlign: "left", fontSize: "12px", whiteSpace: "nowrap" }}>{label}</th>
                                            ))}
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {vehicle.load_history.map(load => (
                                            <tr key={load.id}>
                                              <td style={{ padding: "10px", borderBottom: "1px solid #edf0f4", fontWeight: 700 }}>{load.load_number || "-"}</td>
                                              <td style={{ padding: "10px", borderBottom: "1px solid #edf0f4" }}>{load.created_at ? new Date(load.created_at).toLocaleDateString("tr-TR") : "-"}</td>
                                              <td style={{ padding: "10px", borderBottom: "1px solid #edf0f4" }}>{load.tonnage ?? "-"} ton</td>
                                              <td style={{ padding: "10px", borderBottom: "1px solid #edf0f4" }}>{load.cargo_type || "-"}</td>
                                              <td style={{ padding: "10px", borderBottom: "1px solid #edf0f4" }}>{load.status || "-"}</td>
                                              <td style={{ padding: "10px", borderBottom: "1px solid #edf0f4" }}>{load.pickup_address || "-"}</td>
                                              <td style={{ padding: "10px", borderBottom: "1px solid #edf0f4" }}>{load.delivery_address || "-"}</td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            )}
                          </tbody>
                        ))}
                      </table>
                    )}
                  </div>
                )}

                {activePage === "Belgeler" && !resourcesLoading && !resourcesError && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
                    <div style={{
                      background: "#fff",
                      border: "1px solid #e2e8f0",
                      borderRadius: "12px",
                      padding: "16px 18px"
                    }}>
                      <h3 style={{ margin: 0 }}>Onay Bekleyen Evraklar ({documents.length})</h3>
                      <p style={{ color: "#64748b", margin: "6px 0 0", fontSize: "13px" }}>
                        Evraklar ilgili yükün altında listelenir. Bir evrakı onaylamak diğer evrakların durumunu değiştirmez.
                      </p>
                    </div>

                    {documents.length === 0 ? (
                      <div style={{
                        background: "#fff",
                        border: "1px solid #e2e8f0",
                        borderRadius: "12px",
                        padding: "24px",
                        color: "#64748b"
                      }}>
                        Onay bekleyen belge bulunmuyor.
                      </div>
                    ) : (
                      Object.entries(documents.reduce((groups, document) => {
                        const key = document.load_id || document.id;
                        if (!groups[key]) groups[key] = [];
                        groups[key].push(document);
                        return groups;
                      }, {})).map(([loadId, group]) => {
                        const load = group[0];
                        return (
                          <div key={loadId} style={{
                            background: "#fff",
                            border: "1px solid #e2e8f0",
                            borderRadius: "12px",
                            overflow: "hidden"
                          }}>
                            <div style={{
                              padding: "16px 18px",
                              background: "#fff8e7",
                              borderBottom: "1px solid #f1dfb3"
                            }}>
                              <div style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                flexWrap: "wrap",
                                gap: "10px"
                              }}>
                                <strong style={{ fontSize: "17px", color: "#7c5200" }}>
                                  {load.load_number}
                                </strong>
                                <span style={{
                                  background: "#fef3c7",
                                  color: "#92400e",
                                  borderRadius: "20px",
                                  padding: "5px 10px",
                                  fontSize: "12px",
                                  fontWeight: 700
                                }}>
                                  {group.length} bekleyen evrak
                                </span>
                              </div>

                              <div style={{
                                display: "grid",
                                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                                gap: "10px",
                                marginTop: "14px",
                                fontSize: "13px",
                                color: "#334155"
                              }}>
                                <div><strong>Araç plakası:</strong><br />{load.vehicle_plate}</div>
                                <div><strong>Dorse plakası:</strong><br />{load.trailer_plate || "-"}</div>
                                <div><strong>Taşıyıcı firma:</strong><br />{load.company_name}</div>
                                <div><strong>Sürücü:</strong><br />{load.driver_name}</div>
                                <div><strong>Yükleme:</strong><br />{load.pickup_address}</div>
                                <div><strong>Teslimat:</strong><br />{load.delivery_address}</div>
                                <div><strong>Tonaj:</strong><br />{load.tonnage != null ? `${load.tonnage} ton` : "-"}</div>
                                <div><strong>Yük türü:</strong><br />{load.cargo_type}</div>
                                <div><strong>Navlun:</strong><br />{load.agreed_price != null ? `${Number(load.agreed_price).toLocaleString("tr-TR")} ${load.currency}` : "-"}</div>
                                <div><strong>Taşıma durumu:</strong><br />{load.load_status}</div>
                              </div>
                            </div>

                            <div style={{ overflowX: "auto" }}>
                              <table style={{
                                width: "100%",
                                minWidth: "720px",
                                borderCollapse: "collapse",
                                textAlign: "left"
                              }}>
                                <thead>
                                  <tr style={{ background: "#f8fafc" }}>
                                    {["Aşama", "Belge türü", "Yüklenme tarihi", "Ek bilgi", "İşlem"].map(label => (
                                      <th key={label} style={{
                                        padding: "12px",
                                        fontSize: "12px",
                                        color: "#475569",
                                        borderBottom: "1px solid #e2e8f0"
                                      }}>{label}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {group.map(document => (
                                    <tr key={document.id}>
                                      <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>
                                        {document.stage || "-"}
                                      </td>
                                      <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4", fontWeight: 700 }}>
                                        {document.evidence_type || "-"}
                                      </td>
                                      <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4", whiteSpace: "nowrap" }}>
                                        {document.uploaded_at ? new Date(document.uploaded_at).toLocaleString("tr-TR") : "-"}
                                      </td>
                                      <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>
                                        {document.invoice_amount != null
                                          ? `${document.invoice_amount} ${document.invoice_currency || ""}`
                                          : "-"}
                                      </td>
                                      <td style={{ padding: "13px 12px", borderBottom: "1px solid #edf0f4" }}>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setDocumentReviewReason("");
                                            setDocumentReviewError("");
                                            openTrackingEvidence(document);
                                          }}
                                          style={{
                                            background: "#d9a441",
                                            color: "#1f2937",
                                            border: 0,
                                            borderRadius: "7px",
                                            padding: "9px 13px",
                                            fontWeight: 700,
                                            cursor: "pointer",
                                            whiteSpace: "nowrap"
                                          }}
                                        >
                                          Evrakı incele
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        );
                      })
                    )}

                    {selectedEvidence && (
                      <div
                        onClick={() => {
                          if (documentReviewSaving) return;
                          setSelectedEvidence(null);
                          setEvidencePreviewUrl("");
                          setDocumentReviewReason("");
                          setDocumentReviewError("");
                        }}
                        style={{
                          position: "fixed",
                          inset: 0,
                          zIndex: 3000,
                          background: "rgba(8, 15, 28, 0.96)",
                          display: "flex",
                          flexDirection: "column",
                          padding: "16px",
                          boxSizing: "border-box"
                        }}
                      >
                        <div
                          onClick={event => event.stopPropagation()}
                          style={{
                            width: "100%",
                            height: "100%",
                            minHeight: 0,
                            display: "flex",
                            flexDirection: "column",
                            gap: "12px",
                            color: "#fff"
                          }}
                        >
                          <div style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            flexWrap: "wrap",
                            gap: "12px",
                            borderBottom: "1px solid #334155",
                            paddingBottom: "12px"
                          }}>
                            <div>
                              <strong style={{ fontSize: "17px" }}>
                                {selectedEvidence.load_number} · {selectedEvidence.evidence_type}
                              </strong>
                              <div style={{ color: "#cbd5e1", fontSize: "12px", marginTop: "4px" }}>
                                {selectedEvidence.vehicle_plate} · {selectedEvidence.company_name} · {selectedEvidence.driver_name}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={documentReviewSaving}
                              onClick={() => {
                                setSelectedEvidence(null);
                                setEvidencePreviewUrl("");
                                setDocumentReviewReason("");
                                setDocumentReviewError("");
                              }}
                              style={{
                                background: "#475569",
                                color: "#fff",
                                border: 0,
                                borderRadius: "7px",
                                padding: "10px 16px",
                                cursor: "pointer"
                              }}
                            >
                              Kapat
                            </button>
                          </div>

                          <div style={{
                            flex: 1,
                            minHeight: "180px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            overflow: "hidden",
                            background: "#0f172a",
                            borderRadius: "8px"
                          }}>
                            {evidencePreviewLoading ? (
                              <p>Evrak güvenli şekilde açılıyor...</p>
                            ) : evidencePreviewError ? (
                              <p style={{ color: "#fca5a5" }}>{evidencePreviewError}</p>
                            ) : evidencePreviewUrl ? (
                              /\.(png|jpe?g|gif|webp|bmp)$/i.test(selectedEvidence.file_path) ? (
                                <div style={{
                                  width: "100%",
                                  height: "100%",
                                  overflow: "auto",
                                  display: "grid",
                                  placeItems: "center"
                                }}>
                                  <img
                                    src={evidencePreviewUrl}
                                    alt="Yük evrakı"
                                    style={{
                                      maxWidth: "100%",
                                      maxHeight: "100%",
                                      objectFit: "contain"
                                    }}
                                  />
                                </div>
                              ) : /\.pdf$/i.test(selectedEvidence.file_path) ? (
                                <iframe
                                  title="Yük evrakı PDF"
                                  src={evidencePreviewUrl}
                                  style={{
                                    width: "100%",
                                    height: "100%",
                                    border: 0,
                                    background: "#fff"
                                  }}
                                />
                              ) : (
                                <a
                                  href={evidencePreviewUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ color: "#93c5fd" }}
                                >
                                  Dosyayı yeni sekmede aç / indir
                                </a>
                              )
                            ) : null}
                          </div>

                          <div style={{
                            display: "grid",
                            gridTemplateColumns: "minmax(220px, 1fr) auto auto",
                            gap: "10px",
                            alignItems: "end"
                          }}>
                            <div>
                              <label style={{
                                display: "block",
                                fontSize: "12px",
                                color: "#cbd5e1",
                                marginBottom: "6px"
                              }}>
                                Ret gerekçesi (ret için zorunlu)
                              </label>
                              <textarea
                                value={documentReviewReason}
                                onChange={event => setDocumentReviewReason(event.target.value)}
                                placeholder="Eksik veya hatalı belge açıklaması..."
                                rows={2}
                                disabled={documentReviewSaving}
                                style={{
                                  width: "100%",
                                  boxSizing: "border-box",
                                  resize: "vertical",
                                  borderRadius: "7px",
                                  border: "1px solid #475569",
                                  background: "#1e293b",
                                  color: "#fff",
                                  padding: "10px"
                                }}
                              />
                            </div>
                            <button
                              type="button"
                              disabled={documentReviewSaving || evidencePreviewLoading || !evidencePreviewUrl}
                              onClick={() => reviewLoadEvidence(selectedEvidence.id, "rejected")}
                              style={{
                                background: "#b42318",
                                color: "#fff",
                                border: 0,
                                borderRadius: "7px",
                                padding: "12px 18px",
                                fontWeight: 700,
                                cursor: "pointer",
                                opacity: documentReviewSaving || evidencePreviewLoading || !evidencePreviewUrl ? 0.55 : 1
                              }}
                            >
                              {documentReviewSaving ? "Kaydediliyor..." : "Reddet"}
                            </button>
                            <button
                              type="button"
                              disabled={documentReviewSaving || evidencePreviewLoading || !evidencePreviewUrl}
                              onClick={() => reviewLoadEvidence(selectedEvidence.id, "approved")}
                              style={{
                                background: "#15803d",
                                color: "#fff",
                                border: 0,
                                borderRadius: "7px",
                                padding: "12px 18px",
                                fontWeight: 700,
                                cursor: "pointer",
                                opacity: documentReviewSaving || evidencePreviewLoading || !evidencePreviewUrl ? 0.55 : 1
                              }}
                            >
                              {documentReviewSaving ? "Kaydediliyor..." : "Onayla"}
                            </button>
                          </div>

                          {documentReviewError && (
                            <p style={{ color: "#fca5a5", margin: 0, fontSize: "13px" }}>
                              {documentReviewError}
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activePage === "Ödemeler" && !resourcesLoading && !resourcesError && (
                  <div style={{
                    background: "#fff",
                    border: "1px solid #e2e8f0",
                    borderRadius: "12px",
                    overflowX: "auto",
                    boxShadow: "0 2px 8px rgba(15,23,42,0.04)"
                  }}>
                    <div style={{
                      padding: "16px 18px",
                      background: "#f8fafc",
                      borderBottom: "1px solid #e2e8f0"
                    }}>
                      <h3 style={{ margin: 0 }}>Ödeme Kayıtları ({payments.length})</h3>
                    </div>

                    {payments.length === 0 ? (
                      <p style={{ padding: "16px" }}>Ödeme kaydı bulunmuyor.</p>
                    ) : (
                      <table style={{
                        width: "100%",
                        minWidth: "850px",
                        borderCollapse: "collapse",
                        textAlign: "left"
                      }}>
                        <thead>
                          <tr style={{ background: "#f1f5f9" }}>
                            {["Yük numarası", "Firma", "Ödeme türü", "Ödeme tutarı", "Durum", "Vade tarihi", "Ödeme tarihi"].map(label => (
                              <th key={label} style={{
                                padding: "13px 12px",
                                fontSize: "12px",
                                color: "#475569",
                                whiteSpace: "nowrap",
                                borderBottom: "1px solid #e2e8f0"
                              }}>{label}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {payments.map((payment, index) => (
                            <tr key={payment.id} style={{
                              background: index % 2 === 0 ? "#fff" : "#f8fafc"
                            }}>
                              <td style={{
                                padding: "14px 12px",
                                fontWeight: 700,
                                borderBottom: "1px solid #edf0f4"
                              }}>{payment.load_number || "-"}</td>
                              <td style={{
                                padding: "14px 12px",
                                borderBottom: "1px solid #edf0f4"
                              }}>{payment.company_name || "-"}</td>
                              <td style={{
                                padding: "14px 12px",
                                borderBottom: "1px solid #edf0f4"
                              }}>{payment.payment_type === "quickpay" ? "QuickPay" : "Standart"}</td>
                              <td style={{
                                padding: "14px 12px",
                                borderBottom: "1px solid #edf0f4",
                                fontWeight: 600,
                                whiteSpace: "nowrap"
                              }}>
                                {payment.amount ?? "-"} {payment.currency || ""}
                              </td>
                              <td style={{
                                padding: "14px 12px",
                                borderBottom: "1px solid #edf0f4"
                              }}>
                                <span style={{
                                  display: "inline-block",
                                  padding: "6px 10px",
                                  borderRadius: "20px",
                                  background: payment.paid ? "#dcfce7" : "#fff7ed",
                                  color: payment.paid ? "#15803d" : "#b45309",
                                  fontSize: "12px",
                                  fontWeight: 700
                                }}>
                                  {payment.paid ? "Ödendi" : "Bekliyor"}
                                </span>
                              </td>
                              <td style={{
                                padding: "14px 12px",
                                borderBottom: "1px solid #edf0f4",
                                whiteSpace: "nowrap",
                                color: "#64748b"
                              }}>
                                {payment.due_at
                                  ? new Date(payment.due_at).toLocaleDateString("tr-TR")
                                  : "-"}
                              </td>
                              <td style={{
                                padding: "14px 12px",
                                borderBottom: "1px solid #edf0f4",
                                whiteSpace: "nowrap",
                                color: "#64748b"
                              }}>
                                {payment.paid_at
                                  ? new Date(payment.paid_at).toLocaleString("tr-TR")
                                  : "-"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </div>
            )}

            {!["Taşıyıcı Başvuruları", "Sürücüler", "Araçlar", "Araç Takip", "Belgeler", "Ödemeler", "Taşıyıcı Firmalar", "Ayarlar"].includes(activePage) && (
              <p>Bu bölümün işlevleri sonraki geliştirme aşamasında eklenecek.</p>
            )}
          </section>
        )}
      </main>
    </div>
  );
}


class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("Lunaris panel render hatası:", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{
          padding: "30px",
          margin: "30px",
          background: "#fff1f0",
          color: "#991b1b",
          border: "1px solid #fca5a5",
          borderRadius: "12px",
          fontFamily: "Arial, sans-serif",
          overflowWrap: "anywhere"
        }}>
          <h2>Panel açılırken hata oluştu</h2>
          <pre style={{ whiteSpace: "pre-wrap" }}>
            {this.state.error.stack || this.state.error.message || String(this.state.error)}
          </pre>
          <p>Bu hata mesajını bana gönder.</p>
        </div>
      );
    }

    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
