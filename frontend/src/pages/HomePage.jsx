import React, { useState, useEffect, useContext, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useGoogleLogin } from "@react-oauth/google";
import { io } from "socket.io-client";
import { AuthContext } from "../context/AuthContext";
import { REGIONES } from "../config/regiones";
import { LEGAL } from "../config/legal";

import { API_URL } from "../config/api";
import { visitaReciente } from "../utils/seguimiento";
import CampoContrasena from "../components/CampoContrasena";
const FB_APP_ID = import.meta.env.VITE_FACEBOOK_APP_ID || "";
// Google y Facebook se muestran solo si su ID está configurado (en Vercel o frontend/.env).
// Sin VITE_GOOGLE_CLIENT_ID, la librería de Google lanza un error que dejaba la página en blanco.
const GOOGLE_ENABLED = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

// Load Facebook SDK once
let fbSdkLoaded = false;
let fbInitialized = false;
function loadFacebookSdk() {
  if (fbSdkLoaded || typeof window === "undefined") return;
  fbSdkLoaded = true;
  window.fbAsyncInit = function () {
    window.FB.init({ appId: FB_APP_ID, cookie: true, xfbml: false, version: "v19.0" });
    fbInitialized = true;
  };
  const script = document.createElement("script");
  script.src = "https://connect.facebook.net/es_LA/sdk.js";
  script.async = true;
  script.defer = true;
  document.body.appendChild(script);
}
if (FB_APP_ID) loadFacebookSdk();

// Botón de Google: componente aparte para que useGoogleLogin solo corra cuando Google está configurado.
function GoogleButton({ style, onToken, onError }) {
  const googleLogin = useGoogleLogin({ onSuccess: onToken, onError });
  return <button style={style} onClick={() => googleLogin()}>Google</button>;
}

