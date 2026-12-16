import mongoose from "mongoose";

// Cada vez que alguien pide un código SMS para verificar su teléfono.
// Sirve para limitar cuántos SMS se mandan (por persona, por número y en total por día)
// y para exigir que el número confirmado sea uno que la persona pidió desde Kiu.
// MongoDB borra cada registro solo, 2 días después de creado.
const IntentoTelefonoSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  telefono: { type: String, required: true }, // formato +569XXXXXXXX
  creadoEn: { type: Date, default: Date.now, expires: 60 * 60 * 48 }
});

IntentoTelefonoSchema.index({ user: 1, creadoEn: -1 });
IntentoTelefonoSchema.index({ telefono: 1, creadoEn: -1 });

export default mongoose.model("IntentoTelefono", IntentoTelefonoSchema);
