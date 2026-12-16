import React, { useContext, useEffect, useRef, useState } from "react";
import { AuthContext } from "../context/AuthContext";
import { API_URL } from "../config/api";

// Verificación del teléfono con un código SMS (Firebase Phone Auth).
// 1. Kiu autoriza el intento (límites, número no usado en otra cuenta).
// 2. Firebase manda el SMS. 3. La persona escribe el código.
// 4. Firebase entrega un token que el backend comprueba y guarda el número como verificado.
// Firebase se carga solo cuando alguien empieza a verificar, para no hacer más pesada la app.

const FIREBASE_CONFIG = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};
export const VERIFICACION_SMS_ACTIVA = Boolean(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId);

export const formatearTelefono = (t) =>
  /^\+569\d{8}$/.test(t || "") ? `+56 9 ${t.slice(4, 8)} ${t.slice(8)}` : t || "";

const ERRORES_FIREBASE = {
  "auth/invalid-verification-code": "El código no es correcto. Revísalo e inténtalo de nuevo.",
  "auth/code-expired": "El código venció. Pide uno nuevo.",
  "auth/too-many-requests": "Demasiados intentos. Espera un rato y vuelve a probar.",
  "auth/invalid-phone-number": "Ese número no es válido.",
  "auth/quota-exceeded": "Por hoy alcanzamos el máximo de verificaciones. Vuelve a intentarlo mañana.",
  "auth/operation-not-allowed": "Por ahora solo podemos verificar celulares de Chile.",
  "auth/captcha-check-failed": "No pudimos comprobar que eres una persona. Recarga la página e inténtalo de nuevo.",
  "auth/network-request-failed": "Sin conexión. Revisa tu internet e inténtalo de nuevo."
};
const mensajeDeError = (e) => ERRORES_FIREBASE[e?.code] || "Algo falló al verificar. Inténtalo de nuevo.";

let firebasePromesa = null;
async function cargarFirebase() {
  if (!firebasePromesa) {
    firebasePromesa = Promise.all([import("firebase/app"), import("firebase/auth")]).then(([appMod, authMod]) => {
      const app = appMod.getApps().find((a) => a.name === "kiu-telefono") || appMod.initializeApp(FIREBASE_CONFIG, "kiu-telefono");
      const auth = authMod.getAuth(app);
      auth.languageCode = "es";
      return { auth, authMod };
    });
    firebasePromesa.catch(() => { firebasePromesa = null; });
  }
  return firebasePromesa;
}