// LoginModal with login + register + welcome views
function LoginModal({ onClose, onLoginSuccess, onNavigateProfile }) {
  const { login } = useContext(AuthContext);
  const [view, setView] = useState("login");
  const [form, setForm] = useState({});
  const [error, setError] = useState("");
  const [oauthData, setOauthData] = useState(null); // Store OAuth response for nickname flow
  const [forgotSent, setForgotSent] = useState(false);

  const genderOptions = [
    { label: "Femenino", value: "Mujer" },
    { label: "Masculino", value: "Hombre" },
    { label: "Otro o prefiero no decir", value: "Otro" }
  ];

  const switchView = (newView) => {
    setView(newView);
    setForm({});
    setError("");
    setForgotSent(false);
  };

  const handleForgotPassword = async () => {
    setError("");
    if (!form.email) {
      setError("Ingresa tu email");
      return;
    }
    try {
      await fetch(`${API_URL}/api/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.email })
      });
      setForgotSent(true);
    } catch {
      setError("Error de conexión");
    }
  };

  // Google OAuth (lo llama GoogleButton con el token)
  const handleGoogleToken = async (tokenResponse) => {
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // visita: si llegó por un link compartido (métrica del piloto; solo cuenta si la cuenta es nueva)
        body: JSON.stringify({ accessToken: tokenResponse.access_token, visita: visitaReciente() })
      });
      const data = await res.json();
      if (data.error) {
        setError(data.error);
        return;
      }
      // Store data and ask for nickname
      setOauthData(data);
      setForm({ nickname: data.user.nombre || "" });
      setView("askNickname");
    } catch (err) {
      setError("Error al conectar con Google");
    }
  };

  // Facebook OAuth
  const handleFacebookLogin = () => {
    setError("");
    // Facebook requires HTTPS
    if (window.location.protocol !== "https:") {
      setError("Facebook requiere HTTPS. Prueba en produccion o usa Google.");
      return;
    }
    if (!window.FB || !fbInitialized) {
      setError("Facebook SDK no cargado. Intenta de nuevo en unos segundos.");
      return;
    }
    window.FB.login((response) => {
      if (response.authResponse) {
        const { accessToken } = response.authResponse;
        fetch(`${API_URL}/api/auth/facebook`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accessToken, visita: visitaReciente() })
        })
          .then(res => res.json())
          .then(data => {
            if (data.error) {
              setError(data.error);
              return;
            }
            // Store data and ask for nickname
            setOauthData(data);
            setForm({ nickname: data.user.nombre || "" });
            setView("askNickname");
          })
          .catch(() => setError("Error al conectar con Facebook"));
      }
    }, { scope: "email,public_profile" });
  };

  const handleLogin = async () => {
    setError("");
    try {
      const res = await fetch(`${API_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.email, password: form.password })
      });
      const data = await res.json();
      if (data.error) {
        setError(data.error);
        return;
      }
      login(data);
      onLoginSuccess();
    } catch (err) {
      setError("Error de conexión");
    }
  };

  const handleRegister = async () => {
    setError("");
    // El nombre es lo que ven los demás en los eventos (el email nunca se muestra)
    if (!form.nombre?.trim()) {
      setError("Ingresa tu nombre");
      return;
    }
    if (!form.genero) {
      setError("Selecciona tu genero");
      return;
    }
    if (!form.fechaNacimiento) {
      setError("Ingresa tu fecha de nacimiento");
      return;
    }
    // Convert dd/mm/yyyy to ISO date string
    const [day, month, year] = form.fechaNacimiento.split("/");
    if (!day || !month || !year || isNaN(new Date(`${year}-${month}-${day}`))) {
      setError("Fecha inválida. Usa el formato DD/MM/AAAA");
      return;
    }
    const isoDate = `${year}-${month.padStart(2,"0")}-${day.padStart(2,"0")}`;
    if (!form.password) {
      setError("Ingresa una contraseña");
      return;
    }
    if (form.password !== form.confirmarPassword) {
      setError("Las contraseñas no coinciden");
      return;
    }
    if (!form.aceptaTerminos) {
      setError(`Para crear tu cuenta acepta los Términos y la Política de privacidad`);
      return;
    }
    try {
      const res = await fetch(`${API_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, confirmarPassword: undefined, fechaNacimiento: isoDate, visita: visitaReciente() })
      });
      const data = await res.json();
      if (data.error) {
        setError(data.error);
        return;
      }
      // Auto-login after register
      const loginRes = await fetch(`${API_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.email, password: form.password })
      });
      const loginData = await loginRes.json();
      if (loginData.error) {
        setError(loginData.error);
        return;
      }
      login(loginData);
      setView("welcome");
    } catch (err) {
      setError("Error de conexión");
    }
  };

  // Save nickname after OAuth
  const handleSaveNickname = async () => {
    if (!form.nickname?.trim()) {
      setError("Ingresa como quieres que te llamemos");
      return;
    }
    setError("");
    try {
      // Update nickname in backend
      const res = await fetch(`${API_URL}/api/auth/me/nickname`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${oauthData.token}`
        },
        // Al continuar después de Google o Facebook se aceptan los términos (ver texto bajo el botón)
        body: JSON.stringify({ nombre: form.nickname.trim(), aceptaTerminos: true })
      });
      const data = await res.json();
      if (data.error) {
        setError(data.error);
        return;
      }
      // Login with updated user data
      login({ token: oauthData.token, user: data.user });
      onLoginSuccess();
    } catch (err) {
      setError("Error al guardar nombre");
    }
  };

  const modalStyles = {
    overlay: {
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
    },
    modal: {
      background: "#fff",
      borderRadius: "16px",
      padding: "40px",
      width: "400px",
      maxWidth: "90vw",
      position: "relative",
      boxShadow: "0 20px 60px rgba(0,0,0,0.3)"
    },
    closeBtn: {
      position: "absolute",
      top: "15px",
      right: "20px",
      background: "none",
      border: "none",
      fontSize: "24px",
      cursor: "pointer",
      color: "#999"
    },
    title: {
      fontSize: "28px",
      fontWeight: 900,
      marginBottom: "8px",
      fontFamily: '"Bricolage Grotesque", system-ui, sans-serif',
      textAlign: "center"
    },
    subtitle: {
      fontSize: "14px",
      color: "#666",
      marginBottom: "25px",
      textAlign: "center",
      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive'
    },
    input: {
      width: "100%",
      padding: "12px 15px",
      border: "2px solid #ddd",
      borderRadius: "8px",
      fontSize: "16px",
      marginBottom: "12px",
      boxSizing: "border-box",
      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
      outline: "none"
    },
    button: {
      width: "100%",
      padding: "14px",
      backgroundColor: "#000",
      color: "#fff",
      border: "none",
      borderRadius: "8px",
      fontSize: "18px",
      fontWeight: "bold",
      cursor: "pointer",
      fontFamily: '"Bricolage Grotesque", system-ui, sans-serif',
      marginBottom: "12px"
    },
    socialSection: {
      textAlign: "center",
      marginTop: "15px",
      paddingTop: "15px",
      borderTop: "1px solid #eee"
    },
    socialText: {
      fontSize: "13px",
      color: "#999",
      marginBottom: "12px"
    },
    socialButtons: {
      display: "flex",
      gap: "10px",
      justifyContent: "center"
    },
    socialBtn: {
      padding: "10px 20px",
      border: "2px solid #ddd",
      borderRadius: "8px",
      background: "#fff",
      cursor: "pointer",
      fontSize: "14px",
      fontWeight: "bold"
    },
    error: {
      color: "#ff4444",
      fontSize: "14px",
      marginBottom: "12px",
      textAlign: "center"
    },
    switchLink: {
      textAlign: "center",
      marginTop: "15px",
      fontSize: "14px",
      color: "#666",
      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive'
    },
    link: {
      color: "#007bff",
      cursor: "pointer",
      textDecoration: "underline",
      background: "none",
      border: "none",
      fontSize: "14px",
      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive'
    }
  };

  return (
    <div style={modalStyles.overlay} onClick={onClose}>
      <div style={modalStyles.modal} onClick={e => e.stopPropagation()}>
        <button style={modalStyles.closeBtn} onClick={onClose}>x</button>

        {view === "login" ? (
          <>
            <div style={modalStyles.title}>Iniciar Sesion</div>
            <div style={modalStyles.subtitle}>
              Registrate para conocer todos los eventos o crear los tuyos propios
            </div>

            {error && <div style={modalStyles.error}>{error}</div>}

            <input
              style={modalStyles.input}
              placeholder="Email"
              type="email"
              value={form.email || ""}
              onChange={e => setForm({ ...form, email: e.target.value })}
            />
            <CampoContrasena
              style={modalStyles.input}
              placeholder="Contraseña"
              autoComplete="current-password"
              value={form.password || ""}
              onChange={e => setForm({ ...form, password: e.target.value })}
            />
            <div style={{ textAlign: "right", marginBottom: "12px", marginTop: "-6px" }}>
              <button
                style={{ ...modalStyles.link, fontSize: "13px" }}
                onClick={() => switchView("forgotPassword")}
              >
                Olvidaste tu contraseña?
              </button>
            </div>
            <button style={modalStyles.button} onClick={handleLogin}>
              Iniciar Sesion
            </button>

            {(GOOGLE_ENABLED || FB_APP_ID) && (
              <div style={modalStyles.socialSection}>
                <div style={modalStyles.socialText}>o inicia sesion con</div>
                <div style={modalStyles.socialButtons}>
                  {GOOGLE_ENABLED && (
                    <GoogleButton
                      style={modalStyles.socialBtn}
                      onToken={handleGoogleToken}
                      onError={() => setError("Error al iniciar sesion con Google")}
                    />
                  )}
                  {FB_APP_ID && <button style={modalStyles.socialBtn} onClick={handleFacebookLogin}>Facebook</button>}
                </div>
              </div>
            )}

            <div style={modalStyles.switchLink}>
              No tienes cuenta?{" "}
              <button
                style={{
                  ...modalStyles.link,
                  fontSize: "16px",
                  fontWeight: "bold",
                  color: "#000",
                  background: "none",
                  border: "none",
                  textDecoration: "underline",
                  textUnderlineOffset: "3px",
                  cursor: "pointer",
                  fontFamily: '"Bricolage Grotesque", system-ui, sans-serif'
                }}
                onClick={() => switchView("register")}
              >
                Crear cuenta
              </button>
            </div>
          </>
        ) : view === "register" ? (
          <>
            <div style={modalStyles.title}>Crear Cuenta</div>
            <div style={modalStyles.subtitle}>
              Completa tus datos para unirte a la comunidad
            </div>

            {error && <div style={modalStyles.error}>{error}</div>}

            <input
              style={modalStyles.input}
              placeholder="Nombre"
              value={form.nombre || ""}
              onChange={e => setForm({ ...form, nombre: e.target.value })}
            />
            <input
              style={modalStyles.input}
              placeholder="Apellido"
              value={form.apellido || ""}
              onChange={e => setForm({ ...form, apellido: e.target.value })}
            />

            {/* Selector de género */}
            <div style={{ marginBottom: "12px" }}>
              <div style={{
                fontSize: "14px",
                color: "#666",
                marginBottom: "8px",
                fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive'
              }}>
                Genero
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                {genderOptions.map(g => (
                  <button
                    key={g.value}
                    type="button"
                    style={{
                      flex: 1,
                      padding: "10px",
                      border: form.genero === g.value ? "2px solid #000" : "2px solid #ddd",
                      borderRadius: "8px",
                      background: form.genero === g.value ? "#000" : "#fff",
                      color: form.genero === g.value ? "#fff" : "#333",
                      fontSize: "13px",
                      fontWeight: "bold",
                      cursor: "pointer",
                      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive'
                    }}
                    onClick={() => setForm({ ...form, genero: g.value })}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Fecha de nacimiento */}
            <div style={{ marginBottom: "12px" }}>
              <div style={{
                fontSize: "14px",
                color: "#666",
                marginBottom: "8px",
                fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive'
              }}>
                Fecha de nacimiento
              </div>
              <input
                style={modalStyles.input}
                type="text"
                placeholder="DD/MM/AAAA"
                maxLength={10}
                value={form.fechaNacimiento || ""}
                onChange={e => {
                  let val = e.target.value.replace(/[^\d/]/g, "");
                  if (val.length === 2 && form.fechaNacimiento?.length === 1) val += "/";
                  if (val.length === 5 && form.fechaNacimiento?.length === 4) val += "/";
                  setForm({ ...form, fechaNacimiento: val });
                }}
              />
            </div>

            <input
              style={modalStyles.input}
              placeholder="Email"
              type="email"
              value={form.email || ""}
              onChange={e => setForm({ ...form, email: e.target.value })}
            />
            <CampoContrasena
              style={modalStyles.input}
              placeholder="Contraseña"
              autoComplete="new-password"
              value={form.password || ""}
              onChange={e => setForm({ ...form, password: e.target.value })}
            />
            <CampoContrasena
              style={modalStyles.input}
              placeholder="Repite la contraseña"
              autoComplete="new-password"
              value={form.confirmarPassword || ""}
              onChange={e => setForm({ ...form, confirmarPassword: e.target.value })}
            />
            {form.confirmarPassword && form.password !== form.confirmarPassword && (
              <div style={{ color: "#c62828", fontSize: "13px", textAlign: "left", margin: "-6px 0 10px", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive' }}>
                Las contraseñas no coinciden
              </div>
            )}
            <label style={{ display: "flex", gap: "8px", alignItems: "flex-start", textAlign: "left", fontSize: "13px", lineHeight: 1.4, color: "#333", margin: "4px 0 12px", fontFamily: '"Bricolage Grotesque", system-ui, sans-serif', cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={!!form.aceptaTerminos}
                onChange={e => setForm({ ...form, aceptaTerminos: e.target.checked })}
                style={{ marginTop: "2px", width: "16px", height: "16px", flexShrink: 0 }}
              />
              <span>
                Acepto los <Link to="/terminos" target="_blank" rel="noopener">Términos</Link> y la{" "}
                <Link to="/privacidad" target="_blank" rel="noopener">Política de privacidad</Link>, y tengo{" "}
                {LEGAL.edadMinima} años o más.
              </span>
            </label>
            <button style={modalStyles.button} onClick={handleRegister}>
              Registrarse
            </button>

            {(GOOGLE_ENABLED || FB_APP_ID) && (
              <div style={modalStyles.socialSection}>
                <div style={modalStyles.socialText}>o registrate con</div>
                <div style={modalStyles.socialButtons}>
                  {GOOGLE_ENABLED && (
                    <GoogleButton
                      style={modalStyles.socialBtn}
                      onToken={handleGoogleToken}
                      onError={() => setError("Error al iniciar sesion con Google")}
                    />
                  )}
                  {FB_APP_ID && <button style={modalStyles.socialBtn} onClick={handleFacebookLogin}>Facebook</button>}
                </div>
              </div>
            )}

            <div style={modalStyles.switchLink}>
              Ya tienes cuenta?{" "}
              <button style={modalStyles.link} onClick={() => switchView("login")}>
                Iniciar sesion
              </button>
            </div>
          </>
        ) : view === "forgotPassword" ? (
          <>
            <div style={modalStyles.title}>Recuperar contraseña</div>
            <div style={modalStyles.subtitle}>
              Ingresa tu email y te enviaremos instrucciones
            </div>

            {error && <div style={modalStyles.error}>{error}</div>}

            {forgotSent ? (
              <div style={{
                textAlign: "center",
                padding: "20px",
                color: "#2e7d32",
                fontSize: "15px",
                fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
                fontWeight: "bold",
                background: "#e8f5e9",
                borderRadius: "8px",
                marginBottom: "16px"
              }}>
                ✓ Si el email existe, recibirás instrucciones para resetear tu contraseña
              </div>
            ) : (
              <>
                <input
                  style={modalStyles.input}
                  placeholder="Email"
                  type="email"
                  value={form.email || ""}
                  onChange={e => setForm({ ...form, email: e.target.value })}
                />
                <button style={modalStyles.button} onClick={handleForgotPassword}>
                  Enviar instrucciones
                </button>
              </>
            )}

            <div style={modalStyles.switchLink}>
              <button style={modalStyles.link} onClick={() => switchView("login")}>
                ← Volver al login
              </button>
            </div>
          </>
        ) : view === "askNickname" ? (
          /* Ask for nickname after OAuth */
          <>
            <div style={modalStyles.title}>Como quieres que te llamemos?</div>
            <div style={modalStyles.subtitle}>
              Puedes usar tu nombre o un apodo
            </div>

            {error && <div style={modalStyles.error}>{error}</div>}

            <input
              style={modalStyles.input}
              placeholder="Tu nombre o apodo"
              value={form.nickname || ""}
              onChange={e => setForm({ ...form, nickname: e.target.value })}
              autoFocus
            />
            <button style={modalStyles.button} onClick={handleSaveNickname}>
              Continuar
            </button>
            <div style={{ fontSize: "12px", color: "#666", lineHeight: 1.4, marginTop: "10px", fontFamily: '"Bricolage Grotesque", system-ui, sans-serif' }}>
              Al continuar aceptas los <Link to="/terminos" target="_blank" rel="noopener">Términos</Link> y la{" "}
              <Link to="/privacidad" target="_blank" rel="noopener">Política de privacidad</Link>, y confirmas que tienes{" "}
              {LEGAL.edadMinima} años o más.
            </div>
          </>
        ) : (
          /* Welcome view after registration */
          <>
            <div style={modalStyles.title}>Bienvenido/a!</div>
            <div style={modalStyles.subtitle}>
              Tu cuenta fue creada con exito
            </div>
            <button
              style={{ ...modalStyles.button, marginBottom: "10px" }}
              onClick={onLoginSuccess}
            >
              Buscar eventos
            </button>
            <button
              style={{
                ...modalStyles.button,
                background: "#fff",
                color: "#000",
                border: "2px solid #000"
              }}
              onClick={onNavigateProfile}
            >
              Completa tu perfil
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// Deterministic pseudo-random from event id (0-1 range)
function seedFromId(id) {
  let hash = 0;
  for (let i = 0; i < (id || "").length; i++) {
    hash = ((hash << 5) - hash) + id.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash % 1000) / 1000;
}

// Card component for events grid
// sizeFactor: explicit scale (e.g. 0.7 for featured). If omitted, uses seed-based random scale.
function EventPostItCard({ event, isLoggedIn, sizeFactor: externalScale }) {
  const seed = seedFromId(event._id);
  const rotation = externalScale != null ? 0 : (seed - 0.5) * 4;
  const factor = externalScale ?? (0.88 + seed * 0.24);
  const s = (px) => `${Math.round(px * factor)}px`;

  const getCardGradient = () => {
    if (event.category === "Partido") {
      return "linear-gradient(135deg, #A9FF68, #FF8989)";
    }
    if (event.category === "Evento") {
      return "linear-gradient(135deg, #145277, #83D0CB)";
    }
    if (event.category === "Social") {
      return "linear-gradient(135deg, #84FFC9, #AAB2FF, #ECA0FF)";
    }
    return "linear-gradient(135deg, #e0e0e0, #f5f5f5)";
  };

  const isEvento = event.category === "Evento";
  const cardWidth = isEvento ? 280 : 400;
  const cardHeight = isEvento ? 497 : 250;

  const currentParticipants = event.participantCount ?? ((event.participants?.length || 0) + (event.manualParticipants?.length || 0));
  const maxParticipants = event.maxParticipants || 10;

  const formatDate = (dateString) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    const meses = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
    return `${date.getDate()} de ${meses[date.getMonth()]}`;
  };

  const formatTime = (dateString) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  };

  const cardStyles = {
    card: {
      width: s(cardWidth),
      height: s(cardHeight),
      background: getCardGradient(),
      borderRadius: s(20),
      padding: s(25),
      position: "relative",
      border: `${Math.max(2, Math.round(3 * factor))}px solid #333`,
      display: "flex",
      flexDirection: "column",
      justifyContent: "flex-start",
      overflow: "hidden",
      cursor: "pointer",
      boxSizing: "border-box",
      transform: rotation ? `rotate(${rotation}deg)` : undefined
    },
    topSection: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "flex-start",
      gap: s(8)
    },
    titleContainer: {
      display: "flex",
      flexDirection: "column",
      alignItems: "flex-start",
      textAlign: "left",
      minWidth: 0
    },

    titleLine: {
      // La tarjeta de "Evento" es angosta (tipo afiche): título más chico para que no empuje el contador
      fontSize: s(isEvento ? 34 : 44),
      overflowWrap: "break-word",
      hyphens: "auto",
      fontWeight: 900,
      color: "#000",
      lineHeight: 1.1,
      textAlign: "left",
      fontFamily: '"Bricolage Grotesque", system-ui, sans-serif'
    }
,
    rating: {
      fontSize: s(24),
      fontWeight: "bold",
      color: "#000",
      fontFamily: '"Bricolage Grotesque", system-ui, sans-serif',
      whiteSpace: "nowrap",
      marginLeft: s(10)
    },
    bottomSection: {
      display: "flex",
      flexDirection: isEvento ? "column" : "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      gap: s(isEvento ? 6 : 16),
      fontSize: s(16),
      fontWeight: "bold",
      fontFamily: '"Bricolage Grotesque", system-ui, sans-serif',
      color: "#000"
    },
    blurred: {
      filter: "blur(5px)",
      userSelect: "none",
      pointerEvents: "none"
    },
    stampOverlay: {
      position: "absolute",
      top: "50%",
      left: "50%",
      transform: "translate(-50%, -50%) rotate(-15deg)",
      width: "70%",
      opacity: 0.6,
      pointerEvents: "none",
      zIndex: 2
    }
  };

  return (
    <div style={cardStyles.card}>
      {!isLoggedIn && (
        <img
          src="/assets/stamp.png"
          alt=""
          style={cardStyles.stampOverlay}
        />
      )}

      {/* Tarjeta angosta (Evento): el sello y el contador van en una fila, y el título usa todo el ancho */}
      {isEvento && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: s(8), marginBottom: s(10) }}>
          {event.promocionado ? (
            <div style={{ background: "#000", color: "#fff", fontSize: s(13), fontWeight: 800, letterSpacing: "0.06em", padding: `${s(3)} ${s(9)}`, borderRadius: s(6), fontFamily: '"Bricolage Grotesque", system-ui, sans-serif' }}>
              PROMOCIONADO
            </div>
          ) : <span />}
          <div style={{ ...cardStyles.rating, marginLeft: 0 }}>{currentParticipants}/{maxParticipants}</div>
        </div>
      )}
      <div style={cardStyles.topSection}>
        <div style={cardStyles.titleContainer}>
          {event.promocionado && !isEvento && (
            <div style={{ background: "#000", color: "#fff", fontSize: s(13), fontWeight: 800, letterSpacing: "0.06em", padding: `${s(3)} ${s(9)}`, borderRadius: s(6), marginBottom: s(10), fontFamily: '"Bricolage Grotesque", system-ui, sans-serif' }}>
              PROMOCIONADO
            </div>
          )}
          {event.category === "Partido" && (
            <>
              <div style={cardStyles.titleLine}>Partido de</div>
              <div style={{ ...cardStyles.titleLine, fontSize: s(40) }}>
                {event.title.replace("Partido de ", "")}
              </div>
            </>
          )}

          {event.category !== "Partido" && (
            <div style={cardStyles.titleLine}>{event.title}</div>
          )}

          {event.subcategory && (
            <div style={{ ...cardStyles.titleLine, fontSize: s(28), marginTop: s(4), fontWeight: 999 }}>
              {/^\d+$/.test(event.subcategory) ? `Para ${event.subcategory} personas`
                : /^\d+-\d+$/.test(event.subcategory) ? `${event.subcategory.replace("-", "–")} personas`
                : event.subcategory}
            </div>
          )}
        </div>
        {!isEvento && <div style={cardStyles.rating}>{currentParticipants}/{maxParticipants}</div>}
      </div>
      <div style={{ flexGrow: 1 }} />

      {/* Sin sesión: de qué trata, la comuna y cuántos van. El lugar exacto y la hora, al iniciar sesión. */}
      {/* En un promocionado el lugar es un local: se muestra su nombre y el precio (es lo que se promociona). */}
      {!isLoggedIn && event.comuna && (
        <div style={{ ...cardStyles.bottomSection, marginBottom: s(6), position: "relative", zIndex: 3 }}>
          <div>
            <div>📍 {event.promocionado && event.location ? `${event.location}, ${event.comuna}` : event.comuna}</div>
            {event.promocionado && <div>{textoPrecio(event)}</div>}
          </div>
        </div>
      )}

      <div style={{ ...cardStyles.bottomSection, ...(isLoggedIn ? {} : cardStyles.blurred) }}>
        {/* Sin sesión, el promocionado ya mostró arriba el local y el precio */}
        {(isLoggedIn || !event.promocionado) ? (
          <div>
            {event.location && <div>{event.location}</div>}
            <div>{textoPrecio(event)}</div>
          </div>
        ) : <div />}

        {event.date && (
          <div style={{ textAlign: isEvento ? "left" : "right", whiteSpace: "nowrap" }}>
            <div>{formatDate(event.date)}</div>
            <div>{formatTime(event.date)} hs</div>
          </div>
        )}
      </div>
    </div>
  );
}

