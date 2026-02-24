import { useState, useEffect } from "react";
import { db } from "./firebase.js";
import {
  collection, doc, addDoc, updateDoc, onSnapshot,
  query, orderBy, where, serverTimestamp,
} from "firebase/firestore";

// ── PALETTE ───────────────────────────────────────────────────────────────────
const C = {
  blue:"#1A4FD6", blueDark:"#0F318E", bluePale:"#E8EFFE",
  fuchsia:"#D61AA0", fuchsiaLight:"#F472D0", fuchsiaPale:"#FDEAF8",
  white:"#FFFFFF", bg:"#F0F4FF", border:"#D8E2FA",
  text:"#0D1B4B", textMid:"#3A4F8A", textSoft:"#7A8DC4",
  green:"#059669", greenPale:"#ECFDF5",
  red:"#DC2626", redPale:"#FEF2F2",
  amber:"#D97706", amberPale:"#FFFBEB",
};

// ── HELPERS ───────────────────────────────────────────────────────────────────
const toDateKey = d => d.toISOString().slice(0, 10);

const formatTime = ts => {
  if (!ts) return "–";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleTimeString("es-ES", { hour:"2-digit", minute:"2-digit" });
};

const formatDuration = ms => {
  if (!ms || ms < 0) return "–";
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h === 0 ? `${m}m` : `${h}h ${m.toString().padStart(2,"0")}m`;
};

const getDurationMs = (entry, exit) => {
  if (!entry || !exit) return null;
  const a = entry.toDate ? entry.toDate() : new Date(entry);
  const b = exit.toDate ? exit.toDate() : new Date(exit);
  return b - a;
};

const getMonthDays = (year, month) => {
  const days = [];
  const total = new Date(year, month + 1, 0).getDate();
  for (let d = 1; d <= total; d++) days.push(new Date(year, month, d));
  return days;
};

const MONTHS   = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
const WEEKDAYS = ["dom","lun","mar","mié","jue","vie","sáb"];
const isWeekend = d => d.getDay() === 0 || d.getDay() === 6;

// ── STYLES ────────────────────────────────────────────────────────────────────
const inp  = { width:"100%", padding:"9px 12px", border:`1.5px solid ${C.border}`, borderRadius:8, fontSize:14, fontFamily:"inherit", outline:"none", boxSizing:"border-box", color:C.text, background:C.white };
const lbl  = { display:"block", fontSize:12, fontWeight:700, color:C.textMid, marginBottom:5, marginTop:14 };
const btnP = { padding:"9px 18px", background:`linear-gradient(135deg,${C.blue},${C.fuchsia})`, color:"#fff", border:"none", borderRadius:8, fontWeight:700, cursor:"pointer", fontSize:14, fontFamily:"inherit", boxShadow:`0 4px 14px rgba(214,26,160,.25)` };
const btnS = { padding:"9px 14px", background:C.bluePale, color:C.blue, border:`1px solid ${C.border}`, borderRadius:8, fontWeight:600, cursor:"pointer", fontSize:14, fontFamily:"inherit" };
const card = { background:C.white, borderRadius:14, border:`1px solid ${C.border}`, boxShadow:"0 2px 12px rgba(26,79,214,.06)", overflow:"hidden" };

function Avatar({ user, size=28 }) {
  return <div title={user?.name} style={{ width:size, height:size, borderRadius:"50%", background:user?.color||C.blue, display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontSize:size*0.36, fontWeight:800, flexShrink:0 }}>{user?.avatar||"?"}</div>;
}

const STATUS_META = {
  pending:  { label:"Pendiente",  color:C.amber,  bg:C.amberPale,  icon:"⏳" },
  approved: { label:"Aprobada",   color:C.green,  bg:C.greenPale,  icon:"✅" },
  rejected: { label:"Rechazada",  color:C.red,    bg:C.redPale,    icon:"❌" },
};

function StatusBadge({ status }) {
  const m = STATUS_META[status] || STATUS_META.pending;
  return <span style={{ padding:"3px 10px", borderRadius:20, fontSize:12, fontWeight:700, color:m.color, background:m.bg, whiteSpace:"nowrap" }}>{m.icon} {m.label}</span>;
}

