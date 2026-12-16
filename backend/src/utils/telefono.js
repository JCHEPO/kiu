// Verificación de teléfono con Firebase Phone Auth.
//
// El SMS lo manda Firebase desde el navegador. El backend:
//   1. autoriza cada intento antes de que se mande el SMS (límites y número único), y
//   2. al final recibe el "ID token" que Firebase entrega tras escribir el código bien,
//      comprueba su firma con las llaves públicas de Google y lee de ahí el número.
// No hace falta una cuenta de servicio: solo el ID del proyecto de Firebase.
import { createRemoteJWKSet, jwtVerify } from "jose";

export const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "";
export const verificacionConfigurada = () => !!FIREBASE_PROJECT_ID;

const entero = (v, porDefecto) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : porDefecto;
};

// Límites (se pueden cambiar con variables de entorno en Render).
// SMS_MAX_DIARIO = 10 calza con los 10 SMS diarios que Firebase no cobra.
export const LIMITES = {
  porUsuarioDia: entero(process.env.SMS_MAX_POR_USUARIO_DIA, 3),
  porNumeroHora: entero(process.env.SMS_MAX_POR_NUMERO_HORA, 2),
  totalDia: entero(process.env.SMS_MAX_DIARIO, 10),
  // Pedidos a /me/telefono/* por IP y por hora (pedir código + confirmar)
  porIpHora: entero(process.env.TELEFONO_MAX_POR_IP_HORA, 30)
};

// Minutos que tiene la persona para escribir el código después de pedirlo
export const MINUTOS_PARA_CONFIRMAR = 30;

// Convierte lo que escribió la persona a +569XXXXXXXX. Solo celulares de Chile.
// Acepta "+56 9 1234 5678", "56912345678", "912345678", "9 1234 5678", con espacios, guiones o puntos.
export function normalizarTelefonoChile(valor) {
  if (typeof valor !== "string") return null;
  let d = valor.replace(/[\s\-.()]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  if (d.startsWith("00")) d = d.slice(2);
  if (/^9\d{8}$/.test(d)) d = "56" + d;
  return /^569\d{8}$/.test(d) ? "+" + d : null;
}

// Muestra +56912345678 como +56 9 1234 5678
export const formatearTelefono = (t) =>
  /^\+569\d{8}$/.test(t || "") ? `+56 9 ${t.slice(4, 8)} ${t.slice(8)}` : t || "";

let JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
);
// Solo para pruebas automáticas: usar llaves propias en vez de las de Google
export const _usarLlavesDePrueba = (jwks) => { JWKS = jwks; };

// Comprueba un ID token de Firebase y devuelve el número verificado (+56...).
// Lanza un error si el token no es válido, venció, es de otro proyecto o no trae teléfono.
export async function telefonoDesdeTokenFirebase(idToken) {
  if (!verificacionConfigurada()) throw new Error("Falta FIREBASE_PROJECT_ID");
  if (typeof idToken !== "string" || idToken.length > 5000) throw new Error("Token inválido");
  const { payload } = await jwtVerify(idToken, JWKS, {
    issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
    audience: FIREBASE_PROJECT_ID,
    algorithms: ["RS256"]
  });
  if (!payload.sub) throw new Error("Token sin usuario");
  // auth_time: cuándo se escribió el código. Debe ser reciente.
  const ahora = Math.floor(Date.now() / 1000);
  if (typeof payload.auth_time !== "number" || payload.auth_time > ahora + 60 || ahora - payload.auth_time > MINUTOS_PARA_CONFIRMAR * 60)
    throw new Error("Verificación vencida");
  const telefono = normalizarTelefonoChile(payload.phone_number || "");
  if (!telefono) throw new Error("El token no trae un celular chileno");
  return telefono;
}