export default function VerificarTelefono({ user, onVerificado, styles }) {
  const { fetchWithAuth } = useContext(AuthContext);
  const [paso, setPaso] = useState("inicio"); // inicio | numero | codigo
  const [numero, setNumero] = useState("");
  const [codigo, setCodigo] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const confirmacion = useRef(null);
  const verifier = useRef(null);
  const captchaRef = useRef(null);

  // Quita el reCAPTCHA (y su logo en la esquina) cuando ya no se necesita
  const limpiarCaptcha = () => {
    try { verifier.current?.clear(); } catch { /* ya limpio */ }
    verifier.current = null;
    if (captchaRef.current) captchaRef.current.innerHTML = "";
  };
  useEffect(() => limpiarCaptcha, []);

  const verificado = !!user.telefonoVerificado;
  const texto = { fontFamily: '"Patrick Hand", system-ui, cursive', fontSize: "13px" };

  const empezar = () => {
    setError("");
    setNumero(verificado ? "" : (user.telefono || ""));
    setCodigo("");
    setPaso("numero");
  };

  const cancelar = () => { setPaso("inicio"); setError(""); confirmacion.current = null; limpiarCaptcha(); };

  const pedirCodigo = async () => {
    setError("");
    setCargando(true);
    try {
      // 1. Kiu autoriza el intento y devuelve el número en formato +569...
      const res = await fetchWithAuth(`${API_URL}/api/auth/me/telefono/intento`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ telefono: numero })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || "No se pudo pedir el código"); return; }

      // 2. Firebase manda el SMS (con un reCAPTCHA invisible para frenar bots)
      const { auth, authMod } = await cargarFirebase();
      limpiarCaptcha();
      verifier.current = new authMod.RecaptchaVerifier(auth, captchaRef.current, { size: "invisible" });
      confirmacion.current = await authMod.signInWithPhoneNumber(auth, data.telefono, verifier.current);
      setNumero(data.telefono);
      setPaso("codigo");
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setCargando(false);
    }
  };

  const confirmarCodigo = async () => {
    if (!confirmacion.current) return;
    setError("");
    setCargando(true);
    let fbUser = null;
    try {
      // 3. Firebase revisa el código y entrega un token que prueba que el número es de esta persona
      const cred = await confirmacion.current.confirm(codigo.trim());
      fbUser = cred.user;
      const idToken = await fbUser.getIdToken();

      // 4. Kiu comprueba el token y guarda el número como verificado
      const res = await fetchWithAuth(`${API_URL}/api/auth/me/telefono/confirmar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || "No se pudo verificar el teléfono"); return; }
      onVerificado?.(data.telefono);
      setPaso("inicio");
      limpiarCaptcha();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      // El número queda guardado en Kiu; no hace falta que Firebase guarde una cuenta con él
      if (fbUser) {
        try { await fbUser.delete(); } catch { /* si no se pudo, igual cerramos la sesión de Firebase */ }
        try { const { auth, authMod } = await cargarFirebase(); await authMod.signOut(auth); } catch { /* nada */ }
      }
      setCargando(false);
    }
  };

  return (
    <div>
      <div style={{ marginBottom: "8px" }}>
        <span style={{ color: "#333", fontWeight: 900 }}>Teléfono:</span>{" "}
        {user.telefono ? formatearTelefono(user.telefono) : "No especificado"}
        {verificado && <span style={{ marginLeft: "8px", color: "#2e7d32", fontWeight: 700, fontSize: "13px" }}>✓ verificado</span>}
      </div>

      {VERIFICACION_SMS_ACTIVA && paso === "inicio" && (
        <button style={{ ...styles.actionBtn, background: "#fff", color: "#000" }} onClick={empezar}>
          {verificado ? "Cambiar teléfono" : "Verificar teléfono"}
        </button>
      )}

      {paso === "numero" && (
        <div>
          <label style={styles.label}>{verificado ? "Número nuevo" : "Tu celular"}</label>
          <input
            style={styles.input}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="+56 9 1234 5678"
            value={numero}
            onChange={(e) => setNumero(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !cargando) pedirCodigo(); }}
          />
          <div style={{ ...texto, color: "#555", marginTop: "6px" }}>
            Te mandaremos un código por SMS. Cada número puede estar en una sola cuenta de Kiu.
          </div>
          <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
            <button style={{ ...styles.actionBtn, background: "#000", color: "#fff", flex: 1 }} onClick={pedirCodigo} disabled={cargando || !numero.trim()}>
              {cargando ? "Enviando..." : "Enviar código"}
            </button>
            <button style={{ ...styles.actionBtn, background: "#fff", color: "#000" }} onClick={cancelar} disabled={cargando}>Cancelar</button>
          </div>
        </div>
      )}

      {paso === "codigo" && (
        <div>
          <label style={styles.label}>Código que llegó a {formatearTelefono(numero)}</label>
          <input
            style={{ ...styles.input, letterSpacing: "4px" }}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="123456"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
            onKeyDown={(e) => { if (e.key === "Enter" && codigo.length === 6 && !cargando) confirmarCodigo(); }}
          />
          <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
            <button style={{ ...styles.actionBtn, background: "#000", color: "#fff", flex: 1 }} onClick={confirmarCodigo} disabled={cargando || codigo.length !== 6}>
              {cargando ? "Verificando..." : "Verificar"}
            </button>
            <button style={{ ...styles.actionBtn, background: "#fff", color: "#000" }} onClick={() => setPaso("numero")} disabled={cargando}>Cambiar número</button>
          </div>
        </div>
      )}

      {error && <div style={{ ...texto, color: "#c62828", marginTop: "8px" }}>{error}</div>}
      <div ref={captchaRef} />
    </div>
  );
}