// ── MODAL: NUEVA SOLICITUD (member) ───────────────────────────────────────────
function SolicitudModal({ currentUser, fichaje, onClose, onSend }) {
  // If fichaje passed → modification request, else → new fichaje request
  const isModification = !!fichaje;
  const todayStr = new Date().toISOString().slice(0,10);

  const [type]        = useState(isModification ? "modificacion" : "nuevo");
  const [date,  setDate]  = useState(
    isModification
      ? (fichaje.entryAt?.toDate ? fichaje.entryAt.toDate() : new Date(fichaje.entryAt)).toISOString().slice(0,10)
      : todayStr
  );
  const [entry, setEntry] = useState(isModification ? formatTime(fichaje.entryAt) : "");
  const [exit,  setExit]  = useState(isModification ? formatTime(fichaje.exitAt)  : "");
  const [reason,setReason]= useState("");
  const [sending,setSending]=useState(false);
  const [error, setError] = useState("");

  const handleSend = async () => {
    if (!entry) { setError("La hora de entrada es obligatoria."); return; }
    if (!reason.trim()) { setError("Por favor explica el motivo de la solicitud."); return; }
    setSending(true);
    await onSend({ type, date, entry, exit, reason, fichajeId: fichaje?.id || null });
    setSending(false);
    onClose();
  };

  return (
    <div style={{ position:"fixed", inset:0, background:"rgba(10,30,92,.5)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:2000, backdropFilter:"blur(3px)" }} onClick={onClose}>
      <div style={{ background:C.white, borderRadius:20, padding:32, width:440, maxWidth:"95vw", boxShadow:"0 24px 80px rgba(10,30,92,.25)" }} onClick={e=>e.stopPropagation()}>

        <h2 style={{ margin:"0 0 6px", fontSize:18, fontWeight:800, color:C.text }}>
          {isModification ? "✏️ Solicitar corrección de fichaje" : "➕ Solicitar nuevo fichaje"}
        </h2>
        <p style={{ margin:"0 0 20px", fontSize:13, color:C.textSoft }}>
          {isModification
            ? "El admin revisará tu solicitud y aplicará el cambio si es correcto."
            : "Si olvidaste fichar, rellena los datos y el admin lo aprobará."}
        </p>

        {isModification && fichaje && (
          <div style={{ background:C.bg, borderRadius:10, padding:"10px 14px", marginBottom:16, fontSize:13, color:C.textMid }}>
            <strong>Fichaje actual:</strong> {formatTime(fichaje.entryAt)} → {fichaje.exitAt ? formatTime(fichaje.exitAt) : "Sin salida"}
          </div>
        )}

        <label style={lbl}>Fecha</label>
        <input type="date" style={inp} value={date} onChange={e=>setDate(e.target.value)} max={todayStr}/>

        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:14 }}>
          <div>
            <label style={lbl}>Hora entrada *</label>
            <input type="time" style={inp} value={entry} onChange={e=>setEntry(e.target.value)}/>
          </div>
          <div>
            <label style={lbl}>Hora salida</label>
            <input type="time" style={inp} value={exit} onChange={e=>setExit(e.target.value)}/>
          </div>
        </div>

        <label style={lbl}>Motivo * <span style={{ fontWeight:400, color:C.textSoft }}>(obligatorio)</span></label>
        <textarea style={{ ...inp, height:80, resize:"vertical" }} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Ej: Se me olvidó fichar la entrada porque tuve una llamada urgente al llegar..."/>

        {error && <div style={{ marginTop:10, padding:"8px 12px", background:C.redPale, color:C.red, borderRadius:8, fontSize:13, fontWeight:600 }}>⚠️ {error}</div>}

        <div style={{ display:"flex", gap:12, marginTop:24, justifyContent:"flex-end" }}>
          <button style={btnS} onClick={onClose}>Cancelar</button>
          <button style={btnP} onClick={handleSend} disabled={sending}>
            {sending ? "Enviando..." : "📤 Enviar solicitud"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── MODAL: REVISAR SOLICITUD (admin) ──────────────────────────────────────────
function ReviewModal({ solicitud, users, onApprove, onReject, onClose }) {
  const [adminNote, setAdminNote] = useState("");
  const user = users.find(u => u.uid === solicitud.userId);

  return (
    <div style={{ position:"fixed", inset:0, background:"rgba(10,30,92,.5)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:2000, backdropFilter:"blur(3px)" }} onClick={onClose}>
      <div style={{ background:C.white, borderRadius:20, padding:32, width:460, maxWidth:"95vw", boxShadow:"0 24px 80px rgba(10,30,92,.25)" }} onClick={e=>e.stopPropagation()}>

        <h2 style={{ margin:"0 0 20px", fontSize:18, fontWeight:800, color:C.text }}>
          🔍 Revisar solicitud
        </h2>

        {/* Peticionario */}
        <div style={{ display:"flex", alignItems:"center", gap:12, padding:"12px 16px", background:C.bg, borderRadius:12, marginBottom:16 }}>
          <Avatar user={user} size={38}/>
          <div>
            <div style={{ fontWeight:700, fontSize:14, color:C.text }}>{user?.name || solicitud.userName}</div>
            <div style={{ fontSize:12, color:C.textSoft }}>
              {solicitud.type === "nuevo" ? "Solicita crear un fichaje" : "Solicita modificar un fichaje"}
            </div>
          </div>
          <div style={{ marginLeft:"auto" }}>
            <StatusBadge status={solicitud.status}/>
          </div>
        </div>

        {/* Datos solicitados */}
        <div style={{ border:`1.5px solid ${C.border}`, borderRadius:12, padding:"14px 16px", marginBottom:16 }}>
          <div style={{ fontSize:12, fontWeight:700, color:C.textSoft, textTransform:"uppercase", letterSpacing:.5, marginBottom:10 }}>Datos solicitados</div>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:12 }}>
            <div><div style={{ fontSize:11, color:C.textSoft, fontWeight:600 }}>Fecha</div><div style={{ fontWeight:700, color:C.text, fontSize:14 }}>{solicitud.date}</div></div>
            <div><div style={{ fontSize:11, color:C.textSoft, fontWeight:600 }}>Entrada</div><div style={{ fontWeight:700, color:C.blue, fontSize:14 }}>▶ {solicitud.entry || "–"}</div></div>
            <div><div style={{ fontSize:11, color:C.textSoft, fontWeight:600 }}>Salida</div><div style={{ fontWeight:700, color:C.text, fontSize:14 }}>⏹ {solicitud.exit || "–"}</div></div>
          </div>
        </div>

        {/* Motivo */}
        <div style={{ background:C.amberPale, borderRadius:10, padding:"12px 14px", marginBottom:16, border:`1px solid ${C.amber}33` }}>
          <div style={{ fontSize:11, fontWeight:700, color:C.amber, textTransform:"uppercase", letterSpacing:.5, marginBottom:6 }}>Motivo del empleado</div>
          <div style={{ fontSize:14, color:C.text, lineHeight:1.5 }}>"{solicitud.reason}"</div>
        </div>

        {solicitud.status === "pending" && (
          <>
            <label style={lbl}>Nota del admin <span style={{ fontWeight:400, color:C.textSoft }}>(opcional)</span></label>
            <textarea style={{ ...inp, height:70, resize:"vertical" }} value={adminNote} onChange={e=>setAdminNote(e.target.value)} placeholder="Añade un comentario para el empleado..."/>

            <div style={{ display:"flex", gap:12, marginTop:24 }}>
              <button onClick={onClose} style={{ ...btnS, flex:1 }}>Cancelar</button>
              <button onClick={()=>onReject(solicitud, adminNote)} style={{ ...btnS, flex:1, color:C.red, background:C.redPale, borderColor:C.redPale }}>❌ Rechazar</button>
              <button onClick={()=>onApprove(solicitud, adminNote)} style={{ ...btnP, flex:1 }}>✅ Aprobar</button>
            </div>
          </>
        )}

        {solicitud.status !== "pending" && (
          <div style={{ padding:"12px 14px", background:solicitud.status==="approved"?C.greenPale:C.redPale, borderRadius:10, marginTop:8 }}>
            <div style={{ fontSize:12, fontWeight:700, color:solicitud.status==="approved"?C.green:C.red, marginBottom:4 }}>
              {solicitud.status==="approved" ? "✅ Solicitud aprobada" : "❌ Solicitud rechazada"}
            </div>
            {solicitud.adminNote && <div style={{ fontSize:13, color:C.text }}>"{solicitud.adminNote}"</div>}
          </div>
        )}

        {solicitud.status !== "pending" && (
          <div style={{ display:"flex", justifyContent:"flex-end", marginTop:16 }}>
            <button style={btnS} onClick={onClose}>Cerrar</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── MODAL: EDITAR FICHAJE (admin) ─────────────────────────────────────────────
function EditFichajeModal({ fichaje, onSave, onClose }) {
  const toTimeInput = ts => {
    if (!ts) return "";
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    return d.toTimeString().slice(0,5);
  };
  const [entryTime, setEntryTime] = useState(toTimeInput(fichaje.entryAt));
  const [exitTime,  setExitTime]  = useState(toTimeInput(fichaje.exitAt));
  const [note, setNote]           = useState(fichaje.note || "");

  const handleSave = () => {
    const base = fichaje.entryAt?.toDate ? fichaje.entryAt.toDate() : new Date(fichaje.entryAt);
    const dateStr = base.toISOString().slice(0,10);
    const newEntry = entryTime ? new Date(`${dateStr}T${entryTime}:00`) : null;
    const newExit  = exitTime  ? new Date(`${dateStr}T${exitTime}:00`)  : null;
    onSave({ entryAt:newEntry, exitAt:newExit, note });
  };

  return (
    <div style={{ position:"fixed", inset:0, background:"rgba(10,30,92,.5)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:2000, backdropFilter:"blur(3px)" }} onClick={onClose}>
      <div style={{ background:C.white, borderRadius:20, padding:32, width:380, maxWidth:"95vw", boxShadow:"0 24px 80px rgba(10,30,92,.25)" }} onClick={e=>e.stopPropagation()}>
        <h2 style={{ margin:"0 0 20px", fontSize:18, fontWeight:800, color:C.text }}>✏️ Editar fichaje</h2>
        <label style={lbl}>Hora de entrada</label>
        <input type="time" style={inp} value={entryTime} onChange={e=>setEntryTime(e.target.value)}/>
        <label style={lbl}>Hora de salida</label>
        <input type="time" style={inp} value={exitTime} onChange={e=>setExitTime(e.target.value)}/>
        <label style={lbl}>Nota interna</label>
        <input style={inp} value={note} onChange={e=>setNote(e.target.value)} placeholder="Motivo de corrección..."/>
        <div style={{ display:"flex", gap:12, marginTop:24, justifyContent:"flex-end" }}>
          <button style={btnS} onClick={onClose}>Cancelar</button>
          <button style={btnP} onClick={handleSave}>Guardar</button>
        </div>
      </div>
    </div>
  );
}

// ── MAIN FICHAJES ─────────────────────────────────────────────────────────────
export default function Fichajes({ currentUser, users, isAdmin }) {
  const [fichajes,   setFichajes]   = useState([]);
  const [solicitudes,setSolicitudes]= useState([]);
  const [activeTab,  setActiveTab]  = useState("hoy");
  const [viewUser,   setViewUser]   = useState(currentUser?.uid || "");
  const [monthOffset,setMonthOffset]= useState(0);
  const [now,        setNow]        = useState(new Date());
  const [loading,    setLoading]    = useState(false);

  // Modals
  const [showSolicitudModal, setShowSolicitudModal] = useState(false);
  const [solicitudFichaje,   setSolicitudFichaje]   = useState(null); // null=new, obj=modify
  const [editingFichaje,     setEditingFichaje]     = useState(null);
  const [reviewingSolicitud, setReviewingSolicitud] = useState(null);

  // Live clock
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Load fichajes
  useEffect(() => {
    if (!currentUser?.uid) return;
    const col = collection(db, "fichajes");
    const q = isAdmin && viewUser === "all"
      ? query(col, orderBy("entryAt","desc"))
      : query(col, where("userId","==", isAdmin?(viewUser||currentUser.uid):currentUser.uid), orderBy("entryAt","desc"));
    return onSnapshot(q, snap => setFichajes(snap.docs.map(d=>({id:d.id,...d.data()}))));
  }, [currentUser?.uid, isAdmin, viewUser]);

  // Load solicitudes — admin sees all pending, member sees own
  useEffect(() => {
    if (!currentUser?.uid) return;
    const col = collection(db, "solicitudes_fichaje");
    const q = isAdmin
      ? query(col, orderBy("createdAt","desc"))
      : query(col, where("userId","==",currentUser.uid), orderBy("createdAt","desc"));
    return onSnapshot(q, snap => setSolicitudes(snap.docs.map(d=>({id:d.id,...d.data()}))));
  }, [currentUser?.uid, isAdmin]);

  const pendingCount = solicitudes.filter(s => s.status === "pending").length;

  // Open fichaje for current user
  const openFichaje = fichajes.find(f => f.userId === currentUser?.uid && !f.exitAt);

  // Clock in/out
  const handleFichar = async () => {
    setLoading(true);
    try {
      if (openFichaje) {
        await updateDoc(doc(db,"fichajes",openFichaje.id), { exitAt:serverTimestamp(), updatedAt:serverTimestamp() });
      } else {
        await addDoc(collection(db,"fichajes"), {
          userId:currentUser.uid, userName:currentUser.name,
          userAvatar:currentUser.avatar, userColor:currentUser.color,
          entryAt:serverTimestamp(), exitAt:null, note:"", createdAt:serverTimestamp(),
        });
      }
    } catch(e) { console.error(e); }
    setLoading(false);
  };

  // Send solicitud
  const handleSendSolicitud = async ({ type, date, entry, exit, reason, fichajeId }) => {
    await addDoc(collection(db,"solicitudes_fichaje"), {
      userId: currentUser.uid,
      userName: currentUser.name,
      userAvatar: currentUser.avatar,
      userColor: currentUser.color,
      type,           // "nuevo" | "modificacion"
      date,           // "YYYY-MM-DD"
      entry,          // "HH:MM"
      exit,           // "HH:MM" | ""
      reason,
      fichajeId: fichajeId || null,
      status: "pending",
      adminNote: "",
      createdAt: serverTimestamp(),
    });
  };

  // Admin: approve solicitud
  const handleApprove = async (sol, adminNote) => {
    const dateStr = sol.date;
    const entryDate = new Date(`${dateStr}T${sol.entry}:00`);
    const exitDate  = sol.exit ? new Date(`${dateStr}T${sol.exit}:00`) : null;

    if (sol.type === "nuevo") {
      // Create new fichaje
      await addDoc(collection(db,"fichajes"), {
        userId: sol.userId, userName: sol.userName,
        userAvatar: sol.userAvatar, userColor: sol.userColor,
        entryAt: entryDate, exitAt: exitDate,
        note: `Creado por solicitud aprobada: ${sol.reason}`,
        createdAt: serverTimestamp(), approvedFrom: sol.id,
      });
    } else if (sol.type === "modificacion" && sol.fichajeId) {
      // Update existing fichaje
      await updateDoc(doc(db,"fichajes",sol.fichajeId), {
        entryAt: entryDate, exitAt: exitDate,
        note: `Modificado por solicitud: ${sol.reason}`,
        editedBy: currentUser.uid, updatedAt: serverTimestamp(),
      });
    }

    await updateDoc(doc(db,"solicitudes_fichaje",sol.id), {
      status: "approved", adminNote: adminNote || "", resolvedAt: serverTimestamp(), resolvedBy: currentUser.uid,
    });
    setReviewingSolicitud(null);
  };

  // Admin: reject solicitud
  const handleReject = async (sol, adminNote) => {
    await updateDoc(doc(db,"solicitudes_fichaje",sol.id), {
      status: "rejected", adminNote: adminNote || "", resolvedAt: serverTimestamp(), resolvedBy: currentUser.uid,
    });
    setReviewingSolicitud(null);
  };

  // Admin: direct edit fichaje
  const handleEditSave = async ({ entryAt, exitAt, note }) => {
    await updateDoc(doc(db,"fichajes",editingFichaje.id), { entryAt, exitAt, note, editedBy:currentUser.uid, updatedAt:serverTimestamp() });
    setEditingFichaje(null);
  };

  // ── Calendar / month helpers ──────────────────────────────────────────────
  const todayKey    = toDateKey(now);
  const targetDate  = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  const year        = targetDate.getFullYear();
  const month       = targetDate.getMonth();
  const days        = getMonthDays(year, month);
  const usersToShow = isAdmin ? users : users.filter(u => u.uid === currentUser.uid);

  const fichajesHoy = fichajes.filter(f => {
    const uid = isAdmin ? viewUser : currentUser.uid;
    if (uid !== "all" && f.userId !== uid) return false;
    const d = f.entryAt?.toDate ? f.entryAt.toDate() : new Date(f.entryAt);
    return toDateKey(d) === todayKey;
  });

  const byDateByUser = {};
  fichajes.forEach(f => {
    if (!f.entryAt) return;
    const d = f.entryAt.toDate ? f.entryAt.toDate() : new Date(f.entryAt);
    const dk = toDateKey(d);
    if (!byDateByUser[dk]) byDateByUser[dk] = {};
    if (!byDateByUser[dk][f.userId]) byDateByUser[dk][f.userId] = [];
    byDateByUser[dk][f.userId].push(f);
  });

  const monthTotalMs = uid => days.reduce((acc, day) => {
    const uFich = byDateByUser[toDateKey(day)]?.[uid] || [];
    return acc + uFich.reduce((a, f) => a + (getDurationMs(f.entryAt, f.exitAt) || 0), 0);
  }, 0);

  const todayWorkedMs = () => {
    let total = 0;
    fichajesHoy.filter(f=>f.userId===currentUser.uid).forEach(f => {
      const ms = f.exitAt ? getDurationMs(f.entryAt,f.exitAt) : getDurationMs(f.entryAt,{toDate:()=>now});
      if (ms) total += ms;
    });
    return total;
  };

  const isClockedIn = !!openFichaje;
  const entryStr    = openFichaje ? formatTime(openFichaje.entryAt) : null;
  const workedToday = formatDuration(todayWorkedMs());

  const tabBtn = t => ({
    padding:"8px 14px", border:"none", borderRadius:7, cursor:"pointer", fontFamily:"inherit", fontWeight:700, fontSize:13,
    background:activeTab===t?C.white:"transparent", color:activeTab===t?C.blue:C.textSoft,
    boxShadow:activeTab===t?`0 1px 6px rgba(26,79,214,.1)`:"none", position:"relative",
  });

  // ── RENDER ────────────────────────────────────────────────────────────────
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:20 }}>

      {/* ── CLOCK WIDGET ── */}
      <div style={{ background:`linear-gradient(135deg,${C.blueDark},${C.fuchsia})`, borderRadius:20, padding:"24px 28px", display:"flex", alignItems:"center", gap:24, flexWrap:"wrap", boxShadow:`0 8px 32px rgba(214,26,160,.2)` }}>
        <div style={{ textAlign:"center", minWidth:140 }}>
          <div style={{ fontSize:40, fontWeight:900, color:"#fff", letterSpacing:2, fontVariantNumeric:"tabular-nums" }}>
            {now.toLocaleTimeString("es-ES",{hour:"2-digit",minute:"2-digit",second:"2-digit"})}
          </div>
          <div style={{ fontSize:12, color:"rgba(255,255,255,.6)", marginTop:3 }}>
            {now.toLocaleDateString("es-ES",{weekday:"long",day:"numeric",month:"long"})}
          </div>
        </div>
        <div style={{ width:1, height:64, background:"rgba(255,255,255,.15)", flexShrink:0 }}/>
        <div style={{ flex:1, minWidth:160 }}>
          <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:6 }}>
            <div style={{ width:9, height:9, borderRadius:"50%", background:isClockedIn?"#4ade80":"rgba(255,255,255,.3)", boxShadow:isClockedIn?"0 0 8px #4ade80":"none" }}/>
            <span style={{ color:"#fff", fontWeight:700, fontSize:14 }}>{isClockedIn?"Trabajando":"Sin fichar"}</span>
          </div>
          {isClockedIn && <div style={{ fontSize:12, color:"rgba(255,255,255,.7)" }}>Entrada: <strong style={{ color:"#fff" }}>{entryStr}</strong></div>}
          <div style={{ fontSize:12, color:"rgba(255,255,255,.6)", marginTop:3 }}>Hoy: <strong style={{ color:"#fff" }}>{workedToday !== "–" ? workedToday : "0h"}</strong></div>
        </div>
        <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
          <button onClick={handleFichar} disabled={loading} style={{
            padding:"14px 26px", borderRadius:12, border:"none", cursor:loading?"not-allowed":"pointer",
            fontFamily:"inherit", fontWeight:900, fontSize:15, transition:"all .2s",
            background:isClockedIn?"#fff":"rgba(255,255,255,.15)",
            color:isClockedIn?C.red:"#fff",
            boxShadow:isClockedIn?"0 4px 20px rgba(0,0,0,.2)":"0 2px 10px rgba(0,0,0,.15)",
            border:isClockedIn?"none":"1.5px solid rgba(255,255,255,.3)",
          }}>
            {loading ? "..." : isClockedIn ? "⏹ Fichar salida" : "▶ Fichar entrada"}
          </button>
          {/* Member: request button */}
          <button onClick={() => { setSolicitudFichaje(null); setShowSolicitudModal(true); }} style={{
            padding:"8px 16px", borderRadius:10, border:"1.5px solid rgba(255,255,255,.3)",
            background:"transparent", color:"rgba(255,255,255,.85)", cursor:"pointer",
            fontFamily:"inherit", fontWeight:600, fontSize:12, textAlign:"center",
          }}>
            📤 Solicitar corrección
          </button>
        </div>
      </div>

      {/* ── PENDING SOLICITUDES BANNER (admin only) ── */}
      {isAdmin && pendingCount > 0 && (
        <div onClick={() => setActiveTab("solicitudes")} style={{ background:C.amberPale, border:`1.5px solid ${C.amber}55`, borderRadius:12, padding:"14px 20px", display:"flex", alignItems:"center", gap:14, cursor:"pointer", transition:"box-shadow .15s" }}
          onMouseEnter={e=>e.currentTarget.style.boxShadow="0 4px 16px rgba(217,119,6,.15)"}
          onMouseLeave={e=>e.currentTarget.style.boxShadow=""}>
          <div style={{ fontSize:28 }}>⏳</div>
          <div style={{ flex:1 }}>
            <div style={{ fontWeight:800, fontSize:15, color:C.amber }}>
              {pendingCount} solicitud{pendingCount > 1 ? "es" : ""} pendiente{pendingCount > 1 ? "s" : ""} de revisión
            </div>
            <div style={{ fontSize:13, color:C.textMid, marginTop:2 }}>Haz clic para revisar las peticiones del equipo.</div>
          </div>
          <div style={{ fontSize:20, color:C.amber }}>→</div>
        </div>
      )}

      {/* ── MEMBER: my pending solicitudes banner ── */}
      {!isAdmin && solicitudes.filter(s=>s.status==="pending").length > 0 && (
        <div onClick={()=>setActiveTab("solicitudes")} style={{ background:C.bluePale, border:`1.5px solid ${C.blue}33`, borderRadius:12, padding:"12px 18px", display:"flex", alignItems:"center", gap:12, cursor:"pointer" }}>
          <span style={{ fontSize:20 }}>📤</span>
          <span style={{ fontSize:13, fontWeight:600, color:C.blue }}>
            Tienes {solicitudes.filter(s=>s.status==="pending").length} solicitud{solicitudes.filter(s=>s.status==="pending").length>1?"es":""} pendiente{solicitudes.filter(s=>s.status==="pending").length>1?"s":""} de aprobación
          </span>
          <span style={{ marginLeft:"auto", fontSize:13, color:C.blue }}>Ver →</span>
        </div>
      )}

      {/* ── TABS ── */}
      <div style={{ display:"flex", gap:12, alignItems:"center", flexWrap:"wrap" }}>
        <div style={{ display:"flex", background:C.bluePale, borderRadius:10, padding:3, gap:2, border:`1px solid ${C.border}` }}>
          {[
            ["hoy","📅 Hoy"],
            ["historial","📋 Historial"],
            ["mensual","🗓️ Mensual"],
            ["solicitudes", isAdmin ? `📨 Solicitudes${pendingCount>0?` (${pendingCount})`:""}` : "📨 Mis solicitudes"],
          ].map(([t,label]) => (
            <button key={t} style={tabBtn(t)} onClick={()=>setActiveTab(t)}>
              {label}
              {t==="solicitudes" && pendingCount > 0 && activeTab !== "solicitudes" && (
                <span style={{ position:"absolute", top:2, right:2, width:8, height:8, borderRadius:"50%", background:C.fuchsia }}/>
              )}
            </button>
          ))}
        </div>
        {isAdmin && activeTab !== "solicitudes" && (
          <select style={{ ...inp, width:"auto", padding:"8px 12px", fontSize:13 }} value={viewUser} onChange={e=>setViewUser(e.target.value)}>
            <option value={currentUser.uid}>Mis fichajes</option>
            <option value="all">Todo el equipo</option>
            {users.filter(u=>u.uid!==currentUser.uid).map(u=><option key={u.uid} value={u.uid}>{u.name}</option>)}
          </select>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          TAB: HOY
      ══════════════════════════════════════════════════════════════════════ */}
      {activeTab === "hoy" && (
        <div style={card}>
          <div style={{ padding:"14px 20px", borderBottom:`1px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"space-between" }}>
            <h3 style={{ margin:0, fontSize:15, fontWeight:800, color:C.text }}>
              Fichajes de hoy — {now.toLocaleDateString("es-ES",{weekday:"long",day:"numeric",month:"long"})}
            </h3>
          </div>
          {fichajesHoy.length === 0 && (
            <div style={{ padding:"48px 20px", textAlign:"center", color:C.textSoft }}>
              <div style={{ fontSize:40, marginBottom:10 }}>🕐</div>
              <p style={{ margin:0, fontSize:14 }}>No hay fichajes hoy todavía.</p>
            </div>
          )}
          {fichajesHoy.map(f => {
            const user = users.find(u => u.uid === f.userId);
            const ms = f.exitAt ? getDurationMs(f.entryAt,f.exitAt) : getDurationMs(f.entryAt,{toDate:()=>now});
            const isOpen = !f.exitAt;
            return (
              <div key={f.id} style={{ display:"flex", alignItems:"center", gap:14, padding:"14px 20px", borderBottom:`1px solid ${C.border}` }}>
                <Avatar user={user} size={36}/>
                <div style={{ flex:1 }}>
                  <div style={{ fontWeight:700, fontSize:14, color:C.text }}>{user?.name || f.userName}</div>
                  <div style={{ fontSize:12, color:C.textSoft, marginTop:2, display:"flex", gap:14, flexWrap:"wrap" }}>
                    <span>▶ {formatTime(f.entryAt)}</span>
                    <span style={{ color:isOpen?C.amber:C.textSoft }}>⏹ {isOpen?"En curso":formatTime(f.exitAt)}</span>
                    {f.note && <span style={{ fontStyle:"italic" }}>📝 {f.note}</span>}
                    {f.approvedFrom && <span style={{ background:C.greenPale, color:C.green, padding:"1px 7px", borderRadius:20, fontWeight:700, fontSize:11 }}>✅ por solicitud</span>}
                  </div>
                </div>
                <div style={{ textAlign:"right", minWidth:64 }}>
                  <div style={{ fontSize:18, fontWeight:900, color:isOpen?C.blue:C.text }}>{formatDuration(ms)}</div>
                  {isOpen && <div style={{ fontSize:11, color:C.amber, fontWeight:700 }}>En curso</div>}
                </div>
                <div style={{ display:"flex", gap:6 }}>
                  {isAdmin && <button onClick={()=>setEditingFichaje(f)} style={{ ...btnS, padding:"6px 10px", fontSize:12 }}>✏️</button>}
                  {!isAdmin && f.userId === currentUser.uid && (
                    <button onClick={()=>{ setSolicitudFichaje(f); setShowSolicitudModal(true); }} style={{ ...btnS, padding:"6px 10px", fontSize:12 }} title="Solicitar corrección">📤</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          TAB: HISTORIAL
      ══════════════════════════════════════════════════════════════════════ */}
      {activeTab === "historial" && (
        <div style={card}>
          <div style={{ padding:"14px 20px", borderBottom:`1px solid ${C.border}` }}>
            <h3 style={{ margin:0, fontSize:15, fontWeight:800, color:C.text }}>Historial de fichajes</h3>
          </div>
          {fichajes.filter(f => {
            if (!isAdmin && f.userId !== currentUser.uid) return false;
            if (isAdmin && viewUser !== "all" && f.userId !== viewUser) return false;
            return true;
          }).slice(0,80).map(f => {
            const user = users.find(u => u.uid === f.userId);
            const d = f.entryAt?.toDate ? f.entryAt.toDate() : new Date(f.entryAt);
            const ms = getDurationMs(f.entryAt, f.exitAt);
            const isOpen = !f.exitAt;
            return (
              <div key={f.id} style={{ display:"flex", alignItems:"center", gap:14, padding:"12px 20px", borderBottom:`1px solid ${C.border}` }}
                onMouseEnter={e=>e.currentTarget.style.background=C.bg}
                onMouseLeave={e=>e.currentTarget.style.background=""}>
                <div style={{ width:44, textAlign:"center", flexShrink:0 }}>
                  <div style={{ fontSize:17, fontWeight:900, color:C.text }}>{d.getDate()}</div>
                  <div style={{ fontSize:10, color:C.textSoft, textTransform:"uppercase", fontWeight:700 }}>{MONTHS[d.getMonth()].slice(0,3)}</div>
                </div>
                <div style={{ width:1, height:32, background:C.border, flexShrink:0 }}/>
                {isAdmin && <Avatar user={user} size={26}/>}
                <div style={{ flex:1 }}>
                  {isAdmin && <div style={{ fontSize:12, fontWeight:700, color:C.textMid, marginBottom:1 }}>{user?.name || f.userName}</div>}
                  <div style={{ fontSize:13, color:C.textSoft, display:"flex", gap:12, flexWrap:"wrap" }}>
                    <span style={{ color:C.text, fontWeight:600 }}>▶ {formatTime(f.entryAt)}</span>
                    <span style={{ color:isOpen?C.amber:C.textSoft }}>⏹ {isOpen?"Sin salida":formatTime(f.exitAt)}</span>
                    {f.note && <span style={{ fontStyle:"italic", fontSize:11 }}>📝 {f.note}</span>}
                    {f.editedBy && <span style={{ fontSize:10, background:C.amberPale, color:C.amber, borderRadius:20, padding:"1px 6px", fontWeight:700 }}>editado</span>}
                    {f.approvedFrom && <span style={{ fontSize:10, background:C.greenPale, color:C.green, borderRadius:20, padding:"1px 6px", fontWeight:700 }}>✅ solicitud</span>}
                  </div>
                </div>
                <div style={{ fontWeight:800, fontSize:14, color:isOpen?C.amber:C.text, minWidth:52, textAlign:"right" }}>
                  {isOpen ? "..." : formatDuration(ms)}
                </div>
                <div style={{ display:"flex", gap:6 }}>
                  {isAdmin && <button onClick={()=>setEditingFichaje(f)} style={{ ...btnS, padding:"5px 9px", fontSize:12 }}>✏️</button>}
                  {!isAdmin && f.userId === currentUser.uid && (
                    <button onClick={()=>{ setSolicitudFichaje(f); setShowSolicitudModal(true); }} style={{ ...btnS, padding:"5px 9px", fontSize:12 }} title="Solicitar corrección">📤</button>
                  )}
                </div>
              </div>
            );
          })}
          {fichajes.length === 0 && <div style={{ padding:"48px 20px", textAlign:"center", color:C.textSoft }}><div style={{ fontSize:40, marginBottom:10 }}>📋</div><p style={{ margin:0 }}>No hay fichajes todavía.</p></div>}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          TAB: MENSUAL
      ══════════════════════════════════════════════════════════════════════ */}
      {activeTab === "mensual" && (
        <div>
          <div style={{ display:"flex", alignItems:"center", gap:16, marginBottom:16 }}>
            <button style={btnS} onClick={()=>setMonthOffset(o=>o-1)}>‹ Anterior</button>
            <h3 style={{ margin:0, flex:1, textAlign:"center", fontSize:17, fontWeight:800, color:C.text }}>{MONTHS[month]} {year}</h3>
            <button style={btnS} onClick={()=>setMonthOffset(o=>o+1)} disabled={monthOffset>=0}>Siguiente ›</button>
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(190px,1fr))", gap:14, marginBottom:20 }}>
            {usersToShow.map(u => {
              const ms = monthTotalMs(u.uid);
              const workDays = days.filter(d=>!isWeekend(d)).length;
              const pct = workDays>0 ? Math.min(100,Math.round(ms/(workDays*8*3600000)*100)) : 0;
              return (
                <div key={u.uid} style={{ background:C.white, borderRadius:14, padding:16, border:`1px solid ${C.border}`, boxShadow:"0 2px 8px rgba(26,79,214,.06)" }}>
                  <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:10 }}>
                    <Avatar user={u} size={30}/>
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ fontWeight:700, fontSize:13, color:C.text, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{u.name}</div>
                      <div style={{ fontSize:11, color:C.textSoft }}>{MONTHS[month]}</div>
                    </div>
                  </div>
                  <div style={{ fontSize:24, fontWeight:900, color:C.text, marginBottom:5 }}>{formatDuration(ms)||"0h"}</div>
                  <div style={{ height:5, background:C.bg, borderRadius:3, overflow:"hidden", marginBottom:4 }}>
                    <div style={{ height:"100%", width:`${pct}%`, background:`linear-gradient(90deg,${C.blue},${C.fuchsia})`, borderRadius:3, transition:"width .4s" }}/>
                  </div>
                  <div style={{ fontSize:11, color:C.textSoft }}>{pct}% de horas laborables</div>
                </div>
              );
            })}
          </div>
          <div style={card}>
            <div style={{ overflowX:"auto" }}>
              <table style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
                <thead>
                  <tr style={{ background:C.bg }}>
                    <th style={{ padding:"10px 14px", textAlign:"left", color:C.textMid, fontWeight:700, fontSize:11, letterSpacing:.5, textTransform:"uppercase", whiteSpace:"nowrap", position:"sticky", left:0, background:C.bg, zIndex:1 }}>
                      {isAdmin?"Persona":"Día"}
                    </th>
                    {isAdmin ? days.map(day=>(
                      <th key={day.toISOString()} style={{ padding:"10px 5px", textAlign:"center", color:isWeekend(day)?C.textSoft:C.textMid, fontWeight:isWeekend(day)?400:700, fontSize:11, whiteSpace:"nowrap", minWidth:50, background:isWeekend(day)?"#f8faff":C.bg }}>
                        <div>{day.getDate()}</div><div style={{ fontWeight:400, textTransform:"uppercase", fontSize:9 }}>{WEEKDAYS[day.getDay()]}</div>
                      </th>
                    )) : <th style={{ padding:"10px 14px", textAlign:"right", color:C.textMid, fontWeight:700, fontSize:11, letterSpacing:.5, textTransform:"uppercase" }}>Horas</th>}
                    <th style={{ padding:"10px 14px", textAlign:"right", color:C.textMid, fontWeight:700, fontSize:11, letterSpacing:.5, textTransform:"uppercase", whiteSpace:"nowrap" }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {isAdmin ? usersToShow.map((u,ri)=>(
                    <tr key={u.uid} style={{ background:ri%2===0?C.white:"#fafbff" }}>
                      <td style={{ padding:"10px 14px", fontWeight:700, color:C.text, whiteSpace:"nowrap", position:"sticky", left:0, background:ri%2===0?C.white:"#fafbff", zIndex:1 }}>
                        <div style={{ display:"flex", alignItems:"center", gap:8 }}><Avatar user={u} size={20}/>{u.name.split(" ")[0]}</div>
                      </td>
                      {days.map(day=>{
                        const dk=toDateKey(day);
                        const uFich=byDateByUser[dk]?.[u.uid]||[];
                        const ms=uFich.reduce((acc,f)=>acc+(getDurationMs(f.entryAt,f.exitAt)||0),0);
                        const hasOpen=uFich.some(f=>!f.exitAt);
                        return (
                          <td key={dk} style={{ padding:"7px 4px", textAlign:"center", background:isWeekend(day)?"#f8faff":ri%2===0?C.white:"#fafbff" }}>
                            {ms>0 ? <span style={{ fontSize:11, fontWeight:700, color:ms>=6*3600000?C.green:C.amber, background:ms>=6*3600000?C.greenPale:C.amberPale, padding:"2px 4px", borderRadius:4, whiteSpace:"nowrap" }}>{formatDuration(ms)}</span>
                            : hasOpen ? <span style={{ fontSize:11, color:C.blue, fontWeight:700 }}>…</span>
                            : isWeekend(day) ? <span style={{ fontSize:11, color:C.border }}>—</span>
                            : <span style={{ fontSize:11, color:C.border }}>·</span>}
                          </td>
                        );
                      })}
                      <td style={{ padding:"10px 14px", textAlign:"right", fontWeight:900, fontSize:14, color:C.text, whiteSpace:"nowrap" }}>{formatDuration(monthTotalMs(u.uid))}</td>
                    </tr>
                  )) : days.map(day=>{
                    const dk=toDateKey(day);
                    const uFich=byDateByUser[dk]?.[currentUser.uid]||[];
                    const ms=uFich.reduce((acc,f)=>acc+(getDurationMs(f.entryAt,f.exitAt)||0),0);
                    const hasOpen=uFich.some(f=>!f.exitAt);
                    const isToday2=dk===todayKey;
                    return (
                      <tr key={dk} style={{ background:isToday2?C.bluePale:isWeekend(day)?"#f8faff":C.white, borderBottom:`1px solid ${C.border}` }}>
                        <td style={{ padding:"10px 14px", fontWeight:isToday2?800:500, color:isToday2?C.blue:isWeekend(day)?C.textSoft:C.text }}>
                          {day.getDate()} {WEEKDAYS[day.getDay()]} {isToday2&&<span style={{ fontSize:10, background:C.blue, color:"#fff", borderRadius:20, padding:"1px 6px", fontWeight:700, marginLeft:6 }}>Hoy</span>}
                        </td>
                        <td style={{ padding:"10px 14px", textAlign:"right" }}>
                          {ms>0 ? <span style={{ fontWeight:800, fontSize:14, color:ms>=6*3600000?C.green:C.amber }}>{formatDuration(ms)}</span>
                          : hasOpen ? <span style={{ fontSize:13, color:C.blue, fontWeight:700 }}>En curso...</span>
                          : isWeekend(day) ? <span style={{ fontSize:12, color:C.textSoft }}>Fin de semana</span>
                          : <span style={{ fontSize:12, color:C.border }}>–</span>}
                        </td>
                        <td style={{ padding:"10px 14px", textAlign:"right" }}>
                          {uFich.map(f=><div key={f.id} style={{ fontSize:11, color:C.textSoft }}>{formatTime(f.entryAt)} → {f.exitAt?formatTime(f.exitAt):"…"}</div>)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {isAdmin && (
                  <tfoot>
                    <tr style={{ background:C.bg, borderTop:`2px solid ${C.border}` }}>
                      <td style={{ padding:"10px 14px", fontWeight:800, color:C.textMid, fontSize:11, textTransform:"uppercase", letterSpacing:.5, position:"sticky", left:0, background:C.bg }}>Total equipo</td>
                      {days.map(day=>{
                        const dk=toDateKey(day);
                        const ms=usersToShow.reduce((acc,u)=>{const uFich=byDateByUser[dk]?.[u.uid]||[];return acc+uFich.reduce((a,f)=>a+(getDurationMs(f.entryAt,f.exitAt)||0),0);},0);
                        return <td key={dk} style={{ padding:"7px 4px", textAlign:"center" }}>{ms>0?<span style={{ fontSize:10, fontWeight:700, color:C.textMid }}>{formatDuration(ms)}</span>:<span style={{ color:C.border, fontSize:10 }}>·</span>}</td>;
                      })}
                      <td style={{ padding:"10px 14px", textAlign:"right", fontWeight:900, fontSize:14, color:C.text }}>{formatDuration(usersToShow.reduce((acc,u)=>acc+monthTotalMs(u.uid),0))}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          TAB: SOLICITUDES
      ══════════════════════════════════════════════════════════════════════ */}
      {activeTab === "solicitudes" && (
        <div>
          {/* Member: button to create new request */}
          {!isAdmin && (
            <div style={{ display:"flex", justifyContent:"flex-end", marginBottom:14 }}>
              <button onClick={()=>{ setSolicitudFichaje(null); setShowSolicitudModal(true); }} style={btnP}>
                + Solicitar fichaje olvidado
              </button>
            </div>
          )}

          {solicitudes.length === 0 && (
            <div style={{ ...card, padding:"48px 20px", textAlign:"center", color:C.textSoft }}>
              <div style={{ fontSize:40, marginBottom:10 }}>📨</div>
              <p style={{ margin:0, fontSize:14 }}>No hay solicitudes todavía.</p>
            </div>
          )}

          {/* Group: pending first, then rest */}
          {["pending","approved","rejected"].map(status => {
            const group = solicitudes.filter(s=>s.status===status);
            if(group.length===0) return null;
            const meta = STATUS_META[status];
            return (
              <div key={status} style={{ marginBottom:20 }}>
                <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:10 }}>
                  <span style={{ fontSize:16 }}>{meta.icon}</span>
                  <h3 style={{ margin:0, fontSize:13, fontWeight:800, color:C.textMid, textTransform:"uppercase", letterSpacing:.6 }}>{meta.label} ({group.length})</h3>
                </div>
                <div style={card}>
                  {group.map((sol,i) => {
                    const user = users.find(u=>u.uid===sol.userId);
                    const created = sol.createdAt?.toDate?.();
                    return (
                      <div key={sol.id} style={{ display:"flex", alignItems:"center", gap:14, padding:"14px 20px", borderBottom: i<group.length-1?`1px solid ${C.border}`:"none", transition:"background .1s" }}
                        onMouseEnter={e=>e.currentTarget.style.background=C.bg}
                        onMouseLeave={e=>e.currentTarget.style.background=""}>
                        <Avatar user={user} size={36}/>
                        <div style={{ flex:1, minWidth:0 }}>
                          <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:4, flexWrap:"wrap" }}>
                            <span style={{ fontWeight:700, fontSize:14, color:C.text }}>{user?.name || sol.userName}</span>
                            <span style={{ fontSize:11, background:sol.type==="nuevo"?C.bluePale:C.fuchsiaPale, color:sol.type==="nuevo"?C.blue:C.fuchsia, borderRadius:20, padding:"2px 8px", fontWeight:700 }}>
                              {sol.type==="nuevo"?"Fichaje nuevo":"Corrección"}
                            </span>
                            <StatusBadge status={sol.status}/>
                          </div>
                          <div style={{ fontSize:13, color:C.textSoft, display:"flex", gap:14, flexWrap:"wrap" }}>
                            <span>📅 {sol.date}</span>
                            <span>▶ {sol.entry}</span>
                            {sol.exit && <span>⏹ {sol.exit}</span>}
                          </div>
                          <div style={{ fontSize:12, color:C.textMid, marginTop:4, fontStyle:"italic" }}>"{sol.reason}"</div>
                          {sol.adminNote && (
                            <div style={{ fontSize:12, color:sol.status==="approved"?C.green:C.red, marginTop:4, fontWeight:600 }}>
                              Admin: "{sol.adminNote}"
                            </div>
                          )}
                          {created && <div style={{ fontSize:11, color:C.textSoft, marginTop:3 }}>{created.toLocaleDateString("es-ES",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}</div>}
                        </div>
                        {isAdmin && sol.status==="pending" && (
                          <button onClick={()=>setReviewingSolicitud(sol)} style={{ ...btnP, whiteSpace:"nowrap", fontSize:13, padding:"8px 16px" }}>
                            Revisar →
                          </button>
                        )}
                        {(!isAdmin || sol.status!=="pending") && (
                          <button onClick={()=>setReviewingSolicitud(sol)} style={{ ...btnS, whiteSpace:"nowrap", fontSize:13, padding:"8px 14px" }}>
                            Ver
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── MODALS ── */}
      {showSolicitudModal && (
        <SolicitudModal
          currentUser={currentUser}
          fichaje={solicitudFichaje}
          onClose={()=>{ setShowSolicitudModal(false); setSolicitudFichaje(null); }}
          onSend={handleSendSolicitud}
        />
      )}
      {editingFichaje && (
        <EditFichajeModal fichaje={editingFichaje} onSave={handleEditSave} onClose={()=>setEditingFichaje(null)}/>
      )}
      {reviewingSolicitud && (
        <ReviewModal
          solicitud={reviewingSolicitud}
          users={users}
          onApprove={handleApprove}
          onReject={handleReject}
          onClose={()=>setReviewingSolicitud(null)}
        />
      )}
    </div>
  );
}
