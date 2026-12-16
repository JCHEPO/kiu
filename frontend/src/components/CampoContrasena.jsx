import React, { useState } from "react";

// Campo de contraseña con botón para mostrarla u ocultarla.
// Recibe el mismo style que usaría el <input>; el botón queda dentro del campo, a la derecha.
export default function CampoContrasena({ style, value, onChange, placeholder = "Contraseña", autoComplete = "current-password", onKeyDown, id }) {
  const [visible, setVisible] = useState(false);
  const { marginBottom, ...estiloInput } = style || {};
  return (
    <div style={{ position: "relative", width: "100%", marginBottom: marginBottom ?? 0 }}>
      <input
        id={id}
        style={{ ...estiloInput, paddingRight: "72px", marginBottom: 0 }}
        type={visible ? "text" : "password"}
        placeholder={placeholder}
        autoComplete={autoComplete}
        value={value}
        onChange={onChange}
        onKeyDown={onKeyDown}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
        aria-pressed={visible}
        style={{
          position: "absolute", right: "8px", top: "50%", transform: "translateY(-50%)",
          background: "none", border: "none", cursor: "pointer", padding: "6px",
          fontSize: "13px", fontWeight: 700, color: "#555",
          fontFamily: '"Patrick Hand", "Comic Sans MS", system-ui, cursive'
        }}
      >
        {visible ? "Ocultar" : "Ver"}
      </button>
    </div>
  );
}