// "$15.000 por persona" / "Gratis". En los promocionados el precio lo cobra el local.
function textoPrecio(event) {
  if (!(event.cost > 0)) return "Gratis";
  return `$${Number(event.cost).toLocaleString("es-CL")} ${event.promocionado ? "· se paga en el local" : "por persona"}`;
}

// ¿El usuario puede unirse a este evento según su restricción de género?
// Misma regla que POST /api/events/:id/join en el backend. Sin sesión o sin género: se muestra todo.
function puedeUnirsePorGenero(ev, user) {
  const restriccion = ev.restriccionGenero || "Mixto";
  if (restriccion === "Mixto" || !user?.genero) return true;
  if (restriccion === "Solo hombres") return user.genero === "Hombre";
  if (restriccion === "Solo mujeres") return user.genero === "Mujer";
  return true;
}

// Solo aceptamos rutas internas en ?next= (evita redirigir a otro sitio con un link armado)
function safeNext(raw) {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return null;
  return raw;
}


export default function HomePage() {
  const { auth, logout, fetchWithAuth } = useContext(AuthContext);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [filterComuna, setFilterComuna] = useState(null);
  const [filterCuando, setFilterCuando] = useState(null);
  const [filterTipo, setFilterTipo] = useState(null);
  const [filterPersonas, setFilterPersonas] = useState(null);
  const [filterGenero, setFilterGenero] = useState(null);
  const [openFilter, setOpenFilter] = useState(null);
  const [showFilters, setShowFilters] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState("Gran Concepción");
  const [showRegionPicker, setShowRegionPicker] = useState(false);
  const [heroPhrase, setHeroPhrase] = useState(0);
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const notifRef = useRef(null);
  const navigate = useNavigate();
  // Ruta a la que volver después de iniciar sesión (link compartido o tarjeta tocada sin sesión)
  const [pendingNext, setPendingNext] = useState(() => safeNext(new URLSearchParams(window.location.search).get("next")));

  // Si llegó con ?next= y sin sesión (p.ej. abrió un link de evento), abrir el login de inmediato
  useEffect(() => {
    if (pendingNext && !auth) setShowLoginModal(true);
  }, []);

  const heroTexts = [
    "Hagamos algo. Descubre cientos de eventos.",
    "Y si jugamos un partido de voley? o jugamos cartas?",
    "Descubre planes hoy o arma el tuyo en menos de un minuto"
  ];

  useEffect(() => {
    const interval = setInterval(() => {
      setHeroPhrase(prev => (prev + 1) % 3);
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  // Filter categories for combinable search
  const filterCategories = {
    comuna: {
      label: "Dónde",
      options: (REGIONES.find(r => r.nombre === selectedRegion) || REGIONES[0]).comunas
    },
    cuando: {
      label: "Cuándo",
      options: ["Próximas 3h", "Hoy", "Mañana", "Este finde"]
    },
    tipo: {
      label: "Tipo",
      options: ["Deporte", "Juegos de mesa", "Un local", "Aire libre", "Clases"]
    },
    personas: {
      label: "Personas",
      options: ["Menos de 5", "Hasta 14", "Hasta 22"]
    }
  };

  const hasActiveFilters = filterComuna || filterCuando || filterTipo || filterPersonas;

  // Maps compartidos para los filtros combinables
  const filterStateMap = { comuna: filterComuna, cuando: filterCuando, tipo: filterTipo, personas: filterPersonas };
  const filterSetterMap = { comuna: setFilterComuna, cuando: setFilterCuando, tipo: setFilterTipo, personas: setFilterPersonas };

  const regionOptions = REGIONES;

  // Mobile detection
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Fetch notifications + real-time via Socket.IO
  useEffect(() => {
    if (!auth) return;
    const fetchNotifications = async () => {
      try {
        const res = await fetchWithAuth(`${API_URL}/api/notifications`);
        if (res.ok) {
          const data = await res.json();
          setNotifications(data);
        }
      } catch (err) {
        console.error("Error fetching notifications:", err);
      }
    };
    fetchNotifications();

    // Real-time notifications via socket (el JWT identifica al usuario en el handshake)
    const socket = io(API_URL, { auth: { token: auth.token } });
    socket.emit("join-user");
    socket.on("new-notification", (notification) => {
      setNotifications(prev => [notification, ...prev]);
    });

    return () => {
      socket.disconnect();
    };
  }, [auth]);

  const unreadCount = notifications.filter(n => !n.read).length;

  const handleMarkAllRead = async () => {
    try {
      await fetchWithAuth(`${API_URL}/api/notifications/read-all`, { method: "PUT" });
      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    } catch (err) {
      console.error("Error marking notifications read:", err);
    }
  };

  // Close notification panel on outside click
  useEffect(() => {
    const handleClickOutsideNotif = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutsideNotif);
    return () => document.removeEventListener("mousedown", handleClickOutsideNotif);
  }, []);

  const isLoggedIn = !!auth;
  const userName = auth?.user?.nombre || "Usuario";
  const menuRef = useRef(null);

  // Available events: not past, not full, and the user can join them (gender restriction)
  const abierto = (ev) => {
    if (ev.date && new Date(ev.date) < new Date()) return false;
    const total = ev.participantCount ?? ((ev.participants?.length || 0) + (ev.manualParticipants?.length || 0));
    if (total >= ev.maxParticipants) return false;
    if (!puedeUnirsePorGenero(ev, auth?.user)) return false;
    return true;
  };
  // Los promocionados (talleres en locales) van en su propio carrusel, no en la grilla ni en el destacado
  const availableEvents = events.filter((ev) => !ev.promocionado && abierto(ev));
  const promoEvents = events.filter((ev) => ev.promocionado && abierto(ev));
  const promoRef = useRef(null);
  const moverPromo = (dir) => promoRef.current?.scrollBy({ left: dir * promoRef.current.clientWidth * 0.8, behavior: "smooth" });
  // Las flechas solo aparecen si las tarjetas no caben en el ancho
  const [promoDesborda, setPromoDesborda] = useState(false);
  useEffect(() => {
    const el = promoRef.current;
    if (!el) { setPromoDesborda(false); return; }
    const medir = () => setPromoDesborda(el.scrollWidth > el.clientWidth + 4);
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [promoEvents.length, isMobile]);

  const filteredEvents = availableEvents.filter((ev) => {
    // Filter by comuna
    if (filterComuna && !ev.comuna?.toLowerCase().includes(filterComuna.toLowerCase())) return false;

    // Filter by cuando (time range)
      if (filterCuando) {
        if (!ev.date) return false;
        const eventDate = new Date(ev.date);
        const now = new Date();

        if (filterCuando === "Próximas 3h") {
          const diffMs = eventDate.getTime() - now.getTime();
          const threeHoursMs = 3 * 60 * 60 * 1000;
          if (diffMs < 0 || diffMs > threeHoursMs) return false;
        } else if (filterCuando === "Hoy") {
          if (eventDate.toDateString() !== now.toDateString()) return false;
        } else if (filterCuando === "Mañana") {
          const tomorrow = new Date(now);
          tomorrow.setDate(now.getDate() + 1);
          if (eventDate.toDateString() !== tomorrow.toDateString()) return false;
        } else if (filterCuando === "Este finde") {
          const dayOfWeek = now.getDay(); // 0=Dom, 1=Lun ... 5=Vie, 6=Sab
          const weekendStart = new Date(now);
          const weekendEnd = new Date(now);
          if (dayOfWeek === 5 || dayOfWeek === 6 || dayOfWeek === 0) {
            // Ya estamos en el finde: mostrar desde ahora hasta el domingo al final del dia
            const daysToSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
            weekendEnd.setDate(now.getDate() + daysToSunday);
            weekendEnd.setHours(23, 59, 59, 999);
          } else {
            // Semana: mostrar el proximo finde completo (Vie-Dom)
            const daysToFriday = 5 - dayOfWeek;
            weekendStart.setDate(now.getDate() + daysToFriday);
            weekendStart.setHours(0, 0, 0, 0);
            weekendEnd.setDate(now.getDate() + daysToFriday + 2);
            weekendEnd.setHours(23, 59, 59, 999);
          }
          if (eventDate < weekendStart || eventDate > weekendEnd) return false;
        }
      }

    // Filter by tipo
    if (filterTipo) {
      const combined = `${ev.title} ${ev.description} ${ev.location}`.toLowerCase();
      if (filterTipo === "Deporte" && ev.category !== "Partido") return false;
      if (filterTipo === "Juegos de mesa" && ev.category !== "Social") return false;
      if (filterTipo === "Un local" && !["bar", "cafetería", "cafe", "café", "tienda", "restaurant", "pub"].some(k => combined.includes(k))) return false;
      if (filterTipo === "Aire libre" && !["parque", "cancha", "playa", "plaza", "aire libre"].some(k => combined.includes(k))) return false;
      if (filterTipo === "Clases" && !["clase", "taller", "curso", "workshop", "charla"].some(k => combined.includes(k))) return false;
    }

    // Filter by personas (maxParticipants)
    if (filterPersonas) {
      if (filterPersonas === "Menos de 5" && ev.maxParticipants >= 5) return false;
      if (filterPersonas === "Hasta 14" && ev.maxParticipants > 14) return false;
      if (filterPersonas === "Hasta 22" && ev.maxParticipants > 22) return false;
    }

    // Filter by gender restriction
    if (filterGenero && (ev.restriccionGenero || "Mixto") !== filterGenero) return false;

    return true;
  });

  // Rotate featured event card every 5 seconds (only available events)
  useEffect(() => {
    if (availableEvents.length === 0) return;
    setFeaturedIndex(0);
    const interval = setInterval(() => {
      setFeaturedIndex(prev => (prev + 1) % availableEvents.length);
    }, 5000);
    return () => clearInterval(interval);
  }, [availableEvents.length]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setShowUserMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    setFilterGenero(null);
    fetchEvents();
  }, [auth]);

  const fetchEvents = async () => {
    try {
      // El backend responde paginado { events, total, page, pages }: traemos todas las páginas
      // (tope de seguridad: 10 páginas de 100 = 1.000 eventos futuros)
      const all = [];
      let page = 1;
      let pages = 1;
      do {
        // Con sesión, el backend manda el lugar exacto; sin sesión, solo la comuna
        const res = await fetchWithAuth(`${API_URL}/api/events?page=${page}&limit=100`);
        const data = await res.json();
        if (Array.isArray(data)) { all.push(...data); break; }
        all.push(...(data.events || []));
        pages = data.pages || 1;
        page++;
      } while (page <= pages && page <= 10);
      setEvents(all);
    } catch (error) {
      console.error("Error fetching events:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleCardClick = (eventId) => {
    // El detalle del evento es público: sin sesión se ve la versión resumida y se pide login para unirse
    navigate(`/event/${eventId}`);
  };

  const handleLoginSuccess = () => {
    setShowLoginModal(false);
    if (pendingNext) {
      window.location.href = pendingNext;
    } else {
      window.location.reload();
    }
  };

  const styles = {
    wrapper: {
      minHeight: "100vh",
      backgroundImage: "url('/assets/distorted-grid-line-png-pattern.jpg')",
      backgroundSize: "cover",
      backgroundPosition: "center",
      backgroundAttachment: "fixed",
      backgroundColor: "#e8e8e8"
    },
    topBar: {
      position: "sticky",
      top: 0,
      zIndex: 50,
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      padding: "10px 40px",
      background: "rgba(255,255,255,0.9)",
      borderBottom: "3px solid #333"
    },
    logo: {
      fontSize: "28px",
      fontWeight: 900,
      fontFamily: '"Bricolage Grotesque", system-ui, sans-serif',
      color: "#000"
    },
    authButton: {
      background: "#000",
      color: "#fff",
      border: "none",
      padding: "10px 25px",
      borderRadius: "8px",
      fontSize: "16px",
      fontWeight: "bold",
      cursor: "pointer",
      fontFamily: '"Bricolage Grotesque", system-ui, sans-serif'
    },
    userMenuWrapper: {
      position: "relative"
    },
    welcomeBtn: {
      background: "none",
      border: "none",
      fontSize: "18px",
      fontWeight: 700,
      cursor: "pointer",
      fontFamily: '"Bricolage Grotesque", system-ui, sans-serif',
      color: "#000",
      padding: "8px 0"
    },
    dropdown: {
      position: "absolute",
      top: "100%",
      right: 0,
      marginTop: "8px",
      background: "#fff",
      border: "3px solid #333",
      borderRadius: "12px",
      boxShadow: "4px 4px 0 #000",
      minWidth: "220px",
      zIndex: 100,
      overflow: "hidden"
    },
    dropdownItem: {
      display: "block",
      width: "100%",
      padding: "14px 20px",
      background: "none",
      border: "none",
      borderBottom: "1px solid #eee",
      fontSize: "16px",
      fontWeight: 600,
      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
      cursor: "pointer",
      textAlign: "left",
      color: "#333"
    },
    dropdownItemLast: {
      display: "block",
      width: "100%",
      padding: "14px 20px",
      background: "none",
      border: "none",
      fontSize: "16px",
      fontWeight: 600,
      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
      cursor: "pointer",
      textAlign: "left",
      color: "#ff4444"
    },
    content: {
      padding: "40px"
    },
    header: {
      textAlign: "center",
      marginBottom: "20px"
    },
    title: {
      fontSize: isMobile ? "28px" : "42px",
      fontWeight: 900,
      marginBottom: "10px",
      color: "#000",
      fontFamily: '"Bricolage Grotesque", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      lineHeight: 1.2,
      maxWidth: "600px",
      margin: "0 auto 10px"
    },
    buttonContainer: {
      display: "flex",
      flexDirection: isMobile ? "column" : "row",
      gap: isMobile ? "12px" : "15px",
      justifyContent: "center",
      alignItems: "center",
      marginTop: "25px"
    },
    btnPrimary: {
      padding: "14px 30px",
      background: "#000",
      color: "#fff",
      border: "3px solid #000",
      borderRadius: "0px",
      fontSize: "16px",
      cursor: "pointer",
      fontWeight: "bold",
      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
      boxShadow: "3px 3px 0 #333",
      textTransform: "uppercase"
    },
    btnSecondary: {
      padding: "14px 30px",
      background: "#fff",
      color: "#000",
      border: "3px solid #000",
      borderRadius: "0px",
      fontSize: "16px",
      cursor: "pointer",
      fontWeight: "bold",
      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
      boxShadow: "none",
      textTransform: "uppercase"
    },
    filterSection: {
      maxWidth: isMobile ? "100%" : "600px",
      margin: "0 auto 30px",
      padding: "0 10px"
    },
    filterTitlesRow: {
      display: "flex",
      justifyContent: "center",
      gap: isMobile ? "8px" : "12px",
      marginBottom: "14px"
    },
    filterTitle: (isOpen, hasValue) => ({
      padding: isMobile ? "10px 16px" : "12px 22px",
      borderRadius: "25px",
      border: hasValue ? "2px solid #000" : "2px solid #bbb",
      fontSize: isMobile ? "14px" : "15px",
      fontWeight: 800,
      fontFamily: '"Bricolage Grotesque", system-ui, sans-serif',
      cursor: "pointer",
      transition: "all 0.15s ease",
      background: hasValue ? "#000" : isOpen ? "#f0f0f0" : "#fff",
      color: hasValue ? "#fff" : "#000",
      whiteSpace: "nowrap"
    }),
    filterOptionsRow: {
      display: "flex",
      gap: "8px",
      justifyContent: "center",
      flexWrap: "wrap",
      marginBottom: "10px"
    },
    filterChip: {
      padding: isMobile ? "8px 14px" : "10px 18px",
      borderRadius: "20px",
      border: "2px solid #333",
      fontSize: isMobile ? "13px" : "14px",
      fontWeight: 600,
      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
      cursor: "pointer",
      transition: "all 0.15s ease",
      background: "#fff",
      color: "#000",
      whiteSpace: "nowrap"
    },
    filterChipActive: {
      padding: isMobile ? "8px 14px" : "10px 18px",
      borderRadius: "20px",
      border: "2px solid #000",
      fontSize: isMobile ? "13px" : "14px",
      fontWeight: 600,
      fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive',
      cursor: "pointer",
      transition: "all 0.15s ease",
      background: "#000",
      color: "#fff",
      whiteSpace: "nowrap"
    },
    eventsSection: {
      marginTop: "40px"
    },
    sectionTitle: {
      fontSize: "32px",
      fontWeight: 900,
      marginBottom: "30px",
      color: "#000",
      fontFamily: '"Bricolage Grotesque", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      textTransform: "uppercase"
    },
    eventsGrid: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fill, minmax(280px, auto))",
      gap: "30px",
      justifyContent: "center",
      justifyItems: "center",
      alignItems: "start"
    },
    emptyState: {
      textAlign: "center",
      padding: "60px 20px",
      color: "#666"
    },
    loadingMessage: {
      textAlign: "center",
      fontSize: "24px",
      fontWeight: 900,
      color: "#000",
      padding: "100px 40px",
      fontFamily: '"Bricolage Grotesque", system-ui, sans-serif'
    }
  };

  if (loading) {
    return (
      <div style={styles.wrapper}>
        <div style={styles.loadingMessage}>Cargando eventos...</div>
      </div>
    );
  }

  return (
    <div style={styles.wrapper}>
      {/* Login Modal */}
      {showLoginModal && (
        <LoginModal
          onClose={() => { setShowLoginModal(false); setPendingNext(null); }}
          onLoginSuccess={handleLoginSuccess}
          onNavigateProfile={() => {
            setShowLoginModal(false);
            navigate("/profile");
          }}
        />
      )}

      {/* Top Bar */}
      <div style={styles.topBar}>
        <div style={styles.logo}>Kiu</div>

        {/* Region selector */}
        <span style={{ position: "relative", display: "inline-block" }}>
          <button
            onClick={() => setShowRegionPicker(!showRegionPicker)}
            style={{
              fontSize: isMobile ? "14px" : "16px",
              fontWeight: 800,
              fontFamily: '"Bricolage Grotesque", system-ui, sans-serif',
              background: "#000",
              color: "#fff",
              border: "none",
              borderRadius: "20px",
              padding: isMobile ? "6px 14px" : "8px 18px",
              cursor: "pointer",
              whiteSpace: "nowrap"
            }}
          >
            {selectedRegion} ▾
          </button>
          {showRegionPicker && (
            <div style={{
              position: "absolute",
              top: "100%",
              left: "50%",
              transform: "translateX(-50%)",
              marginTop: "8px",
              background: "#fff",
              border: "3px solid #000",
              borderRadius: "14px",
              boxShadow: "4px 4px 0 #000",
              zIndex: 100,
              overflow: "hidden",
              minWidth: "220px"
            }}>
              {regionOptions.map((region) => (
                <button
                  key={region.nombre}
                  disabled={!region.activa}
                  onClick={() => {
                    if (!region.activa) return;
                    setSelectedRegion(region.nombre);
                    setFilterComuna(null); // las comunas cambian con la región
                    setShowRegionPicker(false);
                  }}
                  style={{
                    display: "block",
                    width: "100%",
                    padding: "14px 20px",
                    background: selectedRegion === region.nombre ? "#f0f0f0" : "#fff",
                    border: "none",
                    borderBottom: "1px solid #eee",
                    fontSize: "15px",
                    fontWeight: selectedRegion === region.nombre ? 800 : 600,
                    fontFamily: '"Bricolage Grotesque", system-ui, sans-serif',
                    cursor: region.activa ? "pointer" : "default",
                    textAlign: "left",
                    color: region.activa ? "#000" : "#999"
                  }}
                >
                  {region.nombre}
                  {!region.activa && <span style={{ fontSize: "12px", fontWeight: 600, marginLeft: "8px" }}>Próximamente</span>}
                </button>
              ))}
            </div>
          )}
        </span>

        {isLoggedIn ? (
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            {/* Notification Bell */}
            <div ref={notifRef} style={{ position: "relative" }}>
              <button
                onClick={() => setShowNotifications(!showNotifications)}
                style={{ background: "none", border: "none", cursor: "pointer", fontSize: "22px", position: "relative", padding: "4px" }}
              >
                &#128276;
                {unreadCount > 0 && (
                  <span style={{
                    position: "absolute", top: "-2px", right: "-4px",
                    background: "#ff4444", color: "#fff", borderRadius: "50%",
                    width: "18px", height: "18px", fontSize: "11px",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontWeight: "bold", fontFamily: '"Bricolage Grotesque", system-ui, sans-serif'
                  }}>{unreadCount}</span>
                )}
              </button>
              {showNotifications && (
                <div style={{
                  position: "absolute", top: "100%", right: 0, marginTop: "8px",
                  background: "#fff", border: "3px solid #000", borderRadius: "12px",
                  boxShadow: "4px 4px 0 #000", width: isMobile ? "280px" : "340px",
                  maxHeight: "400px", overflowY: "auto", zIndex: 1000
                }}>
                  <div style={{
                    display: "flex", justifyContent: "space-between", alignItems: "center",
                    padding: "12px 16px", borderBottom: "2px solid #eee"
                  }}>
                    <span style={{ fontWeight: 900, fontSize: "16px", fontFamily: '"Bricolage Grotesque", system-ui, sans-serif' }}>Notificaciones</span>
                    {unreadCount > 0 && (
                      <button
                        onClick={handleMarkAllRead}
                        style={{ background: "none", border: "none", cursor: "pointer", fontSize: "12px", color: "#666", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive' }}
                      >Marcar todas leidas</button>
                    )}
                  </div>
                  {notifications.length === 0 ? (
                    <div style={{ padding: "20px", textAlign: "center", color: "#666", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive' }}>
                      No hay notificaciones
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n._id}
                        onClick={() => { setShowNotifications(false); if (n.event?._id) navigate(`/event/${n.event._id}`); }}
                        style={{
                          padding: "12px 16px", cursor: "pointer",
                          borderBottom: "1px solid #eee",
                          background: n.read ? "#fff" : "#f0f7ff",
                          transition: "background 0.2s"
                        }}
                      >
                        <div style={{ fontSize: "14px", fontWeight: n.read ? "normal" : "bold", fontFamily: '"Bricolage Grotesque", system-ui, sans-serif' }}>
                          {n.message}
                        </div>
                        <div style={{ fontSize: "11px", color: "#999", marginTop: "4px", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive' }}>
                          {new Date(n.createdAt).toLocaleDateString("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            <div ref={menuRef} style={styles.userMenuWrapper}>
              <button
                style={styles.welcomeBtn}
                onClick={() => setShowUserMenu(!showUserMenu)}
              >
                {auth?.user?.genero === "Mujer" ? "Bienvenida" : "Bienvenido"}, {userName} ▾
              </button>
            {showUserMenu && (
              <div style={styles.dropdown}>
                <button
                  style={styles.dropdownItem}
                  onClick={() => { setShowUserMenu(false); navigate("/profile"); }}
                >
                  Mi perfil
                </button>
                <button
                  style={styles.dropdownItem}
                  onClick={() => { setShowUserMenu(false); navigate("/my-events"); }}
                >
                  Mis eventos
                </button>
                <button
                  style={styles.dropdownItemLast}
                  onClick={() => { setShowUserMenu(false); logout(); }}
                >
                  Cerrar sesion
                </button>
              </div>
            )}
          </div>
          </div>
        ) : (
          <button style={styles.authButton} onClick={() => setShowLoginModal(true)}>
            Iniciar Sesion
          </button>
        )}
      </div>

      {/* Keyframe for progress bar */}
      <style>{`
        @keyframes shrinkBar {
          from { width: 100%; }
          to { width: 0%; }
        }
        @keyframes fadeInCard {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      {/* Content */}
      <div style={styles.content}>
        <div style={styles.header}>
          <h1 style={styles.title} key={`hero-${heroPhrase}`}>{heroTexts[heroPhrase]}</h1>

          {/* Featured event card carousel */}
          {availableEvents.length > 0 && (() => {
            const feat = availableEvents[featuredIndex % availableEvents.length];
            if (!feat) return null;
            return (
              <div style={{ display: "flex", justifyContent: "center", margin: "24px auto 0" }}>
                <div
                  key={`feat-${featuredIndex}`}
                  style={{
                    position: "relative",
                    animation: "fadeInCard 0.3s ease"
                  }}
                  onClick={() => handleCardClick(feat._id)}
                >
                  <EventPostItCard event={feat} isLoggedIn={isLoggedIn} sizeFactor={0.7} />
                  {/* Progress bar countdown */}
                  <div style={{
                    position: "absolute",
                    bottom: 0,
                    left: 0,
                    right: 0,
                    height: "4px",
                    background: "rgba(0,0,0,0.1)",
                    borderRadius: "0 0 14px 14px",
                    overflow: "hidden"
                  }}>
                    <div style={{
                      height: "100%",
                      background: "#000",
                      animation: "shrinkBar 5s linear forwards"
                    }} />
                  </div>
                </div>
              </div>
            );
          })()}

          <div style={styles.buttonContainer}>
            <button
              style={styles.btnPrimary}
              onClick={() => { setShowFilters(true); document.getElementById("events-section")?.scrollIntoView({ behavior: "smooth" }); }}
            >
              Explorar Eventos
            </button>
            {isLoggedIn ? (
              <button
                style={styles.btnSecondary}
                onClick={() => navigate("/create-event")}
              >
                Crear Evento
              </button>
            ) : (
              <button
                style={styles.btnSecondary}
                onClick={() => setShowLoginModal(true)}
              >
                Iniciar Sesion
              </button>
            )}
          </div>
        </div>

        {/* Talleres y eventos promocionados */}
        {promoEvents.length > 0 && (
          <section aria-label="Talleres y eventos" style={{ marginTop: "32px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "12px" }}>
              <h2 style={{ margin: 0, fontSize: isMobile ? "22px" : "28px", fontWeight: 900, fontFamily: '"Bricolage Grotesque", system-ui, sans-serif', color: "#000" }}>
                Talleres y eventos
              </h2>
              {!isMobile && promoDesborda && (
                <div style={{ display: "flex", gap: "8px" }}>
                  {[[-1, "←", "Anteriores"], [1, "→", "Siguientes"]].map(([dir, flecha, label]) => (
                    <button key={dir} type="button" aria-label={label} onClick={() => moverPromo(dir)}
                      style={{ width: "40px", height: "40px", border: "3px solid #000", background: "#fff", boxShadow: "3px 3px 0 #000", fontSize: "18px", fontWeight: 900, cursor: "pointer" }}>
                      {flecha}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div ref={promoRef} style={{ display: "flex", gap: isMobile ? "12px" : "20px", overflowX: "auto", scrollSnapType: "x mandatory", WebkitOverflowScrolling: "touch", padding: "4px 4px 14px", scrollbarWidth: "thin" }}>
              {promoEvents.map((ev) => (
                <div key={ev._id} data-promo-card style={{ flex: "0 0 auto", scrollSnapAlign: "start", cursor: "pointer" }} onClick={() => handleCardClick(ev._id)}>
                  <EventPostItCard event={ev} isLoggedIn={isLoggedIn} sizeFactor={isMobile ? 0.58 : 0.72} />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Events Grid */}
        <div style={styles.eventsSection} id="events-section">
          {/* Combinable filters */}
          {showFilters && <div style={styles.filterSection}>
            {/* Gender chips - always visible at top */}
            <div style={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: "8px",
              marginBottom: "16px",
              flexWrap: "wrap"
            }}>
              <span style={{
                fontSize: isMobile ? "12px" : "13px",
                fontWeight: 800,
                fontFamily: '"Bricolage Grotesque", system-ui, sans-serif',
                color: "#666",
                marginRight: "2px"
              }}>Para:</span>
              {[
                { label: "Hombres", value: "Solo hombres" },
                { label: "Mujeres", value: "Solo mujeres" },
                { label: "Mixto", value: "Mixto" }
              ].map(opt => {
                const isSelected = filterGenero === opt.value;
                return (
                  <button
                    key={opt.value}
                    style={{
                      padding: isMobile ? "6px 14px" : "7px 16px",
                      borderRadius: "20px",
                      border: isSelected ? "2px solid #000" : "2px solid #ccc",
                      background: isSelected ? "#000" : "#fff",
                      color: isSelected ? "#fff" : "#888",
                      fontSize: isMobile ? "13px" : "14px",
                      fontWeight: 700,
                      fontFamily: '"Bricolage Grotesque", system-ui, sans-serif',
                      cursor: "pointer",
                      transition: "all 0.15s ease"
                    }}
                    onClick={() => setFilterGenero(prev => prev === opt.value ? null : opt.value)}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Filter title buttons in a row */}
            <div style={styles.filterTitlesRow}>
              {Object.entries(filterCategories).map(([key, cat]) => {
                const current = filterStateMap[key];
                const setter = filterSetterMap[key];
                return (
                  <div key={key} style={{ display: "inline-flex", alignItems: "stretch" }}>
                    <button
                      style={{
                        ...styles.filterTitle(openFilter === key, !!current),
                        borderRadius: current ? "25px 0 0 25px" : "25px",
                      }}
                      onClick={() => setOpenFilter(openFilter === key ? null : key)}
                    >
                      {cat.label}{current ? `: ${current}` : ""}
                    </button>
                    {current && (
                      <button
                        style={{
                          padding: isMobile ? "10px 11px" : "12px 13px",
                          background: "#000",
                          color: "#fff",
                          border: "2px solid #000",
                          borderLeft: "1px solid rgba(255,255,255,0.25)",
                          borderRadius: "0 25px 25px 0",
                          cursor: "pointer",
                          fontSize: "16px",
                          fontWeight: 900,
                          lineHeight: 1,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center"
                        }}
                        onClick={() => {
                          setter(null);
                          if (openFilter === key) setOpenFilter(null);
                        }}
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Expanded options for the active filter */}
            {openFilter && (() => {
              const cat = filterCategories[openFilter];
              const current = filterStateMap[openFilter];
              const setter = filterSetterMap[openFilter];
              return (
                <div style={styles.filterOptionsRow}>
                  {cat.options.map((opt) => (
                    <button
                      key={opt}
                      style={current === opt ? styles.filterChipActive : styles.filterChip}
                      onClick={() => {
                        setter(current === opt ? null : opt);
                      }}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              );
            })()}

            {hasActiveFilters && (
              <div style={{ textAlign: "center", marginTop: "4px" }}>
                <button
                  style={{ background: "none", border: "none", cursor: "pointer", fontSize: "13px", color: "#666", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive', textDecoration: "underline" }}
                  onClick={() => { setFilterComuna(null); setFilterCuando(null); setFilterTipo(null); setFilterPersonas(null); setFilterGenero(null); setOpenFilter(null); }}
                >
                  Limpiar filtros
                </button>
              </div>
            )}
          </div>}

          {filteredEvents.length === 0 ? (
            <div style={styles.emptyState}>
              <p style={{ fontSize: "18px", fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive' }}>
                {hasActiveFilters
                  ? "No hay eventos con esos filtros. Proba con otra combinacion."
                  : "No hay eventos aun. Se el primero en crear uno."}
              </p>
            </div>
          ) : (
            <div style={styles.eventsGrid}>
              {filteredEvents.map(event => (
                <div
                  key={event._id}
                  onClick={() => handleCardClick(event._id)}
                >
                  <EventPostItCard event={event} isLoggedIn={isLoggedIn} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Pie: términos y privacidad */}
      <footer style={{ textAlign: "center", padding: "24px 16px 32px", fontSize: "13px", fontFamily: '"Bricolage Grotesque", system-ui, sans-serif', color: "#333" }}>
        <Link to="/terminos" style={{ color: "#333" }}>Términos</Link>
        {" · "}
        <Link to="/privacidad" style={{ color: "#333" }}>Privacidad</Link>
        <div style={{ marginTop: "8px", fontSize: "11px", color: "#666" }}>
          Algunas canchas: © colaboradores de <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" style={{ color: "#666" }}>OpenStreetMap</a>
        </div>
      </footer>
    </div>
  );
}
