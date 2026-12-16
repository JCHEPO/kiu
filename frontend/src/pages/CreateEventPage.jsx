import React, { useState, useEffect, useContext, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { comunasActivas } from "../config/regiones";
import { esLinkDeMaps } from "../utils/maps";
import { TIPOS_ACTIVOS, DEPORTES_ACTIVOS, FORMATOS, TIPO_CANCHA, CON_PELOTA, JUEGOS, JUEGO_OTRO, JUEGOS_MIN, JUEGOS_MAX, LUGARES_JUEGOS } from "../config/actividades";

import { API_URL } from "../config/api";

export default function CreateEventPage() {
  const { auth, fetchWithAuth } = useContext(AuthContext);
  const navigate = useNavigate();
  // El admin además puede crear "Evento" (talleres, catas, cursos), incluidos los promocionados
  const esAdmin = auth?.user?.rol === "admin";
  const tiposVisibles = esAdmin && !TIPOS_ACTIVOS.includes("Evento") ? [...TIPOS_ACTIVOS, "Evento"] : TIPOS_ACTIVOS;
  // Evento promocionado: el local paga a Kiu por cada persona que llega (solo admin)
  const [promo, setPromo] = useState({ activo: true, tarifa: "", detalle: "" });

  // Mapa de opciones de personas por deporte (ver config/actividades.js)
  const personasOptions = FORMATOS;

  // Opciones para Juegos de mesa (ver config/actividades.js)
  const socialOptions = JUEGOS;
  // Juegos de mesa: categoría del lugar elegida (cafetería, biblioteca o plaza = aire libre)
  const [lugarCategoria, setLugarCategoria] = useState("");
  // Estado equivalente a tu script JS
  const [eventData, setEventData] = useState({
    tipo: "",
    eventoDescripcion: "", // Descripción del evento (máx 3 palabras)
    deporte: "",
    personas: "",
    customCount: "", // Para contador personalizado (Partido)
    minCount: "",    // Rango mínimo (Evento/Juegos)
    maxCount: "",    // Rango máximo (Evento/Juegos)
    cartasTipo: "", // (ya no se usa: antes era el sub-tipo de "Cartas")
    otroJuego: "",  // Cuál TCG, cuando deporte === "Otro TCG" en Juegos (máx 10 palabras)
    restriccionGenero: "", // "Solo hombres", "Solo mujeres", "Mixto"
    lugar: "",
    lugarOption: "",
    lugarComuna: "",   // solo para "Otro lugar"
    lugarMapsUrl: "",  // solo para "Otro lugar" (opcional)
    dateOption: "", // "hoy", "mañana", "otra"
    rawDate: "", // yyyy-mm-dd (input type="date")
    displayDate: "02 de Febrero",
    hora: "18:00", // HH:mm
    costoLabel: "Gratis",
    costoNumber: 0,
    gratis: true
  });
  const [step, setStep] = useState(1);
  const [createdEventId, setCreatedEventId] = useState(null);
  const [lugares, setLugares] = useState([]);
  const [lugaresLoading, setLugaresLoading] = useState(false);

  useEffect(() => {
    if (!eventData.restriccionGenero) return;
    const fetchLugares = async () => {
      setLugaresLoading(true);
      try {
        const cat = eventData.tipo === "Partido de futbol"
          ? "cancha"
          : eventData.tipo === "Juegos de mesa"
          ? LUGARES_JUEGOS.map(l => l.categoria).join(",")
          : "bar,cafetería,tienda,biblioteca,plaza";
        const res = await fetch(`${API_URL}/api/canchas?categoria=${encodeURIComponent(cat)}`);
        const data = await res.json();
        setLugares(data);
      } catch (err) {
        console.error("Error fetching lugares:", err);
        setLugares([]);
      } finally {
        setLugaresLoading(false);
      }
    };
    fetchLugares();
  }, [eventData.tipo, eventData.restriccionGenero]);

  const dateInputRef = useRef(null);
  const timeInputRef = useRef(null);
  const isMobile = typeof window !== "undefined" && window.innerWidth < 600;

  // Helpers derivados
  const titleText = (() => {
    if (!eventData.tipo) return "¿Qué hacemos?";

    if (eventData.tipo === "Partido de futbol") {
      if (!eventData.deporte) return eventData.tipo;
      return `Partido de ${eventData.deporte}`;
    }

    if (eventData.tipo === "Juegos de mesa") {
      if (!eventData.deporte) return "Juegos de mesa";
      if (eventData.deporte === JUEGO_OTRO) return eventData.otroJuego.trim() || "Otro TCG";
      return eventData.deporte;
    }

    // For "Evento", show the description
    if (eventData.tipo === "Evento") {
      return eventData.eventoDescripcion || "Evento";
    }

    return eventData.tipo;
  })();

  // Texto de personas para mostrar en línea separada
  const personasText = (() => {
    if (eventData.tipo === "Juegos de mesa" || eventData.tipo === "Evento") {
      if (eventData.maxCount) {
        return eventData.minCount
          ? `${eventData.minCount}–${eventData.maxCount} personas`
          : `${eventData.maxCount} personas`;
      }
      return "";
    }
    if (eventData.customCount) {
      return `${eventData.customCount} personas`;
    }
    return eventData.personas || "";
  })();

  // Calcular maxParticipants basado en el formato
  const maxParticipants = (() => {
    if ((eventData.tipo === "Juegos de mesa" || eventData.tipo === "Evento") && parseInt(eventData.maxCount) > 0) {
      return parseInt(eventData.maxCount);
    }
    // Si hay un contador personalizado, usarlo
    if (eventData.customCount && parseInt(eventData.customCount) > 0) {
      return parseInt(eventData.customCount);
    }

    if (!eventData.personas) return 10;

    // Extraer números del formato (ej: "5vs5" -> [5, 5])
    const match = eventData.personas.match(/(\d+)vs(\d+)/);
    if (match) {
      const num1 = parseInt(match[1]);
      const num2 = parseInt(match[2]);
      return num1 + num2;
    }

    return 10; // fallback
  })();

  // Calcular saturación basada en el progreso (más granular)
  const getSaturation = () => {
    const minSaturation = 0.2;
    const maxSaturation = 1;

    // Contar cuántos campos están completos para tener progreso más granular
    let completedFields = 0;
    let totalFields = 7; // tipo, deporte/juego, personas, restriccionGenero, lugar, fecha, costo

    if (eventData.tipo) completedFields++;
    if (eventData.deporte || eventData.tipo === "Evento") completedFields++;
    if (eventData.personas || eventData.customCount || eventData.maxCount) completedFields++;
    if (eventData.restriccionGenero) completedFields++;
    if (eventData.lugar) completedFields++;
    if (eventData.dateOption && eventData.hora) completedFields++;
    if (eventData.gratis || eventData.costoNumber > 0) completedFields++;

    const progress = completedFields / totalFields;
    return minSaturation + (maxSaturation - minSaturation) * progress;
  };

  // Gradiente y color según el tipo de evento
  const getCardGradient = () => {
    if (eventData.tipo === "Partido de futbol") {
      return "linear-gradient(90deg, #a9ff68, #FF8989)"; // GRADIENTE MINT BLUSH
    }
    if (eventData.tipo === "Evento") {
      return "linear-gradient(90deg, #145277, #83D0CB)"; // gradient formal
    }
    if (eventData.tipo === "Juegos de mesa") {
      return "linear-gradient(90deg, #84FFC9, #AAB2FF, #ECA0FF)"; // gradient juegos de mesa
    }
    // Default gris para cuando no hay selección
    return "linear-gradient(90deg, #e0e0e0, #f5f5f5)";
  };

  // Handlers para los botones tipo / personas / lugar
  const handleOptionClick = (field, value) => {
    if (["tipo", "deporte", "personas", "restriccionGenero"].includes(field)) setLugarCategoria("");
    setEventData((prev) => {
      let next = { ...prev };
      if (field === "tipo") {
        next.tipo = value;
        // si se cambia el tipo, reseteamos todo lo posterior
        if (value !== "Partido de futbol" && value !== "Juegos de mesa") {
          next.deporte = "";
        }
        if (value === "Juegos de mesa") {
          next.deporte = ""; // Para Social usaremos deporte para guardar el juego
        }
        next.personas = "";
        next.customCount = "";
        next.minCount = "";
        next.maxCount = "";
        next.cartasTipo = "";
        next.otroJuego = "";
        next.restriccionGenero = "";
        next.lugar = "";
        next.lugarOption = "";
        next.dateOption = "";
        next.rawDate = "";
        next.displayDate = "02 de Febrero";
        // Para tipo Evento, también resetear descripción
        if (value === "Evento") {
          next.eventoDescripcion = "";
        }
      }
      if (field === "deporte") {
        next.deporte = value;
        // Resetear todo lo posterior cuando cambia el deporte
        next.cartasTipo = "";
        next.otroJuego = "";
        next.personas = "";
        next.customCount = "";
        next.minCount = "";
        next.maxCount = "";
        next.restriccionGenero = "";
        next.lugar = "";
        next.lugarOption = "";
        next.dateOption = "";
        next.rawDate = "";
        next.displayDate = "02 de Febrero";
      }
      if (field === "cartasTipo") {
        next.cartasTipo = value;
        // Resetear todo lo posterior cuando cambia tipo de cartas
        next.personas = "";
        next.customCount = "";
        next.minCount = "";
        next.maxCount = "";
        next.restriccionGenero = "";
        next.lugar = "";
        next.lugarOption = "";
        next.dateOption = "";
        next.rawDate = "";
        next.displayDate = "02 de Febrero";
      }
      if (field === "personas") {
        next.personas = value;
        // Si selecciona una opción predefinida, limpiar el contador personalizado
        if (value !== "custom") {
          next.customCount = "";
        }
        // Resetear restriccion genero, lugar y fecha cuando cambia personas
        next.restriccionGenero = "";
        next.lugar = "";
        next.lugarOption = "";
        next.dateOption = "";
        next.rawDate = "";
        next.displayDate = "02 de Febrero";
      }
      if (field === "restriccionGenero") {
        next.restriccionGenero = value;
        // Resetear lugar y fecha cuando cambia restriccion
        next.lugar = "";
        next.lugarOption = "";
        next.dateOption = "";
        next.rawDate = "";
        next.displayDate = "02 de Febrero";
      }
      if (field === "lugar") {
        next.lugarOption = value;
        next.lugar = value === "Otro" ? "" : value;
        // Resetear fecha cuando cambia lugar
        next.dateOption = "";
        next.rawDate = "";
        next.displayDate = "02 de Febrero";

        // Actualizar costoLabel según el tipo de lugar
        const lugarObj = lugares.find(l => l.nombre === value);
        const isBarOrCafe = lugarObj
          ? (lugarObj.categoria === "bar" || lugarObj.categoria === "cafetería")
          : (value === "Bar" || value === "Cafetería");
        if (next.gratis) {
          next.costoLabel = isBarOrCafe ? "Sin consumo mínimo" : "Gratis";
        } else if (next.costoNumber) {
          next.costoLabel = isBarOrCafe
            ? `Consumo mínimo $${next.costoNumber}`
            : `$${next.costoNumber} por persona`;
        } else {
          next.costoLabel = isBarOrCafe ? "Consumo mínimo pendiente" : "Valor pendiente";
        }
      }
      return next;
    });

    if (field === "tipo") {
      setStep(2);
    }
    if (field === "deporte") {
      // Si selecciona "Otro TCG", no avanzar aún: falta escribir cuál
      if (value !== JUEGO_OTRO) {
        setStep(2);
      }
    }
    if (field === "cartasTipo") {
      setStep(2); // Ahora sí avanzar a personas
    }
    if (field === "eventoDescripcion") {
      // Para tipo Evento, avanzar a personas después de descripción
      if (value && value.trim()) {
        setStep(3);
      }
    }
    if (field === "personas") {
      setStep(3);
    }
    if (field === "restriccionGenero") {
      setStep(4);
    }
    if (field === "lugar") {
      setStep(5);
    }
  };

  // Handler para tabs de fecha (Hoy, Mañana, Otra)
  const handleDateOptionClick = (option) => {
    const meses = [
      "Enero",
      "Febrero",
      "Marzo",
      "Abril",
      "Mayo",
      "Junio",
      "Julio",
      "Agosto",
      "Septiembre",
      "Octubre",
      "Noviembre",
      "Diciembre"
    ];

    let selectedDate;
    if (option === "hoy") {
      selectedDate = new Date();
    } else if (option === "mañana") {
      selectedDate = new Date();
      selectedDate.setDate(selectedDate.getDate() + 1);
    } else {
      // "otra fecha" - dejar vacío para que el usuario seleccione
      setEventData((prev) => ({
        ...prev,
        dateOption: option,
        rawDate: "",
        displayDate: "02 de Febrero"
      }));
      if (eventData.hora) {
        setStep((prev) => Math.max(prev, 6));
      }
      // Open date picker automatically after a short delay for DOM to render
      setTimeout(() => {
        if (dateInputRef.current && dateInputRef.current.showPicker) {
          dateInputRef.current.showPicker();
        }
      }, 100);
      return;
    }

    const year = selectedDate.getFullYear();
    const month = String(selectedDate.getMonth() + 1).padStart(2, "0");
    const day = String(selectedDate.getDate()).padStart(2, "0");
    const rawDate = `${year}-${month}-${day}`;

    const dia = selectedDate.getDate();
    const mes = meses[selectedDate.getMonth()];
    const displayDate = `${dia} de ${mes}`;

    setEventData((prev) => ({
      ...prev,
      dateOption: option,
      rawDate,
      displayDate
    }));

    if (eventData.hora) {
      setStep((prev) => Math.max(prev, 6));
    }
  };

  // Handler fecha (type="date") - solo para "otra"
  const handleDateChange = (value) => {
    if (!value) {
      setEventData((prev) => ({
        ...prev,
        rawDate: "",
        displayDate: "02 de Febrero"
      }));
      return;
    }
    const date = new Date(value + "T00:00:00");
    const meses = [
      "Enero",
      "Febrero",
      "Marzo",
      "Abril",
      "Mayo",
      "Junio",
      "Julio",
      "Agosto",
      "Septiembre",
      "Octubre",
      "Noviembre",
      "Diciembre"
    ];
    const dia = date.getDate();
    const mes = meses[date.getMonth()];
    setEventData((prev) => {
      const updated = {
        ...prev,
        rawDate: value,
        displayDate: `${dia} de ${mes}`
      };
      return updated;
    });
    if (value && eventData.hora) {
      setStep((prev) => Math.max(prev, 6));
    }
  };

  // Handler hora
  const handleTimeChange = (value) => {
    setEventData((prev) => {
      const updated = {
        ...prev,
        hora: value || "18:00"
      };
      return updated;
    });
    if (eventData.rawDate && value) {
      setStep((prev) => Math.max(prev, 6));
    }
  };

  // En un taller promocionado el valor es el precio del taller (no un consumo mínimo)
  const esPromoActivo = esAdmin && eventData.tipo === "Evento" && promo.activo;
  const textoValor = (n) => `$${Number(n).toLocaleString("es-CL")} ${esPromoActivo ? "· se paga en el local" : "por persona"}`;

  // Gratis / no gratis
  const handleGratisChange = (isFree) => {
    setEventData((prev) => {
      const lugarObj = lugares.find(l => l.nombre === prev.lugarOption);
      const isBarOrCafe = !esPromoActivo && (lugarObj ? (lugarObj.categoria === "bar" || lugarObj.categoria === "cafetería") : (prev.lugarOption === "Bar" || prev.lugarOption === "Cafetería"));
      return {
        ...prev,
        gratis: isFree,
        costoLabel: isFree
          ? (isBarOrCafe ? "Sin consumo mínimo" : "Gratis")
          : prev.costoNumber
          ? (isBarOrCafe ? `Consumo mínimo $${prev.costoNumber}` : textoValor(prev.costoNumber))
          : (isBarOrCafe ? "Consumo mínimo pendiente" : "Valor pendiente")
      };
    });
  };

  const handleCostoInput = (value) => {
    const num = Number(value || 0);
    setEventData((prev) => {
      const lugarObj = lugares.find(l => l.nombre === prev.lugarOption);
      const isBarOrCafe = !esPromoActivo && (lugarObj ? (lugarObj.categoria === "bar" || lugarObj.categoria === "cafetería") : (prev.lugarOption === "Bar" || prev.lugarOption === "Cafetería"));
      return {
        ...prev,
        costoNumber: num,
        costoLabel:
          !prev.gratis && num
            ? (isBarOrCafe ? `Consumo mínimo $${num}` : textoValor(num))
            : !prev.gratis
            ? (isBarOrCafe ? "Consumo mínimo pendiente" : "Valor pendiente")
            : (isBarOrCafe ? "Sin consumo mínimo" : "Gratis")
      };
    });
  };

  // Handler para contador personalizado
  const handleCustomCountInput = (value) => {
    const num = value ? parseInt(value) : "";
    setEventData((prev) => ({
      ...prev,
      customCount: num,
      personas: num ? "custom" : "",
      restriccionGenero: ""
    }));
    if (num && num > 0) {
      setStep((prev) => Math.max(prev, 3));
    }
  };

  // Handler para rango de personas (Evento/Juegos)
  const handleRangeCountInput = (field, value) => {
    const num = value ? parseInt(value) : "";
    setEventData(prev => {
      const next = { ...prev, [field]: num, restriccionGenero: "", lugar: "", lugarOption: "", dateOption: "", rawDate: "", displayDate: "02 de Febrero" };
      return next;
    });
    const min = field === "minCount" ? num : eventData.minCount;
    const max = field === "maxCount" ? num : eventData.maxCount;
    if (max && max > 0 && (!min || min <= max)) {
      setStep(prev => Math.max(prev, 3));
    }
  };

  // Juegos de mesa: máximo y mínimo de la mesa (entre JUEGOS_MIN y JUEGOS_MAX)
  const elegirPersonasJuego = (campo, n) => {
    const max = campo === "maxCount" ? n : parseInt(eventData.maxCount);
    let min = campo === "minCount" ? n : parseInt(eventData.minCount) || JUEGOS_MIN;
    if (min > max) min = max;
    setLugarCategoria("");
    setEventData(prev => ({ ...prev, maxCount: max, minCount: min, restriccionGenero: "", lugar: "", lugarOption: "", dateOption: "", rawDate: "", displayDate: "02 de Febrero" }));
    setStep(prev => Math.max(prev, 3));
  };

  // Handler para "Otro TCG" en Juegos de mesa (máx 10 palabras)
  const handleOtroJuegoChange = (value) => {
    const words = value.trim().split(/\s+/).filter(Boolean);
    if (words.length > 10) return;
    setEventData(prev => ({ ...prev, otroJuego: value }));
    if (value.trim()) setStep(prev => Math.max(prev, 2));
  };

  // Handler para descripción del evento (máx 3 palabras)
  const handleEventoDescripcionChange = (value) => {
    setEventData((prev) => ({
      ...prev,
      eventoDescripcion: value
    }));
  };

  // "Otro lugar": un sitio que no está en la lista de lugares cargados por el admin
  const elegirOtroLugar = () => {
    setEventData((prev) => ({
      ...prev,
      lugarOption: "Otro",
      lugar: "",
      dateOption: "",
      rawDate: "",
      displayDate: "02 de Febrero",
      costoLabel: prev.gratis ? "Gratis" : (prev.costoNumber ? `$${prev.costoNumber} por persona` : "Valor pendiente")
    }));
  };

  const actualizarOtroLugar = (cambios) => {
    const next = { ...eventData, ...cambios };
    setEventData((prev) => ({ ...prev, ...cambios }));
    // Se avanza a la fecha cuando hay nombre y comuna
    if (next.lugar.trim() && next.lugarComuna) setStep((s) => Math.max(s, 5));
  };

  // Canchas que sirven para el deporte elegido (las "multiuso" y las sin tipo sirven para todos)
  const tipoCancha = TIPO_CANCHA[eventData.deporte];
  const canchasDelDeporte = !tipoCancha
    ? lugares
    : lugares.filter(l => !l.tipo?.length || l.tipo.includes(tipoCancha) || l.tipo.includes("multiuso"));

  // Enviar al backend
  const handleSubmit = async (e) => {
    e.preventDefault();

    // Construir título y payload para tu API
    const title = titleText;

    // Determinar categoría basada en el tipo de evento
    let category = "Evento"; // default
    if (eventData.tipo === "Partido de futbol") {
      category = "Partido";
    } else if (eventData.tipo === "Juegos de mesa") {
      category = "Social"; // Mantener "Social" como categoría en BD
    }

    if (eventData.tipo === "Juegos de mesa") {
      const max = parseInt(eventData.maxCount), min = parseInt(eventData.minCount) || JUEGOS_MIN;
      if (!(max >= JUEGOS_MIN && max <= JUEGOS_MAX) || min < JUEGOS_MIN || min > max) {
        alert(`Los juegos de mesa son de ${JUEGOS_MIN} a ${JUEGOS_MAX} personas`);
        return;
      }
    }

    // Validate range for Evento/Juegos
    if ((eventData.tipo === "Juegos de mesa" || eventData.tipo === "Evento") && eventData.minCount && eventData.maxCount) {
      if (parseInt(eventData.minCount) > parseInt(eventData.maxCount)) {
        alert("El mínimo de personas no puede ser mayor que el máximo");
        return;
      }
    }

    const subcategory = eventData.personas === "custom"
      ? eventData.customCount.toString()
      : (eventData.maxCount ? (eventData.minCount ? `${eventData.minCount}-${eventData.maxCount}` : eventData.maxCount.toString()) : eventData.personas || "");

    const esOtroLugar = eventData.lugarOption === "Otro";
    if (esOtroLugar) {
      if (!eventData.lugar.trim()) { alert("Escribe el nombre del lugar"); return; }
      if (!eventData.lugarComuna) { alert("Elige la comuna del lugar"); return; }
      if (eventData.lugarMapsUrl && !esLinkDeMaps(eventData.lugarMapsUrl)) {
        alert("El link del lugar tiene que ser de Google Maps (empieza con https://maps.app.goo.gl/ o https://www.google.com/maps/)");
        return;
      }
    }

    // Convertir fecha+hora a ISO para Mongo (Date)
    let dateIso;
    try {
      if (!eventData.rawDate || !eventData.hora) {
        throw new Error("Fecha u hora faltante");
      }
      const isoString = `${eventData.rawDate}T${eventData.hora}:00`;
      const dateObj = new Date(isoString);
      if (isNaN(dateObj.getTime())) throw new Error("Fecha inválida");
      dateIso = dateObj.toISOString();
    } catch {
      alert("Fecha u hora inválida.");
      return;
    }

    // Auto-add pelota item for ball sports
    const needsBall = eventData.tipo === "Partido de futbol" && CON_PELOTA.includes(eventData.deporte);

    // Partidos: mínimo para jugar (por defecto, el formato completo). Sirve para avisar "confirmado"
    // y para la meta de eventos que llegan al mínimo.
    const esPartido = eventData.tipo === "Partido de futbol";
    const minimoPartido = esPartido ? (parseInt(eventData.minCount) || maxParticipants) : undefined;
    if (esPartido && (minimoPartido < 2 || minimoPartido > maxParticipants)) {
      alert(`El mínimo para jugar tiene que estar entre 2 y ${maxParticipants}`);
      return;
    }
    const lugarElegido = esOtroLugar ? null : lugares.find(l => l.nombre === eventData.lugarOption);

    const esPromo = esAdmin && eventData.tipo === "Evento" && promo.activo;
    let tarifaKiu = 0;
    if (esPromo) {
      if (!lugarElegido) { alert("Un evento promocionado tiene que ser en un local del catálogo (admin → Lugares), no en \"Otro lugar\"."); return; }
      tarifaKiu = promo.tarifa === "" ? 0 : Number(promo.tarifa);
      if (!Number.isInteger(tarifaKiu) || tarifaKiu < 0 || tarifaKiu > 100000) { alert("La tarifa por persona tiene que ser un número entero entre 0 y 100.000"); return; }
    }

    const payload = {
      title,
      description: (esPromo && promo.detalle.trim()) ? promo.detalle.trim().slice(0, 500) : (eventData.eventoDescripcion || ""),
      category,
      subcategory,
      tags: [],
      invitees: [],
      mode: "direct",
      minParticipants: esPartido ? minimoPartido : (eventData.minCount ? parseInt(eventData.minCount) : undefined),
      maxParticipants,
      restriccionGenero: eventData.restriccionGenero || "Mixto",
      date: dateIso,
      time: eventData.hora,
      location: eventData.lugar.trim(),
      mapsUrl: esOtroLugar ? eventData.lugarMapsUrl : "",
      cost: eventData.gratis ? 0 : eventData.costoNumber || 0,
      // La comuna sale del lugar elegido (los lugares cargados por el admin siempre la tienen);
      // sin esto el filtro "Dónde" del inicio no encuentra el evento.
      comuna: esOtroLugar ? eventData.lugarComuna : (lugarElegido?.comuna || ""),
      // Lugar del catálogo: el backend guarda si es gratuito o reservable (afecta los strikes)
      canchaId: lugarElegido?._id,
      items: needsBall ? [{ name: "Pelota" }] : [],
      ...(esPromo ? { promocionado: true, tarifaKiu } : {})
    };

    try {
      const res = await fetchWithAuth(`${API_URL}/api/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (res.ok) {
        setCreatedEventId(data._id);
      } else {
        alert(
          data.details
            ? `${data.error || "Error al crear evento"}: ${data.details}`
            : data.error || "Error al crear evento"
        );
      }
    } catch (err) {
      console.error(err);
      alert("Error al crear evento");
    }
  };

  // Estilos traducidos de tu CSS a objetos JS
  const styles = {
    bodyBg: {
      backgroundImage: "url('/assets/distorted-grid-line-png-pattern.jpg')",
      backgroundSize: "cover",
      backgroundPosition: "center",
      backgroundAttachment: "fixed",
      backgroundColor: "#e8e8e8",
      minHeight: "100vh",
      padding: isMobile ? "10px" : "20px",
      display: "flex",
      justifyContent: "center",
      alignItems: "flex-start"
    },
    container: {
      maxWidth: "600px",
      width: "100%",
      margin: "0 auto"
    },
    eventCard: {
      background:
        "linear-gradient(135deg, #d4b5d4 0%, #c8a8d8 50%, #b8c8e8 100%)",
      borderRadius: isMobile ? "14px" : "20px",
      padding: isMobile ? "18px" : "30px",
      marginBottom: isMobile ? "20px" : "30px",
      border: "3px solid #333",
      position: "sticky",
      top: isMobile ? "10px" : "20px",
      zIndex: 10,
      minHeight: isMobile ? "220px" : "350px",
      maxHeight: isMobile ? "260px" : "350px",
      display: "flex",
      flexDirection: "column",
      justifyContent: "space-between"
    },
    eventTitle: {
      fontSize: isMobile ? "40px" : "80px",
      fontWeight: 900,
      lineHeight: 1,
      marginBottom: isMobile ? "30px" : "80px",
      marginTop: "5px",
      fontFamily:
        '"Bricolage Grotesque", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    },
    rating: {
      position: "absolute",
      top: isMobile ? "18px" : "30px",
      right: isMobile ? "18px" : "30px",
      fontSize: isMobile ? "20px" : "32px",
      fontWeight: "bold"
    },
    eventDetails: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "flex-start"
    },
    eventLocation: {
      fontSize: isMobile ? "12px" : "16px",
      fontWeight: "bold",
      lineHeight: 1.4,
      fontFamily:
        '"Bricolage Grotesque", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    },
    eventDate: {
      textAlign: "right",
      fontSize: isMobile ? "12px" : "16px",
      fontWeight: "bold",
      lineHeight: 1.4,
      fontFamily:
        '"Bricolage Grotesque", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    },
    questionsSection: {
      background: "rgba(255, 255, 255, 0.5)",
      padding: isMobile ? "15px" : "30px",
      borderRadius: "15px",
      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive'
    },
    questionGroup: {
      marginBottom: "35px",
      transition: "all 0.4s ease-in-out"
    },
    questionTitle: {
      fontSize: "24px",
      fontWeight: "bold",
      textAlign: "center",
      marginBottom: "20px",
      textTransform: "uppercase",
      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive'
    },
    options: {
      display: "flex",
      gap: "15px",
      justifyContent: "center",
      flexWrap: "wrap"
    },
    sketchBtn: (active = false, wide = false, dimmed = false) => ({
      background: active ? "#f0f0f0" : "#fff",
      border: isMobile ? "2px solid #000" : "3px solid #000",
      padding: isMobile ? "10px 16px" : "15px 30px",
      fontSize: isMobile ? "14px" : "18px",
      fontWeight: "bold",
      cursor: "pointer",
      position: "relative",
      textTransform: "uppercase",
      transition: "all 0.5s cubic-bezier(0.4, 0, 0.2, 1)",
      boxShadow: "3px 3px 0 #000",
      minWidth: wide ? "250px" : undefined,
      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
      opacity: dimmed ? 0.3 : 1,
      filter: dimmed ? "grayscale(1)" : "none",
      transform: dimmed ? "scale(0.85)" : "scale(1)"
    }),
    dateTimeGroup: {
      display: "flex",
      gap: "15px",
      justifyContent: "center",
      flexWrap: "wrap"
    },
    dateInput: {
      border: isMobile ? "2px solid #000" : "3px solid #000",
      padding: isMobile ? "10px 14px" : "15px 20px",
      fontSize: isMobile ? "14px" : "16px",
      textAlign: "center",
      cursor: "pointer",
      boxShadow: isMobile ? "2px 2px 0 #000" : "3px 3px 0 #000",
      background: "#fff",
      minWidth: isMobile ? "100px" : "140px"
    },
    valorInput: {
      border: isMobile ? "2px solid #000" : "3px solid #000",
      padding: isMobile ? "10px 14px" : "15px 20px",
      fontSize: isMobile ? "14px" : "16px",
      textAlign: "center",
      boxShadow: isMobile ? "2px 2px 0 #000" : "3px 3px 0 #000",
      background: "#fff",
      minWidth: isMobile ? "160px" : "250px",
      maxWidth: "100%",
      boxSizing: "border-box"
    }
  };

  return (
    <div style={styles.bodyBg}>
      {/* Success Modal */}
      {createdEventId && (
        <div style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "rgba(0,0,0,0.6)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 1000
        }}>
          <div style={{
            background: "#fff",
            borderRadius: "16px",
            padding: isMobile ? "30px 24px" : "40px",
            width: isMobile ? "90vw" : "380px",
            maxWidth: "90vw",
            textAlign: "center",
            boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
            border: "3px solid #000"
          }}>
            <div style={{
              fontSize: "48px",
              marginBottom: "12px"
            }}>🎉</div>
            <div style={{
              fontSize: "26px",
              fontWeight: 900,
              marginBottom: "8px",
              fontFamily: '"Bricolage Grotesque", system-ui, sans-serif',
              color: "#000"
            }}>
              Evento creado
            </div>
            <div style={{
              fontSize: "16px",
              color: "#666",
              marginBottom: "28px",
              fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive'
            }}>
              Tu evento esta listo. Compartelo para que se sumen!
            </div>
            <button
              style={{
                width: "100%",
                padding: "14px",
                backgroundColor: "#000",
                color: "#fff",
                border: "3px solid #000",
                borderRadius: "0px",
                fontSize: "16px",
                fontWeight: "bold",
                cursor: "pointer",
                fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
                boxShadow: "3px 3px 0 #333",
                textTransform: "uppercase",
                marginBottom: "10px"
              }}
              onClick={() => navigate(`/event/${createdEventId}`)}
            >
              Ver mi evento
            </button>
            <button
              style={{
                width: "100%",
                padding: "14px",
                backgroundColor: "#fff",
                color: "#000",
                border: "3px solid #000",
                borderRadius: "0px",
                fontSize: "16px",
                fontWeight: "bold",
                cursor: "pointer",
                fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
                textTransform: "uppercase"
              }}
              onClick={() => navigate("/")}
            >
              Volver al inicio
            </button>
          </div>
        </div>
      )}

      <div style={styles.container}>
        {/* Tarjeta del evento */}
        <div style={{
          ...styles.eventCard,
          background: getCardGradient(),
          filter: `saturate(${getSaturation()})`
        }}>
          {/* Rating solo si hay personas seleccionadas */}
          {(eventData.personas || eventData.customCount || eventData.maxCount) && (
            <div style={styles.rating}>1/{maxParticipants}</div>
          )}

          {/* Título que se va llenando */}
          <h1 style={styles.eventTitle}>
            {eventData.tipo ? (
              <>
                {titleText.split(" ").slice(0, 2).join("\n").split("\n").map((line, i) => (
                  <React.Fragment key={i}>
                    {i > 0 && <br />}
                    {line}
                  </React.Fragment>
                ))}
                {titleText.split(" ").slice(2).length > 0 && (
                  <>
                    {" "}
                    {titleText.split(" ").slice(2).join(" ")}
                  </>
                )}
                {personasText && (
                <>
                  <br />
                  <span style={{ fontSize: "36px" }}>{personasText}</span>
                </>
                )}
              </>
            ) : (
              "¿Qué hacemos?"
            )}
          </h1>

          <div style={styles.eventDetails}>
            <div style={styles.eventLocation}>
              {eventData.lugar && (
                <>
                  {eventData.lugar}
                  <br />
                </>
              )}
              {step >= 6 && (
                <>{eventData.costoLabel}</>
              )}
            </div>
            <div style={styles.eventDate}>
              {eventData.displayDate && eventData.dateOption && (
                <>
                  {eventData.displayDate}
                  <br />
                </>
              )}
              {eventData.hora && eventData.dateOption && (
                <>{eventData.hora} horas</>
              )}
            </div>
          </div>
        </div>

        {/* Zona de preguntas + submit */}
        <form style={styles.questionsSection} onSubmit={handleSubmit}>
          {/* Tipo de actividad */}
          <div
            style={{
              ...styles.questionGroup,
              marginBottom:
                eventData.tipo === "Partido de futbol" && step > 1 ? "16px" : "35px"
            }}
          >
            <h2
              style={{
                ...styles.questionTitle,
                fontSize:
                  eventData.tipo === "Partido de futbol" && step > 1 ? "18px" : "24px"
              }}
            >
              Que hacemos ?
            </h2>
            <div style={styles.options}>
              {tiposVisibles.map((val) => {
                const selected = eventData.tipo === val;
                const someSelected = !!eventData.tipo;
                const dimmed = someSelected && !selected;
                return (
                  <button
                    key={val}
                    type="button"
                    style={styles.sketchBtn(selected, false, dimmed)}
                    onClick={() => handleOptionClick("tipo", val)}
                  >
                    {val === "Partido de futbol" ? "Partido" : val === "Juegos de mesa" ? "Juegos" : val}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Deporte (solo para camino Partido) */}
          {eventData.tipo === "Partido de futbol" && (
            <div
              style={{
                ...styles.questionGroup,
                marginBottom: step > 2 ? "20px" : "28px"
              }}
            >
              <h2 style={styles.questionTitle}>¿Qué deporte?</h2>
              <div style={styles.options}>
                {DEPORTES_ACTIVOS.map((val) => {
                  const selected = eventData.deporte === val;
                  const someSelected = !!eventData.deporte;
                  const dimmed = someSelected && !selected;
                  return (
                    <button
                      key={val}
                      type="button"
                      style={styles.sketchBtn(selected, false, dimmed)}
                      onClick={() => handleOptionClick("deporte", val)}
                    >
                      {val}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Juegos (solo para camino Social) */}
          {eventData.tipo === "Juegos de mesa" && (
            <div
              style={{
                ...styles.questionGroup,
                marginBottom: step > 2 ? "20px" : "28px"
              }}
            >
              <h2 style={styles.questionTitle}>¿Qué juego?</h2>
              <div style={styles.options}>
                {socialOptions.map((val) => {
                  const selected = eventData.deporte === val;
                  const someSelected = !!eventData.deporte;
                  const dimmed = someSelected && !selected;
                  return (
                    <button
                      key={val}
                      type="button"
                      style={styles.sketchBtn(selected, false, dimmed)}
                      onClick={() => handleOptionClick("deporte", val)}
                    >
                      {val}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Cuál TCG, cuando se elige "Otro TCG" en Juegos */}
          {eventData.tipo === "Juegos de mesa" && eventData.deporte === JUEGO_OTRO && (
            <div style={{ ...styles.questionGroup, marginBottom: eventData.otroJuego ? "20px" : "28px" }}>
              <h2 style={styles.questionTitle}>¿Qué TCG?</h2>
              <div style={styles.options}>
                <input
                  type="text"
                  autoFocus
                  style={{ ...styles.valorInput, minWidth: "250px" }}
                  placeholder="Ej: Yu-Gi-Oh!, One Piece, Lorcana..."
                  value={eventData.otroJuego || ""}
                  onChange={e => handleOtroJuegoChange(e.target.value)}
                  maxLength={80}
                />
                <div style={{ fontSize: "11px", color: "#999", fontFamily: '"Patrick Hand", system-ui, cursive', textAlign: "right", width: "100%", maxWidth: "250px" }}>
                  {eventData.otroJuego ? eventData.otroJuego.trim().split(/\s+/).filter(Boolean).length : 0}/10 palabras
                </div>
              </div>
            </div>
          )}

          {/* Descripción del Evento (máx 3 palabras) */}
          {eventData.tipo === "Evento" && (
            <div
              style={{
                ...styles.questionGroup,
                marginBottom: eventData.eventoDescripcion ? "20px" : "28px"
              }}
            >
              <h2 style={styles.questionTitle}>Describelo en tres palabras máx.</h2>
              <div style={styles.options}>
                <input
                  type="text"
                  style={{
                    ...styles.valorInput,
                    minWidth: "250px"
                  }}
                  placeholder="Ej: Cena, study, asado"
                  value={eventData.eventoDescripcion || ""}
                  onChange={(e) => handleEventoDescripcionChange(e.target.value)}
                  maxLength={30}
                />
              </div>
            </div>
          )}

          {/* Número de personas */}
          {step >= 2 &&
            ((eventData.tipo === "Partido de futbol" && eventData.deporte) ||
             (eventData.tipo === "Juegos de mesa" && eventData.deporte && (eventData.deporte !== JUEGO_OTRO || eventData.otroJuego.trim())) ||
             (eventData.tipo === "Evento" && eventData.eventoDescripcion)) && (
              <div
                style={{
                  ...styles.questionGroup,
                  marginBottom: step > 3 ? "20px" : "35px"
                }}
              >
                <h2
                  style={{
                    ...styles.questionTitle,
                    fontSize: step > 3 ? "20px" : "24px"
                  }}
                >
                  Para cuántas personas?
                </h2>
              <div style={styles.options}>
                {/* Opciones predefinidas para deportes */}
                {eventData.tipo === "Partido de futbol" && personasOptions[eventData.deporte] &&
                  personasOptions[eventData.deporte].map((val) => {
                    const selected = eventData.personas === val && !eventData.customCount;
                    const someSelected = !!eventData.personas || !!eventData.customCount;
                    const dimmed = someSelected && !selected;
                    return (
                      <button
                        key={val}
                        type="button"
                        style={styles.sketchBtn(selected, false, dimmed)}
                        onClick={() => handleOptionClick("personas", val)}
                      >
                        {val}
                      </button>
                    );
                  })}

                {/* Juegos de mesa: mesas de 2 a 6 personas */}
                {eventData.tipo === "Juegos de mesa" && (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "12px", width: "100%" }}>
                    {[
                      { campo: "maxCount", titulo: "¿Cuántos caben en la mesa?", desde: JUEGOS_MIN },
                      { campo: "minCount", titulo: "¿Con cuántos se puede jugar?", desde: JUEGOS_MIN }
                    ].map(({ campo, titulo, desde }) => {
                      const hasta = campo === "minCount" ? (parseInt(eventData.maxCount) || JUEGOS_MAX) : JUEGOS_MAX;
                      if (campo === "minCount" && !eventData.maxCount) return null;
                      return (
                        <div key={campo} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "6px" }}>
                          <div style={{ fontSize: "15px", fontWeight: "bold", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive', color: "#333" }}>{titulo}</div>
                          <div style={styles.options}>
                            {Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i).map((n) => {
                              const selected = parseInt(eventData[campo]) === n;
                              const dimmed = !!eventData[campo] && !selected;
                              return (
                                <button key={n} type="button" style={styles.sketchBtn(selected, false, dimmed)} onClick={() => elegirPersonasJuego(campo, n)}>
                                  {n}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Evento: rango min-max libre */}
                {eventData.tipo === "Evento" && (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", width: "100%" }}>
                    <div style={{ display: "flex", gap: "12px", alignItems: "flex-end", justifyContent: "center", flexWrap: "wrap" }}>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
                        <label style={{ fontSize: "13px", fontWeight: "bold", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive', color: "#555" }}>
                          Mínimo
                        </label>
                        <input
                          type="number"
                          style={{ ...styles.valorInput, minWidth: "110px", maxWidth: "130px" }}
                          placeholder="Mín"
                          value={eventData.minCount || ""}
                          onChange={e => handleRangeCountInput("minCount", e.target.value)}
                          min={1}
                        />
                      </div>
                      <span style={{ fontSize: "24px", fontWeight: 900, fontFamily: '"Bricolage Grotesque", system-ui, sans-serif', paddingBottom: "6px" }}>–</span>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
                        <label style={{ fontSize: "13px", fontWeight: "bold", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive', color: "#555" }}>
                          Máximo
                        </label>
                        <input
                          type="number"
                          style={{ ...styles.valorInput, minWidth: "110px", maxWidth: "130px" }}
                          placeholder="Máx"
                          value={eventData.maxCount || ""}
                          onChange={e => handleRangeCountInput("maxCount", e.target.value)}
                          min={2}
                        />
                      </div>
                    </div>
                    {eventData.minCount && eventData.maxCount && parseInt(eventData.minCount) > parseInt(eventData.maxCount) && (
                      <div style={{ color: "#ff4444", fontSize: "13px", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive', fontWeight: "bold" }}>
                        El mínimo no puede ser mayor que el máximo
                      </div>
                    )}
                  </div>
                )}
              </div>
              {/* Partidos: mínimo para jugar (por defecto, el formato completo) */}
              {eventData.tipo === "Partido de futbol" && (eventData.personas || eventData.customCount) && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", marginTop: "14px", flexWrap: "wrap" }}>
                  <label htmlFor="minimo-partido" style={{ fontSize: "15px", fontWeight: "bold", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive', color: "#333" }}>
                    ¿Con cuántos se juega como mínimo?
                  </label>
                  <input
                    id="minimo-partido"
                    type="number"
                    min={2}
                    max={maxParticipants}
                    style={{ ...styles.valorInput, minWidth: "80px", maxWidth: "100px" }}
                    placeholder={String(maxParticipants)}
                    value={eventData.minCount || ""}
                    onChange={e => setEventData(prev => ({ ...prev, minCount: e.target.value ? parseInt(e.target.value) : "" }))}
                  />
                </div>
              )}
              </div>
            )}

          {/* Restricción de género */}
          {step >= 3 && (eventData.personas || eventData.customCount || (eventData.maxCount && (!eventData.minCount || parseInt(eventData.minCount) <= parseInt(eventData.maxCount)))) && (
            <div
              style={{
                ...styles.questionGroup,
                marginBottom: step > 3 ? "20px" : "35px"
              }}
            >
              <h2
                style={{
                  ...styles.questionTitle,
                  fontSize: step > 3 ? "20px" : "24px"
                }}
              >
                Restriccion de genero?
              </h2>
              <div style={styles.options}>
                {["Solo hombres", "Solo mujeres", "Mixto"].map((val) => {
                  const selected = eventData.restriccionGenero === val;
                  const someSelected = !!eventData.restriccionGenero;
                  const dimmed = someSelected && !selected;
                  return (
                    <button
                      key={val}
                      type="button"
                      style={styles.sketchBtn(selected, false, dimmed)}
                      onClick={() => handleOptionClick("restriccionGenero", val)}
                    >
                      {val}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Lugar */}
          {step >= 4 && (
            <div
              style={{
                ...styles.questionGroup,
                marginBottom: step > 5 ? "20px" : "35px"
              }}
            >
              <h2 style={styles.questionTitle}>Donde ?</h2>

              {eventData.tipo === "Partido de futbol" ? (
                lugaresLoading ? (
                  <div style={{ textAlign: "center", padding: "20px", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive' }}>
                    Cargando canchas...
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: isMobile ? "10px" : "16px", flexDirection: isMobile ? "column" : "row", justifyContent: "center" }}>
                    {/* Box Gratuitas */}
                    <div style={{
                      flex: 1,
                      background: "#e8f5e9",
                      border: "3px solid #333",
                      borderRadius: "0px",
                      padding: isMobile ? "12px" : "16px",
                      boxShadow: "3px 3px 0 #000"
                    }}>
                      <div style={{
                        fontSize: isMobile ? "14px" : "16px",
                        fontWeight: "bold",
                        textAlign: "center",
                        marginBottom: "10px",
                        fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
                        textTransform: "uppercase"
                      }}>
                        Uso libre
                      </div>
                      <select
                        style={{
                          width: "100%",
                          padding: isMobile ? "8px" : "10px 14px",
                          border: "2px solid #000",
                          borderRadius: "0px",
                          fontSize: isMobile ? "13px" : "15px",
                          fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
                          fontWeight: "bold",
                          background: "#fff",
                          boxSizing: "border-box"
                        }}
                        value={(() => { const sel = lugares.find(l => l.nombre === eventData.lugarOption); return sel && sel.gratuita !== false ? eventData.lugarOption : ""; })()}
                        onChange={(e) => handleOptionClick("lugar", e.target.value)}
                      >
                        <option value="" disabled>Elegir cancha</option>
                        {canchasDelDeporte.filter(l => l.gratuita !== false).map((lugar) => (
                          <option key={lugar._id} value={lugar.nombre}>{lugar.nombre} - {lugar.comuna}{lugar.tieneLuz ? " · 💡 con luz" : ""}</option>
                        ))}
                      </select>
                      {canchasDelDeporte.filter(l => l.gratuita !== false).length === 0 && (
                        <div style={{ textAlign: "center", padding: "8px", color: "#999", fontSize: "13px", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive' }}>
                          No hay canchas de uso libre
                        </div>
                      )}
                    </div>
                    {/* Box Pagadas */}
                    <div style={{
                      flex: 1,
                      background: "#fff3e0",
                      border: "3px solid #333",
                      borderRadius: "0px",
                      padding: isMobile ? "12px" : "16px",
                      boxShadow: "3px 3px 0 #000"
                    }}>
                      <div style={{
                        fontSize: isMobile ? "14px" : "16px",
                        fontWeight: "bold",
                        textAlign: "center",
                        marginBottom: "10px",
                        fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
                        textTransform: "uppercase"
                      }}>
                        Se reserva
                      </div>
                      <select
                        style={{
                          width: "100%",
                          padding: isMobile ? "8px" : "10px 14px",
                          border: "2px solid #000",
                          borderRadius: "0px",
                          fontSize: isMobile ? "13px" : "15px",
                          fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
                          fontWeight: "bold",
                          background: "#fff",
                          boxSizing: "border-box"
                        }}
                        value={(() => { const sel = lugares.find(l => l.nombre === eventData.lugarOption); return sel && sel.gratuita === false ? eventData.lugarOption : ""; })()}
                        onChange={(e) => handleOptionClick("lugar", e.target.value)}
                      >
                        <option value="" disabled>Elegir cancha</option>
                        {canchasDelDeporte.filter(l => l.gratuita === false).map((lugar) => (
                          <option key={lugar._id} value={lugar.nombre}>{lugar.nombre} - {lugar.comuna}{lugar.tieneLuz ? " · 💡 con luz" : ""}</option>
                        ))}
                      </select>
                      {canchasDelDeporte.filter(l => l.gratuita === false).length === 0 && (
                        <div style={{ textAlign: "center", padding: "8px", color: "#999", fontSize: "13px", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive' }}>
                          No hay canchas que se reserven
                        </div>
                      )}
                    </div>
                  </div>
                )
              ) : eventData.tipo === "Juegos de mesa" ? (
                lugaresLoading ? (
                  <div style={{ textAlign: "center", padding: "20px", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive' }}>Cargando lugares...</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "14px", alignItems: "center", width: "100%" }}>
                    {/* 1. Tipo de lugar */}
                    <div style={styles.options}>
                      {LUGARES_JUEGOS.map(({ categoria, label }) => {
                        const selected = lugarCategoria === categoria;
                        const dimmed = !!lugarCategoria && !selected;
                        return (
                          <button
                            key={categoria}
                            type="button"
                            style={styles.sketchBtn(selected, false, dimmed)}
                            onClick={() => {
                              setLugarCategoria(categoria);
                              if (eventData.lugarOption) setEventData(prev => ({ ...prev, lugar: "", lugarOption: "", lugarComuna: "", lugarMapsUrl: "", dateOption: "", rawDate: "" }));
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    {/* 2. Lugares de esa categoría */}
                    {lugarCategoria && (() => {
                      const grupo = lugares.filter(l => l.categoria === lugarCategoria);
                      if (!grupo.length) {
                        return (
                          <div style={{ color: "#999", fontSize: "13px", textAlign: "center", fontFamily: '"Patrick Hand", system-ui, cursive' }}>
                            Todavía no hay lugares de este tipo en la lista. Usa "+ Otro lugar".
                          </div>
                        );
                      }
                      return (
                        <div style={styles.options}>
                          {grupo.map((lugar) => {
                            const selected = eventData.lugarOption === lugar.nombre;
                            const dimmed = !!eventData.lugarOption && eventData.lugarOption !== "Otro" && !selected;
                            return (
                              <button
                                key={lugar._id}
                                type="button"
                                style={styles.sketchBtn(selected, false, dimmed)}
                                onClick={() => handleOptionClick("lugar", lugar.nombre)}
                              >
                                {lugar.nombre}{lugar.comuna ? ` · ${lugar.comuna}` : ""}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                )
              ) : (
                lugaresLoading ? (
                  <div style={{ textAlign: "center", padding: "20px", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive' }}>
                    Cargando lugares...
                  </div>
                ) : lugares.length > 0 ? (
                  <div style={styles.options}>
                    {lugares.map((lugar) => {
                      const selected = eventData.lugarOption === lugar.nombre;
                      const someSelected = !!eventData.lugarOption && eventData.lugarOption !== "Otro";
                      const dimmed = someSelected && !selected;
                      return (
                        <button
                          key={lugar._id}
                          type="button"
                          style={styles.sketchBtn(selected, false, dimmed)}
                          onClick={() => handleOptionClick("lugar", lugar.nombre)}
                        >
                          {lugar.nombre}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ color: "#999", fontSize: "13px", textAlign: "center", fontFamily: '"Patrick Hand", system-ui, cursive' }}>
                    No hay lugares registrados todavía
                  </div>
                )
              )}

              {/* Cancha gratuita: no se reserva y puede estar ocupada */}
              {(() => {
                const sel = lugares.find(l => l.nombre === eventData.lugarOption);
                if (eventData.tipo !== "Partido de futbol" || !sel || sel.gratuita === false) return null;
                return (
                  <div role="alert" style={{ margin: "14px auto 0", maxWidth: "460px", background: "#fff8e1", border: "3px solid #333", boxShadow: "3px 3px 0 #000", padding: "12px 14px", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive', fontSize: isMobile ? "15px" : "16px", lineHeight: 1.35 }}>
                    <strong>Ojo: esta cancha es de uso libre.</strong> No se puede reservar, así que al llegar puede estar ocupada. Acuerden un plan B con el grupo.
                  </div>
                );
              })()}

              {/* Otro lugar: cualquier sitio que no esté en la lista */}
              <div style={{ marginTop: 15, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                {eventData.lugarOption !== "Otro" ? (
                  <button type="button" style={styles.sketchBtn(false, false, !!eventData.lugarOption)} onClick={elegirOtroLugar}>
                    + Otro lugar
                  </button>
                ) : (
                  <>
                    <input
                      type="text"
                      style={styles.valorInput}
                      placeholder="Nombre del lugar (ej: Parque Ecuador)"
                      maxLength={100}
                      value={eventData.lugar}
                      onChange={(e) => actualizarOtroLugar({ lugar: e.target.value })}
                    />
                    <select
                      style={styles.valorInput}
                      value={eventData.lugarComuna}
                      onChange={(e) => actualizarOtroLugar({ lugarComuna: e.target.value })}
                    >
                      <option value="" disabled>Comuna</option>
                      {comunasActivas().map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <input
                      type="url"
                      style={styles.valorInput}
                      placeholder="Link de Google Maps (opcional)"
                      value={eventData.lugarMapsUrl}
                      onChange={(e) => actualizarOtroLugar({ lugarMapsUrl: e.target.value.trim() })}
                    />
                    <button
                      type="button"
                      style={{ background: "none", border: "none", cursor: "pointer", fontSize: "13px", color: "#666", fontFamily: '"Patrick Hand", system-ui, cursive' }}
                      onClick={() => setEventData((prev) => ({ ...prev, lugar: "", lugarOption: "", lugarComuna: "", lugarMapsUrl: "" }))}
                    >
                      Volver a la lista
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Fecha y hora */}
          {step >= 5 && (
            <div
              style={{
                ...styles.questionGroup,
                marginBottom: step > 6 ? "20px" : "35px"
              }}
            >
              <h2 style={styles.questionTitle}>Cuando ?</h2>

              {/* Tabs de fecha */}
              <div style={styles.options}>
                {["hoy", "mañana", "otra fecha"].map((val) => {
                  const selected = eventData.dateOption === val;
                  const someSelected = !!eventData.dateOption;
                  const dimmed = someSelected && !selected;
                  return (
                    <button
                      key={val}
                      type="button"
                      style={styles.sketchBtn(selected, false, dimmed)}
                      onClick={() => handleDateOptionClick(val)}
                    >
                      {val.charAt(0).toUpperCase() + val.slice(1)}
                    </button>
                  );
                })}
              </div>

              {/* Input de fecha (solo si selecciona "otra fecha") */}
              {eventData.dateOption === "otra fecha" && (
                <div style={{ ...styles.options, marginTop: 15 }}>
                  <input
                    ref={dateInputRef}
                    type="date"
                    value={eventData.rawDate}
                    onChange={(e) => handleDateChange(e.target.value)}
                    style={{
                      ...styles.dateInput,
                      fontSize: "16px",
                      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
                      fontWeight: "bold",
                      outline: "none"
                    }}
                  />
                </div>
              )}

              {/* Hora en formato 24h */}
              {eventData.dateOption && (
                <div style={{ ...styles.options, marginTop: 15, gap: "8px", alignItems: "center" }}>
                  <select
                    value={eventData.hora.split(":")[0] || "18"}
                    onChange={(e) => {
                      const mins = eventData.hora.split(":")[1] || "00";
                      handleTimeChange(`${e.target.value}:${mins}`);
                    }}
                    style={{
                      ...styles.dateInput,
                      fontSize: isMobile ? "18px" : "22px",
                      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
                      fontWeight: "bold",
                      textAlign: "center",
                      outline: "none",
                      appearance: "none",
                      WebkitAppearance: "none",
                      paddingRight: isMobile ? "14px" : "20px"
                    }}
                  >
                    {Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")).map(h => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                  <span style={{
                    fontSize: isMobile ? "22px" : "28px",
                    fontWeight: 900,
                    fontFamily: '"Bricolage Grotesque", system-ui, sans-serif'
                  }}>:</span>
                  <select
                    value={eventData.hora.split(":")[1] || "00"}
                    onChange={(e) => {
                      const hrs = eventData.hora.split(":")[0] || "18";
                      handleTimeChange(`${hrs}:${e.target.value}`);
                    }}
                    style={{
                      ...styles.dateInput,
                      fontSize: isMobile ? "18px" : "22px",
                      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
                      fontWeight: "bold",
                      textAlign: "center",
                      outline: "none",
                      appearance: "none",
                      WebkitAppearance: "none",
                      paddingRight: isMobile ? "14px" : "20px"
                    }}
                  >
                    {["00", "15", "30", "45"].map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Gratis / Pago o Consumo mínimo */}
          {step >= 6 && (
            <div style={styles.questionGroup}>
              {/* Si es Bar o Cafetería, preguntar por consumo mínimo */}
              {!esPromoActivo && (() => { const lo = lugares.find(l => l.nombre === eventData.lugarOption); return lo ? (lo.categoria === "bar" || lo.categoria === "cafetería") : (eventData.lugarOption === "Bar" || eventData.lugarOption === "Cafetería"); })() ? (
                <>
                  <h2 style={styles.questionTitle}>Consumo mínimo ?</h2>
                  <div style={styles.options}>
                    <button
                      type="button"
                      style={styles.sketchBtn(!eventData.gratis, false, eventData.gratis)}
                      onClick={() => handleGratisChange(false)}
                    >
                      Si
                    </button>
                    <button
                      type="button"
                      style={styles.sketchBtn(eventData.gratis, false, !eventData.gratis)}
                      onClick={() => handleGratisChange(true)}
                    >
                      No
                    </button>
                  </div>
                  {!eventData.gratis && (
                    <div style={{ ...styles.options, marginTop: 15 }}>
                      <input
                        type="number"
                        style={styles.valorInput}
                        placeholder="Consumo mínimo por persona"
                        value={eventData.costoNumber || ""}
                        onChange={(e) => handleCostoInput(e.target.value)}
                        min={0}
                      />
                    </div>
                  )}
                </>
              ) : (
                <>
                  <h2 style={styles.questionTitle}>Gratis ?</h2>
                  <div style={styles.options}>
                    <button
                      type="button"
                      style={styles.sketchBtn(eventData.gratis, false, !eventData.gratis)}
                      onClick={() => handleGratisChange(true)}
                    >
                      Si
                    </button>
                    <button
                      type="button"
                      style={styles.sketchBtn(!eventData.gratis, false, eventData.gratis)}
                      onClick={() => handleGratisChange(false)}
                    >
                      No
                    </button>
                  </div>
                  {!eventData.gratis && (
                    <div style={{ ...styles.options, marginTop: 15 }}>
                      <input
                        type="number"
                        style={styles.valorInput}
                        placeholder={esPromoActivo ? "Precio por persona (se paga en el local)" : "Valor por persona"}
                        value={eventData.costoNumber || ""}
                        onChange={(e) => handleCostoInput(e.target.value)}
                        min={0}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Evento promocionado (solo admin): el local paga a Kiu por cada persona que llega */}
          {esAdmin && eventData.tipo === "Evento" && step >= 6 && (
            <div style={{ ...styles.questionGroup, border: "3px solid #333", boxShadow: "3px 3px 0 #000", background: "#fffde7", padding: isMobile ? "14px" : "18px" }}>
              <label style={{ display: "flex", alignItems: "center", gap: "10px", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive', fontSize: "18px", fontWeight: "bold", cursor: "pointer" }}>
                <input type="checkbox" id="promo-activo" checked={promo.activo} onChange={e => setPromo({ ...promo, activo: e.target.checked })} style={{ width: "20px", height: "20px" }} />
                Evento promocionado
              </label>
              <div style={{ fontFamily: '"Patrick Hand", system-ui, cursive', fontSize: "14px", color: "#555", margin: "6px 0 12px", lineHeight: 1.35 }}>
                Sale en el carrusel "Talleres y eventos" con el sello Promocionado. El local te paga por cada persona que llega
                (marcan su llegada con un código que verás en el evento). El precio del taller lo cobra el local.
              </div>
              {promo.activo && (
                <>
                  <label htmlFor="promo-tarifa" style={{ display: "block", fontFamily: '"Patrick Hand", system-ui, cursive', fontWeight: "bold", marginBottom: "4px" }}>
                    Lo que el local te paga por cada persona que llega ($)
                  </label>
                  <input type="number" id="promo-tarifa" min={0} step={100} placeholder="Ej: 2000"
                    value={promo.tarifa} onChange={e => setPromo({ ...promo, tarifa: e.target.value })}
                    style={{ ...styles.valorInput, width: "100%", maxWidth: "360px", boxSizing: "border-box" }} />
                  <label htmlFor="promo-detalle" style={{ display: "block", fontFamily: '"Patrick Hand", system-ui, cursive', fontWeight: "bold", margin: "12px 0 4px" }}>
                    Detalle para los inscritos (opcional)
                  </label>
                  <textarea id="promo-detalle" maxLength={500} placeholder="Qué incluye, qué llevar..."
                    value={promo.detalle} onChange={e => setPromo({ ...promo, detalle: e.target.value })}
                    style={{ display: "block", width: "100%", maxWidth: "460px", minHeight: "80px", padding: "10px", border: "2px solid #000", fontFamily: '"Patrick Hand", system-ui, cursive', fontSize: "15px", boxSizing: "border-box" }} />
                  {eventData.lugarOption === "Otro" && (
                    <div style={{ color: "#c62828", fontFamily: '"Patrick Hand", system-ui, cursive', marginTop: "8px" }}>
                      Elige un local del catálogo (no "Otro lugar") para poder cobrarle.
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Botón crear evento */}
          {step >= 6 && (eventData.gratis || (!eventData.gratis && eventData.costoNumber > 0)) && (
            <div style={{ textAlign: "center", marginTop: 20 }}>
              <button
                type="submit"
                style={{
                  background: getCardGradient(),
                  border: "3px solid #000",
                  padding: "15px 40px",
                  fontSize: "20px",
                  fontWeight: "bold",
                  cursor: "pointer",
                  textTransform: "uppercase",
                  boxShadow: "4px 4px 0 #000",
                  fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
                  color: "#000",
                  transition: "all 0.2s"
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = "translate(-2px, -2px)";
                  e.currentTarget.style.boxShadow = "6px 6px 0 #000";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = "translate(0, 0)";
                  e.currentTarget.style.boxShadow = "4px 4px 0 #000";
                }}
              >
                Crear Evento ✓
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
