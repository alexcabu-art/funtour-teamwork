import { useState } from "react";
import { auth, db } from "./firebase.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
} from "firebase/auth";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";

const C = {
  blue: "#1A4FD6", fuchsia: "#D61AA0",
  blueDeep: "#0A1E5C", blueDark: "#0F318E",
  fuchsiaLight: "#F472D0", bluePale: "#E8EFFE",
  border: "#D8E2FA", text: "#0D1B4B", textMid: "#3A4F8A",
};

const USER_COLORS = [
  "#1A4FD6","#D61AA0","#7C3AED","#0891B2","#059669",
  "#D97706","#DC2626","#9333EA","#0D9488","#DB2777",
];

function getInitials(name) {
  const parts = name.trim().split(" ").filter(Boolean);
  return parts.length >= 2
    ? (parts[0][0] + parts[1][0]).toUpperCase()
    : name.slice(0, 2).toUpperCase();
}

export default function LoginScreen() {
  const [mode, setMode] = useState("login"); // login | register | reset
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [color, setColor] = useState(USER_COLORS[0]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    setError(""); setSuccess(""); setLoading(true);
    try {
      if (mode === "reset") {
        await sendPasswordResetEmail(auth, email);
        setSuccess("✅ Email enviado. Revisa tu bandeja de entrada.");
        setLoading(false); return;
      }
      if (mode === "register") {
        if (!name.trim()) { setError("Por favor escribe tu nombre."); setLoading(false); return; }
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: name.trim() });
        // Save extended profile to Firestore
        await setDoc(doc(db, "users", cred.user.uid), {
          uid: cred.user.uid,
          name: name.trim(),
          email: email.toLowerCase(),
          avatar: getInitials(name.trim()),
          color,
          createdAt: serverTimestamp(),
        });
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (err) {
      const msgs = {
        "auth/email-already-in-use": "Este email ya está registrado.",
        "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.",
        "auth/invalid-email": "El email no es válido.",
        "auth/user-not-found": "No existe una cuenta con ese email.",
        "auth/wrong-password": "Contraseña incorrecta.",
        "auth/invalid-credential": "Email o contraseña incorrectos.",
      };
      setError(msgs[err.code] || "Error: " + err.message);
    }
    setLoading(false);
  };

  return (
    <div style={{
      minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
      background: `linear-gradient(135deg, ${C.blueDeep} 0%, ${C.blueDark} 50%, ${C.fuchsia}44 100%)`,
      fontFamily: "'Segoe UI', system-ui, sans-serif", padding: 20,
    }}>
      {/* Background decoration */}
      <div style={{ position: "fixed", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
        {[...Array(6)].map((_, i) => (
          <div key={i} style={{
            position: "absolute",
            width: 300 + i * 80, height: 300 + i * 80,
            borderRadius: "50%",
            border: `1px solid rgba(255,255,255,${0.03 + i * 0.01})`,
            top: `${-10 + i * 15}%`, left: `${-5 + i * 8}%`,
          }} />
        ))}
        <div style={{ position: "absolute", bottom: "10%", right: "5%", fontSize: 120, opacity: .04 }}>✈️</div>
      </div>

      <div style={{
        background: "#fff", borderRadius: 24, padding: "40px 36px", width: 420,
        maxWidth: "100%", boxShadow: "0 32px 80px rgba(10,30,92,.35)",
        position: "relative",
      }}>
        {/* Logo */}
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <div style={{
            width: 56, height: 56, borderRadius: 16, margin: "0 auto 12px",
            background: `linear-gradient(135deg, ${C.blue}, ${C.fuchsia})`,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 28, boxShadow: `0 8px 24px rgba(214,26,160,.35)`,
          }}>✈️</div>
          <div style={{ fontWeight: 900, fontSize: 22, color: C.text, letterSpacing: -.5 }}>Funtour</div>
          <div style={{ fontWeight: 700, fontSize: 12, color: C.fuchsia, letterSpacing: 1.5, textTransform: "uppercase" }}>Teamwork</div>
          <p style={{ margin: "10px 0 0", fontSize: 14, color: C.textMid }}>
            {mode === "login" ? "Inicia sesión en tu equipo" : "Crea tu cuenta de equipo"}
          </p>
        </div>

        {/* Tabs */}
        <div style={{ display: "flex", background: "#f0f4ff", borderRadius: 10, padding: 4, marginBottom: 24 }}>
          {[["login","Iniciar sesión"],["register","Registrarse"]].map(([m, lbl]) => (
            <button key={m} onClick={() => { setMode(m); setError(""); setSuccess(""); }} style={{
              flex: 1, padding: "8px 0", border: "none", borderRadius: 7, cursor: "pointer",
              fontFamily: "inherit", fontWeight: 700, fontSize: 13.5,
              background: mode === m ? "#fff" : "transparent",
              color: mode === m ? C.blue : C.textMid,
              boxShadow: mode === m ? "0 2px 8px rgba(26,79,214,.12)" : "none",
              transition: "all .15s",
            }}>{lbl}</button>
          ))}
        </div>

        {/* Form */}
        {mode === "register" && (
          <>
            <label style={lbl}>Nombre completo</label>
            <input style={inp} value={name} onChange={e => setName(e.target.value)} placeholder="Ana Torres" />
            <label style={lbl}>Color de avatar</label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
              {USER_COLORS.map(c => (
                <div key={c} onClick={() => setColor(c)} style={{
                  width: 26, height: 26, borderRadius: "50%", background: c, cursor: "pointer",
                  border: color === c ? `3px solid ${C.text}` : "3px solid transparent",
                  boxSizing: "border-box",
                }} />
              ))}
            </div>
            {name && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: "#f0f4ff", borderRadius: 8, marginBottom: 4 }}>
                <div style={{ width: 32, height: 32, borderRadius: "50%", background: color, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontWeight: 800, fontSize: 12 }}>
                  {getInitials(name) || "?"}
                </div>
                <span style={{ fontSize: 13, color: C.text, fontWeight: 600 }}>{name}</span>
              </div>
            )}
          </>
        )}

        <label style={lbl}>Email</label>
        <input style={inp} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="ana@funtour.com"
          onKeyDown={e => e.key === "Enter" && handleSubmit()} />

        <label style={lbl}>Contraseña</label>
        <input style={inp} type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Mínimo 6 caracteres"
          onKeyDown={e => e.key === "Enter" && handleSubmit()} />

        {error && (
          <div style={{ padding: "10px 14px", background: "#FFF0F3", border: "1px solid #FFB3C1", borderRadius: 8, fontSize: 13, color: "#C0143C", marginTop: 8 }}>
            ⚠️ {error}
          </div>
        )}

        {success && (
          <div style={{ padding: "10px 14px", background: "#ECFDF5", border: "1px solid #6EE7B7", borderRadius: 8, fontSize: 13, color: "#065F46", marginTop: 8 }}>
            {success}
          </div>
        )}

        {mode === "login" && !success && (
          <button onClick={() => { setMode("reset"); setError(""); setSuccess(""); }} style={{ background:"none", border:"none", color:C.textSoft, fontSize:12, cursor:"pointer", fontFamily:"inherit", marginTop:8, textDecoration:"underline", padding:0 }}>
            ¿Olvidaste tu contraseña?
          </button>
        )}

        {mode === "reset" && (
          <button onClick={() => { setMode("login"); setError(""); setSuccess(""); }} style={{ background:"none", border:"none", color:C.textSoft, fontSize:12, cursor:"pointer", fontFamily:"inherit", marginTop:8, textDecoration:"underline", padding:0 }}>
            ← Volver al inicio de sesión
          </button>
        )}

        <button onClick={handleSubmit} disabled={loading} style={{
          width: "100%", padding: "12px", marginTop: 20, border: "none", borderRadius: 10,
          background: loading ? "#ccc" : `linear-gradient(135deg, ${C.blue}, ${C.fuchsia})`,
          color: "#fff", fontWeight: 800, fontSize: 15, cursor: loading ? "not-allowed" : "pointer",
          fontFamily: "inherit", letterSpacing: .2,
          boxShadow: loading ? "none" : `0 6px 20px rgba(214,26,160,.3)`,
          transition: "opacity .15s",
        }}>
          {loading ? "..." : mode === "login" ? "Entrar al equipo →" : mode === "register" ? "Crear cuenta →" : "Enviar email de recuperación"}
        </button>
      </div>
    </div>
  );
}

const lbl = { display: "block", fontSize: 12, fontWeight: 700, color: "#3A4F8A", marginBottom: 5, marginTop: 14 };
const inp = {
  width: "100%", padding: "10px 13px", border: "1.5px solid #D8E2FA",
  borderRadius: 8, fontSize: 14, fontFamily: "inherit", outline: "none",
  boxSizing: "border-box", color: "#0D1B4B", background: "#fff",
};
