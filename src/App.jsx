import { useState, useEffect, useRef } from "react";
import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "firebase/auth";
import Fichajes from "./Fichajes.jsx";
import {
  collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot,
  query, orderBy, serverTimestamp, getDoc,
} from "firebase/firestore";
import LoginScreen from "./LoginScreen.jsx";

// ── PALETTE ──────────────────────────────────────────────────────────────────
const C = {
  blue:"#1A4FD6", blueDark:"#0F318E", blueDeep:"#0A1E5C",
  bluePale:"#E8EFFE", fuchsia:"#D61AA0", fuchsiaDark:"#9C0D72",
  fuchsiaLight:"#F472D0", fuchsiaPale:"#FDEAF8",
  white:"#FFFFFF", bg:"#F0F4FF", border:"#D8E2FA",
  text:"#0D1B4B", textMid:"#3A4F8A", textSoft:"#7A8DC4", gray:"#94a3b8",
  green:"#059669", greenPale:"#ECFDF5", amber:"#D97706",
  red:"#DC2626", redPale:"#FEF2F2",
};

const STATUSES = {
  todo:          { label:"Por hacer",   color:C.textSoft, bg:"#EEF2FF" },
  "in-progress": { label:"En progreso", color:C.blue,     bg:C.bluePale },
  review:        { label:"En revisión", color:C.fuchsia,  bg:C.fuchsiaPale },
  done:          { label:"Completado",  color:C.green,    bg:C.greenPale },
};
const PRIORITIES = {
  low:    { label:"Baja",  color:C.gray },
  medium: { label:"Media", color:C.amber },
  high:   { label:"Alta",  color:C.fuchsia },
};
const PROJECT_COLORS = [C.blue,C.fuchsia,"#7C3AED","#0891B2",C.green,C.amber,C.red,"#9333EA","#0D9488","#DB2777"];
const TAG_COLORS = ["#6366f1","#D61AA0","#0891B2","#059669","#D97706","#7C3AED","#DC2626","#0D9488"];
const ESTIMATE_OPTIONS = ["","30 min","1h","2h","4h","1 día","2 días","3 días","1 semana","2 semanas"];

const fmtDate = d => { if(!d)return"–"; const[y,m,day]=d.split("-"); return`${day}/${m}/${y}`; };
const isOverdue = d => d && new Date(d) < new Date();

// ── STYLES ────────────────────────────────────────────────────────────────────
const inp = { width:"100%", padding:"9px 12px", border:`1.5px solid ${C.border}`, borderRadius:8, fontSize:14, fontFamily:"inherit", outline:"none", boxSizing:"border-box", color:C.text, background:C.white };
const lbl = { display:"block", fontSize:12, fontWeight:700, color:C.textMid, marginBottom:5, marginTop:14 };
const btnPri = { padding:"9px 18px", background:`linear-gradient(135deg,${C.blue},${C.fuchsia})`, color:"#fff", border:"none", borderRadius:8, fontWeight:700, cursor:"pointer", fontSize:14, fontFamily:"inherit", boxShadow:`0 4px 14px rgba(214,26,160,.25)` };
const btnSec = { padding:"9px 14px", background:C.bluePale, color:C.blue, border:`1px solid ${C.border}`, borderRadius:8, fontWeight:600, cursor:"pointer", fontSize:14, fontFamily:"inherit" };
const icoBtn = { background:"transparent", border:"none", cursor:"pointer", fontSize:15, padding:"2px 5px", borderRadius:4, opacity:.55, lineHeight:1 };

// ── TINY COMPONENTS ───────────────────────────────────────────────────────────
function Avatar({ user, size=28 }) {
  return <div title={user?.name} style={{ width:size, height:size, borderRadius:"50%", background:user?.color||C.blue, display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontSize:size*0.36, fontWeight:800, flexShrink:0, fontFamily:"inherit" }}>{user?.avatar||"?"}</div>;
}
function PriorityDot({ priority }) {
  const p=PRIORITIES[priority]||PRIORITIES.low;
  return <span style={{ display:"inline-flex", alignItems:"center", gap:5, fontSize:12, color:p.color, fontWeight:700 }}><span style={{ width:7, height:7, borderRadius:"50%", background:p.color, display:"inline-block" }}/>{p.label}</span>;
}
function Tag({ label, color }) {
  return <span style={{ padding:"2px 8px", borderRadius:20, fontSize:11, fontWeight:700, background:color+"22", color, whiteSpace:"nowrap" }}>{label}</span>;
}
function Overlay({ children, onClose, width=560 }) {
  return (
    <div style={{ position:"fixed", inset:0, background:"rgba(10,30,92,.5)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:1000, backdropFilter:"blur(3px)" }} onClick={onClose}>
      <div style={{ background:C.white, borderRadius:20, padding:32, width, maxWidth:"95vw", boxShadow:"0 24px 80px rgba(10,30,92,.25)", maxHeight:"90vh", overflowY:"auto" }} onClick={e=>e.stopPropagation()}>{children}</div>
    </div>
  );
}
function EmptyState({ msg="No hay tareas todavía." }) {
  return <div style={{ textAlign:"center", padding:"60px 20px", color:C.textSoft }}><div style={{ fontSize:48, marginBottom:12 }}>📋</div><p style={{ margin:0, fontSize:15, fontWeight:600 }}>{msg}</p></div>;
}

// ── TAG SELECTOR ──────────────────────────────────────────────────────────────
function TagSelector({ selected=[], allTags=[], onChange }) {
  const [newTag, setNewTag] = useState("");
  const toggle = tag => onChange(selected.includes(tag)?selected.filter(t=>t!==tag):[...selected,tag]);
  const add = () => { const t=newTag.trim(); if(t){toggle(t);} setNewTag(""); };
  return (
    <div>
      <div style={{ display:"flex", flexWrap:"wrap", gap:6, marginBottom:8 }}>
        {allTags.map((tag,i)=>(
          <div key={tag} onClick={()=>toggle(tag)} style={{ padding:"3px 10px", borderRadius:20, fontSize:12, fontWeight:700, cursor:"pointer", background:selected.includes(tag)?TAG_COLORS[i%TAG_COLORS.length]+"33":C.bg, color:selected.includes(tag)?TAG_COLORS[i%TAG_COLORS.length]:C.textSoft, border:`1.5px solid ${selected.includes(tag)?TAG_COLORS[i%TAG_COLORS.length]:C.border}`, transition:"all .1s" }}>{tag}</div>
        ))}
      </div>
      <div style={{ display:"flex", gap:8 }}>
        <input style={{ ...inp, flex:1, padding:"7px 10px", fontSize:13 }} value={newTag} onChange={e=>setNewTag(e.target.value)} onKeyDown={e=>e.key==="Enter"&&add()} placeholder="Nueva etiqueta... (Enter)"/>
        <button style={{ ...btnSec, padding:"7px 12px" }} onClick={add}>+</button>
      </div>
    </div>
  );
}

// ── TASK MODAL ────────────────────────────────────────────────────────────────
function TaskModal({ task, projects, users, currentUser, allTags, onSave, onClose, onDelete }) {
  const isNew = !task?.firestoreId;
  const [form, setForm] = useState({ title:"", description:"", status:"todo", priority:"medium", assignee:"", dueDate:"", startDate:"", projectId:projects[0]?.firestoreId||"", tags:[], estimate:"", ...task });
  const [subtasks, setSubtasks] = useState([]);
  const [newSub, setNewSub] = useState("");
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState("");
  const [sending, setSending] = useState(false);
  const [tab, setTab] = useState("details");
  const commentRef = useRef(null);
  const set = (k,v) => setForm(f=>({...f,[k]:v}));

  useEffect(()=>{
    if(isNew) return;
    const unsubSub = onSnapshot(query(collection(db,"tasks",task.firestoreId,"subtasks"),orderBy("createdAt","asc")),snap=>setSubtasks(snap.docs.map(d=>({id:d.id,...d.data()}))));
    const unsubCom = onSnapshot(query(collection(db,"tasks",task.firestoreId,"comments"),orderBy("createdAt","asc")),snap=>setComments(snap.docs.map(d=>({id:d.id,...d.data()}))));
    return ()=>{unsubSub();unsubCom();};
  },[task?.firestoreId]);

  const addSubtask = async () => { if(!newSub.trim()||!task?.firestoreId)return; await addDoc(collection(db,"tasks",task.firestoreId,"subtasks"),{title:newSub.trim(),done:false,createdAt:serverTimestamp()}); setNewSub(""); };
  const toggleSub = async sub => await updateDoc(doc(db,"tasks",task.firestoreId,"subtasks",sub.id),{done:!sub.done});
  const deleteSub = async id => await deleteDoc(doc(db,"tasks",task.firestoreId,"subtasks",id));
  const sendComment = async () => {
    if(!newComment.trim()||!task?.firestoreId)return;
    setSending(true);
    await addDoc(collection(db,"tasks",task.firestoreId,"comments"),{ text:newComment.trim(), authorId:currentUser.uid, authorName:currentUser.name, authorAvatar:currentUser.avatar, authorColor:currentUser.color, createdAt:serverTimestamp() });
    setNewComment(""); setSending(false);
    setTimeout(()=>commentRef.current?.scrollIntoView({behavior:"smooth"}),100);
  };

  const doneSubs = subtasks.filter(s=>s.done).length;
  const tabBtn = t => ({ padding:"7px 14px", border:"none", borderRadius:7, cursor:"pointer", fontFamily:"inherit", fontWeight:700, fontSize:13, background:tab===t?C.white:"transparent", color:tab===t?C.blue:C.textSoft, boxShadow:tab===t?`0 1px 6px rgba(26,79,214,.1)`:"none" });

  return (
    <Overlay onClose={onClose} width={660}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16 }}>
        <h2 style={{ margin:0, fontSize:19, fontWeight:800, color:C.text }}>{isNew?"✨ Nueva tarea":"✏️ Editar tarea"}</h2>
        <button onClick={onClose} style={{ ...icoBtn, fontSize:20, opacity:.4 }}>✕</button>
      </div>

      <input style={{ ...inp, fontSize:16, fontWeight:700 }} value={form.title} onChange={e=>set("title",e.target.value)} placeholder="¿Qué hay que hacer?" autoFocus/>

      {!isNew&&(
        <div style={{ display:"flex", background:C.bg, borderRadius:9, padding:3, gap:2, margin:"16px 0 0" }}>
          <button style={tabBtn("details")} onClick={()=>setTab("details")}>📋 Detalles</button>
          <button style={tabBtn("subtasks")} onClick={()=>setTab("subtasks")}>☑️ Subtareas {subtasks.length>0&&`(${doneSubs}/${subtasks.length})`}</button>
          <button style={tabBtn("comments")} onClick={()=>setTab("comments")}>💬 Comentarios {comments.length>0&&`(${comments.length})`}</button>
        </div>
      )}

      {(tab==="details"||isNew)&&(
        <>
          <label style={lbl}>Descripción</label>
          <textarea style={{ ...inp, height:72, resize:"vertical" }} value={form.description||""} onChange={e=>set("description",e.target.value)} placeholder="Añade contexto o detalles..."/>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:14 }}>
            <div><label style={lbl}>Proyecto</label><select style={inp} value={form.projectId} onChange={e=>set("projectId",e.target.value)}>{projects.map(p=><option key={p.firestoreId} value={p.firestoreId}>{p.name}</option>)}</select></div>
            <div><label style={lbl}>Asignado a</label><select style={inp} value={form.assignee||""} onChange={e=>set("assignee",e.target.value)}><option value="">Sin asignar</option>{users.map(u=><option key={u.uid} value={u.uid}>{u.name}</option>)}</select></div>
            <div><label style={lbl}>Estado</label><select style={inp} value={form.status} onChange={e=>set("status",e.target.value)}>{Object.entries(STATUSES).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</select></div>
            <div><label style={lbl}>Prioridad</label><select style={inp} value={form.priority} onChange={e=>set("priority",e.target.value)}>{Object.entries(PRIORITIES).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</select></div>
            <div><label style={lbl}>Fecha inicio</label><input type="date" style={inp} value={form.startDate||""} onChange={e=>set("startDate",e.target.value)}/></div>
            <div><label style={lbl}>Fecha límite</label><input type="date" style={inp} value={form.dueDate||""} onChange={e=>set("dueDate",e.target.value)}/></div>
            <div><label style={lbl}>Estimación</label><select style={inp} value={form.estimate||""} onChange={e=>set("estimate",e.target.value)}>{ESTIMATE_OPTIONS.map(o=><option key={o} value={o}>{o||"Sin estimar"}</option>)}</select></div>
          </div>
          <label style={lbl}>Etiquetas</label>
          <TagSelector selected={form.tags||[]} allTags={allTags} onChange={v=>set("tags",v)}/>
        </>
      )}

      {tab==="subtasks"&&!isNew&&(
        <div style={{ marginTop:16 }}>
          {subtasks.length>0&&(
            <div style={{ marginBottom:14 }}>
              <div style={{ display:"flex", justifyContent:"space-between", marginBottom:6 }}>
                <span style={{ fontSize:12, color:C.textSoft, fontWeight:600 }}>{doneSubs} de {subtasks.length} completadas</span>
                <span style={{ fontSize:12, fontWeight:800, color:C.blue }}>{subtasks.length>0?Math.round(doneSubs/subtasks.length*100):0}%</span>
              </div>
              <div style={{ height:6, background:C.bg, borderRadius:3, overflow:"hidden" }}>
                <div style={{ height:"100%", width:`${subtasks.length>0?Math.round(doneSubs/subtasks.length*100):0}%`, background:`linear-gradient(90deg,${C.blue},${C.fuchsia})`, borderRadius:3, transition:"width .4s" }}/>
              </div>
            </div>
          )}
          <div style={{ display:"flex", flexDirection:"column", gap:8, marginBottom:14 }}>
            {subtasks.map(sub=>(
              <div key={sub.id} style={{ display:"flex", alignItems:"center", gap:10, padding:"10px 12px", background:C.bg, borderRadius:8 }}>
                <div onClick={()=>toggleSub(sub)} style={{ width:18, height:18, borderRadius:5, border:`2px solid ${sub.done?C.blue:C.border}`, background:sub.done?C.blue:"transparent", cursor:"pointer", flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center" }}>
                  {sub.done&&<span style={{ color:"#fff", fontSize:11, fontWeight:900 }}>✓</span>}
                </div>
                <span style={{ flex:1, fontSize:14, color:sub.done?C.textSoft:C.text, textDecoration:sub.done?"line-through":"none" }}>{sub.title}</span>
                <button onClick={()=>deleteSub(sub.id)} style={{ ...icoBtn, fontSize:13 }}>🗑️</button>
              </div>
            ))}
            {subtasks.length===0&&<p style={{ color:C.textSoft, fontSize:13, textAlign:"center", padding:"16px 0", margin:0 }}>No hay subtareas todavía.</p>}
          </div>
          <div style={{ display:"flex", gap:8 }}>
            <input style={{ ...inp, flex:1 }} value={newSub} onChange={e=>setNewSub(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addSubtask()} placeholder="Añadir subtarea... (Enter)"/>
            <button style={btnPri} onClick={addSubtask}>+</button>
          </div>
        </div>
      )}

      {tab==="comments"&&!isNew&&(
        <div style={{ marginTop:16 }}>
          <div style={{ maxHeight:260, overflowY:"auto", display:"flex", flexDirection:"column", gap:12, marginBottom:16 }}>
            {comments.length===0&&<p style={{ margin:0, color:C.textSoft, fontSize:13, textAlign:"center", padding:"20px 0" }}>Sé el primero en comentar...</p>}
            {comments.map(c=>{
              const ts=c.createdAt?.toDate?.();
              return (
                <div key={c.id} style={{ display:"flex", gap:10 }}>
                  <div style={{ width:30, height:30, borderRadius:"50%", background:c.authorColor||C.blue, display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontWeight:800, fontSize:11, flexShrink:0 }}>{c.authorAvatar||"?"}</div>
                  <div style={{ flex:1 }}>
                    <div style={{ display:"flex", gap:8, alignItems:"baseline", marginBottom:4 }}>
                      <span style={{ fontWeight:700, fontSize:13, color:C.text }}>{c.authorName}</span>
                      {ts&&<span style={{ fontSize:11, color:C.textSoft }}>{ts.toLocaleDateString("es-ES",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}</span>}
                    </div>
                    <div style={{ background:C.bg, borderRadius:"4px 12px 12px 12px", padding:"8px 12px", fontSize:13.5, color:C.text, lineHeight:1.5 }}>{c.text}</div>
                  </div>
                </div>
              );
            })}
            <div ref={commentRef}/>
          </div>
          <div style={{ display:"flex", gap:10 }}>
            <Avatar user={currentUser} size={32}/>
            <input style={{ ...inp, flex:1 }} value={newComment} onChange={e=>setNewComment(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendComment();}}} placeholder="Escribe un comentario... (Enter)"/>
            <button onClick={sendComment} disabled={sending||!newComment.trim()} style={{ ...btnPri, padding:"9px 14px", opacity:sending||!newComment.trim()?.5:1 }}>{sending?"...":"→"}</button>
          </div>
        </div>
      )}

      <div style={{ display:"flex", gap:10, marginTop:24, justifyContent:"space-between", borderTop:`1px solid ${C.border}`, paddingTop:20 }}>
        {!isNew&&<button onClick={()=>{if(confirm("¿Eliminar esta tarea?"))onDelete(task.firestoreId);}} style={{ ...btnSec, color:C.red, borderColor:C.redPale, background:C.redPale }}>🗑️ Eliminar</button>}
        <div style={{ display:"flex", gap:10, marginLeft:"auto" }}>
          <button style={btnSec} onClick={onClose}>Cancelar</button>
          <button style={btnPri} onClick={()=>form.title.trim()&&onSave(form)}>{isNew?"Crear tarea":"Guardar cambios"}</button>
        </div>
      </div>
    </Overlay>
  );
}

// ── PROJECT MODAL ──────────────────────────────────────────────────────────────
function ProjectModal({ project, onSave, onClose }) {
  const [form, setForm] = useState(project||{name:"",description:"",color:C.blue});
  const set=(k,v)=>setForm(f=>({...f,[k]:v}));
  return (
    <Overlay onClose={onClose} width={400}>
      <h2 style={{ margin:"0 0 22px", fontSize:19, fontWeight:800, color:C.text }}>{project?"Editar proyecto":"🚀 Nuevo proyecto"}</h2>
      <label style={lbl}>Nombre *</label><input style={inp} value={form.name} onChange={e=>set("name",e.target.value)} placeholder="Nombre del proyecto" autoFocus/>
      <label style={lbl}>Descripción</label><input style={inp} value={form.description||""} onChange={e=>set("description",e.target.value)} placeholder="Descripción breve"/>
      <label style={lbl}>Color</label>
      <div style={{ display:"flex", gap:8, flexWrap:"wrap", padding:"4px 0" }}>{PROJECT_COLORS.map(c=><div key={c} onClick={()=>set("color",c)} style={{ width:28, height:28, borderRadius:"50%", background:c, cursor:"pointer", border:form.color===c?`3px solid ${C.text}`:"3px solid transparent", boxSizing:"border-box" }}/>)}</div>
      <div style={{ display:"flex", gap:12, marginTop:24, justifyContent:"flex-end" }}>
        <button style={btnSec} onClick={onClose}>Cancelar</button>
        <button style={btnPri} onClick={()=>form.name.trim()&&onSave(form)}>{project?"Guardar":"Crear"}</button>
      </div>
    </Overlay>
  );
}

// ── DASHBOARD ──────────────────────────────────────────────────────────────────
function Dashboard({ tasks, users, projects }) {
  const total=tasks.length;
  const byStatus=Object.fromEntries(Object.keys(STATUSES).map(k=>[k,tasks.filter(t=>t.status===k).length]));
  const overdue=tasks.filter(t=>isOverdue(t.dueDate)&&t.status!=="done").length;
  const byUser=users.map(u=>({...u,count:tasks.filter(t=>t.assignee===u.uid).length,done:tasks.filter(t=>t.assignee===u.uid&&t.status==="done").length})).sort((a,b)=>b.count-a.count);
  const byProject=projects.map(p=>({...p,count:tasks.filter(t=>t.projectId===p.firestoreId).length,done:tasks.filter(t=>t.projectId===p.firestoreId&&t.status==="done").length}));
  const StatCard=({label,value,color,icon})=>(
    <div style={{ background:C.white, borderRadius:14, padding:"18px 20px", border:`1px solid ${C.border}`, boxShadow:"0 2px 8px rgba(26,79,214,.06)" }}>
      <div style={{ fontSize:24, marginBottom:6 }}>{icon}</div>
      <div style={{ fontSize:28, fontWeight:900, color:color||C.text, lineHeight:1 }}>{value}</div>
      <div style={{ fontSize:12, color:C.textSoft, fontWeight:600, marginTop:4 }}>{label}</div>
    </div>
  );
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:20 }}>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(5,1fr)", gap:14 }}>
        <StatCard icon="📋" label="Total tareas" value={total}/>
        <StatCard icon="⏳" label="Por hacer" value={byStatus.todo||0} color={C.textSoft}/>
        <StatCard icon="🔄" label="En progreso" value={byStatus["in-progress"]||0} color={C.blue}/>
        <StatCard icon="✅" label="Completadas" value={byStatus.done||0} color={C.green}/>
        <StatCard icon="🚨" label="Vencidas" value={overdue} color={overdue>0?C.red:C.textSoft}/>
      </div>
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:20 }}>
        <div style={{ background:C.white, borderRadius:14, padding:20, border:`1px solid ${C.border}`, boxShadow:"0 2px 8px rgba(26,79,214,.06)" }}>
          <h3 style={{ margin:"0 0 16px", fontSize:13, fontWeight:800, color:C.textMid, textTransform:"uppercase", letterSpacing:.6 }}>📁 Por proyecto</h3>
          {byProject.length===0&&<p style={{ color:C.textSoft, fontSize:13 }}>Sin proyectos.</p>}
          {byProject.map(p=>{const pct=p.count>0?Math.round(p.done/p.count*100):0;return(
            <div key={p.firestoreId} style={{ marginBottom:14 }}>
              <div style={{ display:"flex", justifyContent:"space-between", marginBottom:5 }}>
                <div style={{ display:"flex", alignItems:"center", gap:8 }}><div style={{ width:10, height:10, borderRadius:"50%", background:p.color }}/><span style={{ fontSize:13, fontWeight:700, color:C.text }}>{p.name}</span></div>
                <span style={{ fontSize:12, color:C.textSoft }}>{p.done}/{p.count} · {pct}%</span>
              </div>
              <div style={{ height:5, background:C.bg, borderRadius:3, overflow:"hidden" }}><div style={{ height:"100%", width:`${pct}%`, background:p.color, borderRadius:3, transition:"width .4s" }}/></div>
            </div>
          );})}
        </div>
        <div style={{ background:C.white, borderRadius:14, padding:20, border:`1px solid ${C.border}`, boxShadow:"0 2px 8px rgba(26,79,214,.06)" }}>
          <h3 style={{ margin:"0 0 16px", fontSize:13, fontWeight:800, color:C.textMid, textTransform:"uppercase", letterSpacing:.6 }}>👥 Carga del equipo</h3>
          {byUser.map(u=>{const pct=u.count>0?Math.round(u.done/u.count*100):0;return(
            <div key={u.uid} style={{ display:"flex", alignItems:"center", gap:12, marginBottom:12 }}>
              <Avatar user={u} size={32}/>
              <div style={{ flex:1 }}>
                <div style={{ display:"flex", justifyContent:"space-between", marginBottom:4 }}>
                  <span style={{ fontSize:13, fontWeight:700, color:C.text }}>{u.name}</span>
                  <span style={{ fontSize:12, color:C.textSoft }}>{u.count} tareas · {pct}%</span>
                </div>
                <div style={{ height:5, background:C.bg, borderRadius:3, overflow:"hidden" }}><div style={{ height:"100%", width:`${pct}%`, background:u.color, borderRadius:3, transition:"width .4s" }}/></div>
              </div>
            </div>
          );})}
        </div>
      </div>
      <div style={{ background:C.white, borderRadius:14, padding:20, border:`1px solid ${C.border}`, boxShadow:"0 2px 8px rgba(26,79,214,.06)" }}>
        <h3 style={{ margin:"0 0 14px", fontSize:13, fontWeight:800, color:C.textMid, textTransform:"uppercase", letterSpacing:.6 }}>🔥 Tareas urgentes pendientes</h3>
        <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
          {tasks.filter(t=>t.priority==="high"&&t.status!=="done").slice(0,6).map(t=>{
            const user=users.find(u=>u.uid===t.assignee);
            const proj=projects.find(p=>p.firestoreId===t.projectId);
            const over=isOverdue(t.dueDate);
            return <div key={t.firestoreId} style={{ display:"flex", alignItems:"center", gap:12, padding:"10px 12px", background:C.bg, borderRadius:10 }}>
              <div style={{ width:8, height:8, borderRadius:"50%", background:C.fuchsia, flexShrink:0 }}/>
              <span style={{ flex:1, fontWeight:600, fontSize:13, color:C.text }}>{t.title}</span>
              {proj&&<span style={{ fontSize:11, color:proj.color, fontWeight:700 }}>{proj.name}</span>}
              {t.dueDate&&<span style={{ fontSize:11, color:over?C.red:C.textSoft, fontWeight:over?700:400 }}>📅 {fmtDate(t.dueDate)}</span>}
              {user&&<Avatar user={user} size={22}/>}
            </div>;
          })}
          {tasks.filter(t=>t.priority==="high"&&t.status!=="done").length===0&&<p style={{ color:C.textSoft, fontSize:13, margin:0 }}>🎉 No hay tareas urgentes pendientes.</p>}
        </div>
      </div>
    </div>
  );
}

// ── LIST VIEW ──────────────────────────────────────────────────────────────────
function ListView({ tasks, users, projects, allTags, onEdit, onStatusChange, filterTag, setFilterTag }) {
  return (
    <div>
      {allTags.length>0&&(
        <div style={{ display:"flex", gap:6, flexWrap:"wrap", padding:"10px 14px", borderBottom:`1px solid ${C.border}`, alignItems:"center" }}>
          <span style={{ fontSize:11, fontWeight:700, color:C.textSoft }}>🏷</span>
          {["all",...allTags].map((tag,i)=>{
            const isAll=tag==="all";
            const active=filterTag===tag;
            const color=isAll?C.blue:TAG_COLORS[(i-1)%TAG_COLORS.length];
            return <div key={tag} onClick={()=>setFilterTag(tag)} style={{ padding:"2px 10px", borderRadius:20, fontSize:12, fontWeight:700, cursor:"pointer", background:active?color:color+"22", color:active?"#fff":color, transition:"all .1s" }}>{isAll?"Todas":tag}</div>;
          })}
        </div>
      )}
      <div style={{ overflowX:"auto" }}>
        <table style={{ width:"100%", borderCollapse:"collapse", fontSize:14 }}>
          <thead><tr style={{ borderBottom:`2px solid ${C.border}`, background:C.bg }}>
            {["Tarea","Proyecto","Estado","Prioridad","Asignado","Fechas","Estimación",""].map(h=><th key={h} style={{ padding:"11px 14px", textAlign:"left", color:C.textMid, fontWeight:700, fontSize:11, letterSpacing:.5, textTransform:"uppercase", whiteSpace:"nowrap" }}>{h}</th>)}
          </tr></thead>
          <tbody>
            {tasks.map(task=>{
              const user=users.find(u=>u.uid===task.assignee);
              const proj=projects.find(p=>p.firestoreId===task.projectId);
              const over=isOverdue(task.dueDate)&&task.status!=="done";
              const s=STATUSES[task.status]||STATUSES.todo;
              return (
                <tr key={task.firestoreId} style={{ borderBottom:`1px solid ${C.border}`, cursor:"pointer" }}
                  onMouseEnter={e=>e.currentTarget.style.background=C.bg}
                  onMouseLeave={e=>e.currentTarget.style.background=""}
                  onClick={()=>onEdit(task)}>
                  <td style={{ padding:"13px 14px", maxWidth:260 }}>
                    <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                      <div onClick={e=>{e.stopPropagation();onStatusChange(task.firestoreId,task.status==="done"?"todo":"done");}} style={{ width:18, height:18, borderRadius:5, flexShrink:0, cursor:"pointer", border:`2px solid ${task.status==="done"?C.blue:C.border}`, background:task.status==="done"?C.blue:"transparent", display:"flex", alignItems:"center", justifyContent:"center" }}>
                        {task.status==="done"&&<span style={{ color:"#fff", fontSize:11, fontWeight:900 }}>✓</span>}
                      </div>
                      <div>
                        <span style={{ fontWeight:600, color:task.status==="done"?C.textSoft:C.text, textDecoration:task.status==="done"?"line-through":"none", display:"block" }}>{task.title}</span>
                        {task.tags?.length>0&&<div style={{ display:"flex", gap:4, flexWrap:"wrap", marginTop:4 }}>{task.tags.map((tag,i)=><Tag key={tag} label={tag} color={TAG_COLORS[i%TAG_COLORS.length]}/>)}</div>}
                      </div>
                    </div>
                  </td>
                  <td style={{ padding:"13px 14px" }}>{proj&&<span style={{ display:"inline-flex", alignItems:"center", gap:6, fontSize:12, color:C.textMid, fontWeight:600 }}><div style={{ width:8, height:8, borderRadius:"50%", background:proj.color }}/>{proj.name}</span>}</td>
                  <td style={{ padding:"13px 14px" }}><span style={{ padding:"3px 10px", borderRadius:20, fontSize:12, fontWeight:700, color:s.color, background:s.bg }}>{s.label}</span></td>
                  <td style={{ padding:"13px 14px" }}><PriorityDot priority={task.priority}/></td>
                  <td style={{ padding:"13px 14px" }}>{user?<div style={{ display:"flex", alignItems:"center", gap:8 }}><Avatar user={user} size={26}/><span style={{ color:C.textMid, fontSize:13 }}>{user.name}</span></div>:<span style={{ color:C.textSoft, fontSize:13 }}>–</span>}</td>
                  <td style={{ padding:"13px 14px", whiteSpace:"nowrap" }}>
                    {task.startDate&&<div style={{ fontSize:11, color:C.textSoft }}>▶ {fmtDate(task.startDate)}</div>}
                    {task.dueDate&&<div style={{ fontSize:12, color:over?C.red:C.textSoft, fontWeight:over?700:400 }}>⏰ {fmtDate(task.dueDate)}</div>}
                  </td>
                  <td style={{ padding:"13px 14px" }}>{task.estimate&&<span style={{ fontSize:12, color:C.textSoft, fontWeight:600 }}>⏱ {task.estimate}</span>}</td>
                  <td style={{ padding:"13px 10px" }}><span onClick={e=>{e.stopPropagation();onEdit(task);}} style={{ ...icoBtn, opacity:.4 }}>✏️</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {tasks.length===0&&<EmptyState/>}
      </div>
    </div>
  );
}

// ── BOARD VIEW ─────────────────────────────────────────────────────────────────
function BoardView({ tasks, users, onEdit }) {
  return (
    <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:16, alignItems:"start" }}>
      {Object.entries(STATUSES).map(([key,meta])=>{
        const col=tasks.filter(t=>t.status===key);
        return (
          <div key={key}>
            <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:12 }}>
              <div style={{ width:10, height:10, borderRadius:"50%", background:meta.color }}/>
              <span style={{ fontWeight:800, fontSize:12, color:C.textMid, textTransform:"uppercase", letterSpacing:.7 }}>{meta.label}</span>
              <span style={{ marginLeft:"auto", background:meta.bg, color:meta.color, borderRadius:20, padding:"1px 9px", fontSize:12, fontWeight:800 }}>{col.length}</span>
            </div>
            <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
              {col.map(task=>{
                const user=users.find(u=>u.uid===task.assignee);
                const over=isOverdue(task.dueDate)&&task.status!=="done";
                return (
                  <div key={task.firestoreId} onClick={()=>onEdit(task)} style={{ background:C.white, borderRadius:12, padding:14, cursor:"pointer", border:`1px solid ${C.border}`, borderTop:`3px solid ${meta.color}`, boxShadow:"0 1px 6px rgba(26,79,214,.06)", transition:"box-shadow .15s, transform .15s" }}
                    onMouseEnter={e=>{e.currentTarget.style.boxShadow="0 6px 20px rgba(26,79,214,.13)";e.currentTarget.style.transform="translateY(-2px)";}}
                    onMouseLeave={e=>{e.currentTarget.style.boxShadow="0 1px 6px rgba(26,79,214,.06)";e.currentTarget.style.transform="";}}>
                    <div style={{ fontWeight:700, fontSize:13.5, color:C.text, marginBottom:6, lineHeight:1.4 }}>{task.title}</div>
                    {task.description&&<p style={{ margin:"0 0 8px", fontSize:12, color:C.textSoft, lineHeight:1.5 }}>{task.description}</p>}
                    {task.tags?.length>0&&<div style={{ display:"flex", gap:4, flexWrap:"wrap", marginBottom:8 }}>{task.tags.map((tag,i)=><Tag key={tag} label={tag} color={TAG_COLORS[i%TAG_COLORS.length]}/>)}</div>}
                    <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between" }}>
                      <PriorityDot priority={task.priority}/>
                      <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                        {task.estimate&&<span style={{ fontSize:10, color:C.textSoft }}>⏱{task.estimate}</span>}
                        {task.dueDate&&<span style={{ fontSize:11, color:over?C.red:C.textSoft, fontWeight:over?700:400 }}>📅{fmtDate(task.dueDate)}</span>}
                        {user&&<Avatar user={user} size={22}/>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── CALENDAR VIEW ──────────────────────────────────────────────────────────────
function CalendarView({ tasks, onEdit }) {
  const today=new Date();
  const[month,setMonth]=useState(today.getMonth());
  const[year,setYear]=useState(today.getFullYear());
  const MONTHS=["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
  const DAYS=["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"];
  const first=new Date(year,month,1).getDay();
  const total=new Date(year,month+1,0).getDate();
  const offset=(first===0?7:first)-1;
  const byDay={};
  tasks.forEach(t=>{if(!t.dueDate)return;const[y,m,d]=t.dueDate.split("-").map(Number);if(y===year&&m-1===month){if(!byDay[d])byDay[d]=[];byDay[d].push(t);}});
  const cells=[...Array(offset).fill(null),...Array.from({length:total},(_,i)=>i+1)];
  return (
    <div>
      <div style={{ display:"flex", alignItems:"center", gap:16, marginBottom:20 }}>
        <button style={btnSec} onClick={()=>{if(month===0){setMonth(11);setYear(y=>y-1);}else setMonth(m=>m-1);}}>‹ Anterior</button>
        <h3 style={{ margin:0, flex:1, textAlign:"center", fontSize:18, fontWeight:800, color:C.text }}>{MONTHS[month]} {year}</h3>
        <button style={btnSec} onClick={()=>{if(month===11){setMonth(0);setYear(y=>y+1);}else setMonth(m=>m+1);}}>Siguiente ›</button>
      </div>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(7,1fr)", gap:1, background:C.border, borderRadius:14, overflow:"hidden", border:`1px solid ${C.border}` }}>
        {DAYS.map(d=><div key={d} style={{ background:C.bluePale, padding:"10px 4px", textAlign:"center", fontSize:12, fontWeight:800, color:C.blue, letterSpacing:.5 }}>{d}</div>)}
        {cells.map((day,i)=>{
          const isToday=day===today.getDate()&&month===today.getMonth()&&year===today.getFullYear();
          const dayTasks=day?(byDay[day]||[]):[];
          return <div key={i} style={{ background:C.white, minHeight:96, padding:"8px 6px", opacity:day?1:0 }}>{day&&<>
            <div style={{ width:26, height:26, borderRadius:"50%", display:"flex", alignItems:"center", justifyContent:"center", marginBottom:5, background:isToday?`linear-gradient(135deg,${C.blue},${C.fuchsia})`:"transparent", color:isToday?"#fff":C.text, fontSize:13, fontWeight:isToday?800:500 }}>{day}</div>
            {dayTasks.slice(0,3).map(t=>{const s=STATUSES[t.status]||STATUSES.todo;return<div key={t.firestoreId} onClick={()=>onEdit(t)} style={{ fontSize:11, padding:"2px 6px", borderRadius:5, marginBottom:2, background:s.bg, color:s.color, fontWeight:700, cursor:"pointer", whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" }}>{t.title}</div>;})}
            {dayTasks.length>3&&<div style={{ fontSize:10, color:C.textSoft, paddingLeft:6 }}>+{dayTasks.length-3} más</div>}
          </>}</div>;
        })}
      </div>
    </div>
  );
}

// ── MAIN APP ───────────────────────────────────────────────────────────────────
export default function App() {
  const[authUser,setAuthUser]=useState(undefined);
  const[currentUser,setCurrentUser]=useState(null);
  const[projects,setProjects]=useState([]);
  const[tasks,setTasks]=useState([]);
  const[users,setUsers]=useState([]);
  const[view,setView]=useState("list");
  const[section,setSection]=useState("all"); // all | mytasks | dashboard | fichajes | archived | <projectId>
  const[showTaskModal,setShowTaskModal]=useState(false);
  const[editingTask,setEditingTask]=useState(null);
  const[showProjModal,setShowProjModal]=useState(false);
  const[editingProj,setEditingProj]=useState(null);
  const[filterStatus,setFilterStatus]=useState("all");
  const[filterAssignee,setFilterAssignee]=useState("all");
  const[filterTag,setFilterTag]=useState("all");
  const[search,setSearch]=useState("");
  const[sidebar,setSidebar]=useState(true);

  useEffect(()=>onAuthStateChanged(auth,async user=>{
    setAuthUser(user||null);
    if(user){const snap=await getDoc(doc(db,"users",user.uid));if(snap.exists())setCurrentUser({uid:user.uid,...snap.data()});else setCurrentUser({uid:user.uid,name:user.displayName||user.email,avatar:"?",color:C.blue,role:"member"});}
    else setCurrentUser(null);
  }),[]);

  useEffect(()=>{if(!authUser)return;return onSnapshot(collection(db,"users"),snap=>setUsers(snap.docs.map(d=>({uid:d.id,...d.data()}))));},[authUser]);
  useEffect(()=>{if(!authUser)return;return onSnapshot(query(collection(db,"projects"),orderBy("createdAt","asc")),snap=>setProjects(snap.docs.map(d=>({firestoreId:d.id,...d.data()}))));},[authUser]);
  useEffect(()=>{if(!authUser)return;return onSnapshot(query(collection(db,"tasks"),orderBy("createdAt","asc")),snap=>setTasks(snap.docs.map(d=>({firestoreId:d.id,...d.data()}))));},[authUser]);

  if(authUser===undefined)return<div style={{ height:"100vh",display:"flex",alignItems:"center",justifyContent:"center",background:C.blueDeep,color:"#fff",fontSize:18,fontWeight:700 }}>✈️ Cargando Funtour Teamwork...</div>;
  if(!authUser)return<LoginScreen/>;

  // CRUD
  const saveTask=async form=>{
    const data={title:form.title,description:form.description||"",status:form.status,priority:form.priority,assignee:form.assignee||"",dueDate:form.dueDate||"",startDate:form.startDate||"",projectId:form.projectId||"",tags:form.tags||[],estimate:form.estimate||"",updatedAt:serverTimestamp()};
    if(editingTask?.firestoreId)await updateDoc(doc(db,"tasks",editingTask.firestoreId),data);
    else await addDoc(collection(db,"tasks"),{...data,createdAt:serverTimestamp()});
    setShowTaskModal(false);setEditingTask(null);
  };
  const deleteTask=async id=>{await deleteDoc(doc(db,"tasks",id));setShowTaskModal(false);setEditingTask(null);};
  const changeStatus=async(id,status)=>await updateDoc(doc(db,"tasks",id),{status,updatedAt:serverTimestamp()});
  const saveProject=async form=>{
    const data={name:form.name,description:form.description||"",color:form.color,updatedAt:serverTimestamp()};
    if(editingProj?.firestoreId)await updateDoc(doc(db,"projects",editingProj.firestoreId),data);
    else await addDoc(collection(db,"projects"),{...data,archived:false,createdAt:serverTimestamp()});
    setShowProjModal(false);setEditingProj(null);
  };
  const archiveProject=async(id,archived)=>await updateDoc(doc(db,"projects",id),{archived});
  const deleteProject=async id=>{await deleteDoc(doc(db,"projects",id));if(section===id)setSection("all");};

  // Derived
  const activeProjects=projects.filter(p=>!p.archived);
  const archivedProjects=projects.filter(p=>p.archived);
  const allTags=[...new Set(tasks.flatMap(t=>t.tags||[]))];
  const activeProjObj=activeProjects.find(p=>p.firestoreId===section);
  const isDash=section==="dashboard",isMine=section==="mytasks",isArch=section==="archived",isFich=section==="fichajes";

  const filtered=tasks.filter(t=>{
    if(isArch||isDash||isFich)return false;
    if(isMine&&t.assignee!==currentUser?.uid)return false;
    if(!isMine&&section!=="all"&&t.projectId!==section)return false;
    if(filterStatus!=="all"&&t.status!==filterStatus)return false;
    if(filterAssignee!=="all"&&t.assignee!==filterAssignee)return false;
    if(filterTag!=="all"&&!(t.tags||[]).includes(filterTag))return false;
    if(search&&!t.title?.toLowerCase().includes(search.toLowerCase()))return false;
    return true;
  });

  const projTasks=tasks.filter(t=>activeProjObj?t.projectId===activeProjObj.firestoreId:true);
  const doneTasks=projTasks.filter(t=>t.status==="done");
  const progress=projTasks.length?Math.round(doneTasks.length/projTasks.length*100):0;
  const myPending=tasks.filter(t=>t.assignee===currentUser?.uid&&t.status!=="done").length;
  const defaultProjId=activeProjObj?.firestoreId||activeProjects[0]?.firestoreId||"";

  const navItem=(s,label,icon,badge)=>(
    <div onClick={()=>setSection(s)} style={{ display:"flex",alignItems:"center",gap:10,padding:"8px 10px",borderRadius:8,cursor:"pointer",marginBottom:2,background:section===s?"rgba(255,255,255,.12)":"transparent",transition:"background .1s" }}>
      <span style={{ fontSize:13 }}>{icon}</span>
      <span style={{ color:section===s?"#fff":"rgba(255,255,255,.65)",fontSize:13,fontWeight:section===s?700:400,flex:1 }}>{label}</span>
      {badge>0&&<span style={{ fontSize:10,background:C.fuchsia,color:"#fff",borderRadius:20,padding:"1px 7px",fontWeight:800 }}>{badge}</span>}
    </div>
  );

  return (
    <div style={{ display:"flex",height:"100vh",fontFamily:"'Segoe UI',system-ui,sans-serif",background:C.bg,color:C.text,overflow:"hidden" }}>

      {/* SIDEBAR */}
      {sidebar&&(
        <div style={{ width:256,background:`linear-gradient(175deg,${C.blueDeep} 0%,${C.blueDark} 60%,${C.fuchsiaDark} 100%)`,display:"flex",flexDirection:"column",flexShrink:0,overflowY:"auto" }}>
          {/* Logo */}
          <div style={{ padding:"18px 20px 14px",borderBottom:"1px solid rgba(255,255,255,.1)" }}>
            <div style={{ display:"flex",alignItems:"center",gap:10 }}>
              <div style={{ width:38,height:38,borderRadius:10,background:`linear-gradient(135deg,${C.blue},${C.fuchsia})`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:22,boxShadow:`0 4px 14px rgba(214,26,160,.4)` }}>✈️</div>
              <div><div style={{ color:"#fff",fontWeight:900,fontSize:15,lineHeight:1.1 }}>Funtour</div><div style={{ color:C.fuchsiaLight,fontWeight:700,fontSize:10.5,letterSpacing:.9,textTransform:"uppercase" }}>Teamwork</div></div>
            </div>
          </div>
          {/* Me */}
          <div style={{ padding:"12px 16px",borderBottom:"1px solid rgba(255,255,255,.08)",display:"flex",alignItems:"center",gap:10 }}>
            <Avatar user={currentUser} size={32}/>
            <div style={{ flex:1,minWidth:0 }}><div style={{ color:"#fff",fontWeight:700,fontSize:13,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" }}>{currentUser?.name}</div><div style={{ color:"rgba(255,255,255,.4)",fontSize:11 }}>Conectado</div></div>
            <button onClick={()=>signOut(auth)} title="Cerrar sesión" style={{ ...icoBtn,color:"rgba(255,255,255,.4)",fontSize:16 }}>⏻</button>
          </div>
          {/* Nav */}
          <div style={{ padding:"12px 16px",borderBottom:"1px solid rgba(255,255,255,.08)" }}>
            <p style={{ margin:"0 0 8px",fontSize:10,fontWeight:700,color:"rgba(255,255,255,.4)",letterSpacing:1,textTransform:"uppercase" }}>General</p>
            {navItem("dashboard","Dashboard","📊",0)}
            {navItem("all","Todas las tareas","🏠",0)}
            {navItem("mytasks","Mis tareas","👤",myPending)}
            {navItem("fichajes","Fichajes","⏱️",0)}
          </div>
          {/* Projects */}
          <div style={{ padding:"12px 16px",flex:1 }}>
            <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8 }}>
              <p style={{ margin:0,fontSize:10,fontWeight:700,color:"rgba(255,255,255,.4)",letterSpacing:1,textTransform:"uppercase" }}>Proyectos</p>
              <button onClick={()=>{setEditingProj(null);setShowProjModal(true);}} style={{ background:"rgba(255,255,255,.12)",border:"none",color:"#fff",cursor:"pointer",fontSize:16,lineHeight:1,padding:"1px 7px",borderRadius:5 }}>+</button>
            </div>
            {activeProjects.map(p=>{
              const pCount=tasks.filter(t=>t.projectId===p.firestoreId).length;
              return(
                <div key={p.firestoreId} style={{ display:"flex",alignItems:"center",borderRadius:8,marginBottom:2,background:section===p.firestoreId?"rgba(255,255,255,.12)":"transparent" }}>
                  <div onClick={()=>setSection(p.firestoreId)} style={{ display:"flex",alignItems:"center",gap:9,padding:"8px 10px",cursor:"pointer",flex:1,minWidth:0 }}>
                    <div style={{ width:10,height:10,borderRadius:"50%",background:p.color,flexShrink:0 }}/>
                    <span style={{ color:section===p.firestoreId?"#fff":"rgba(255,255,255,.65)",fontSize:13,fontWeight:section===p.firestoreId?700:400,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" }}>{p.name}</span>
                    <span style={{ marginLeft:"auto",fontSize:11,color:"rgba(255,255,255,.35)",fontWeight:600,flexShrink:0 }}>{pCount}</span>
                  </div>
                  <div style={{ display:"flex",paddingRight:4,gap:1 }}>
                    <button onClick={e=>{e.stopPropagation();setEditingProj(p);setShowProjModal(true);}} style={{ ...icoBtn,color:"rgba(255,255,255,.35)",fontSize:11 }}>✏️</button>
                    <button onClick={e=>{e.stopPropagation();archiveProject(p.firestoreId,true);}} title="Archivar" style={{ ...icoBtn,color:"rgba(255,255,255,.25)",fontSize:11 }}>📦</button>
                  </div>
                </div>
              );
            })}
            {archivedProjects.length>0&&navItem("archived","Archivados","📦",0)}
          </div>
          {/* Team */}
          <div style={{ padding:"12px 16px",borderTop:"1px solid rgba(255,255,255,.08)" }}>
            <p style={{ margin:"0 0 8px",fontSize:10,fontWeight:700,color:"rgba(255,255,255,.4)",letterSpacing:1,textTransform:"uppercase" }}>Equipo ({users.length})</p>
            {users.slice(0,6).map(u=>(
              <div key={u.uid} style={{ display:"flex",alignItems:"center",gap:8,padding:"4px 6px",borderRadius:6,marginBottom:1 }}>
                <Avatar user={u} size={22}/><span style={{ color:"rgba(255,255,255,.65)",fontSize:12,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" }}>{u.name}</span>
                {u.uid===currentUser?.uid&&<span style={{ marginLeft:"auto",fontSize:9,background:C.fuchsia,color:"#fff",borderRadius:20,padding:"1px 5px",fontWeight:700,flexShrink:0 }}>Yo</span>}
              </div>
            ))}
            {users.length>6&&<div style={{ fontSize:11,color:"rgba(255,255,255,.35)",paddingLeft:6 }}>+{users.length-6} más</div>}
          </div>
          {/* Progress */}
          <div style={{ padding:14,borderTop:"1px solid rgba(255,255,255,.08)" }}>
            <div style={{ background:"rgba(255,255,255,.07)",borderRadius:12,padding:12 }}>
              <div style={{ display:"flex",justifyContent:"space-between",marginBottom:5 }}>
                <span style={{ color:"rgba(255,255,255,.6)",fontSize:11,fontWeight:600 }}>{activeProjObj?activeProjObj.name:"Progreso global"}</span>
                <span style={{ color:C.fuchsiaLight,fontSize:13,fontWeight:800 }}>{progress}%</span>
              </div>
              <div style={{ height:5,background:"rgba(255,255,255,.12)",borderRadius:3,overflow:"hidden" }}><div style={{ height:"100%",width:`${progress}%`,background:`linear-gradient(90deg,${C.blue},${C.fuchsia})`,borderRadius:3,transition:"width .5s" }}/></div>
              <div style={{ marginTop:5,fontSize:11,color:"rgba(255,255,255,.4)" }}>{doneTasks.length} de {projTasks.length} completadas</div>
            </div>
          </div>
        </div>
      )}

      {/* MAIN */}
      <div style={{ flex:1,display:"flex",flexDirection:"column",overflow:"hidden" }}>
        {/* TOPBAR */}
        <div style={{ background:C.white,borderBottom:`1px solid ${C.border}`,padding:"0 20px",display:"flex",alignItems:"center",gap:12,height:62,flexShrink:0,boxShadow:"0 1px 0 rgba(26,79,214,.06)" }}>
          <button onClick={()=>setSidebar(s=>!s)} style={{ ...icoBtn,fontSize:20,opacity:.4 }}>☰</button>
          <h1 style={{ margin:0,fontSize:17,fontWeight:800,color:C.text,flex:1,display:"flex",alignItems:"center",gap:8 }}>
            {isDash&&"📊 Dashboard"}
            {isMine&&"👤 Mis tareas"}
            {isArch&&"📦 Proyectos archivados"}
            {isFich&&"⏱️ Fichajes"}
            {section==="all"&&"🏠 Todas las tareas"}
            {activeProjObj&&<><div style={{ width:11,height:11,borderRadius:"50%",background:activeProjObj.color }}/>{activeProjObj.name}</>}
          </h1>
          {!isDash&&!isArch&&!isFich&&<>
            <input placeholder="🔍 Buscar..." value={search} onChange={e=>setSearch(e.target.value)} style={{ ...inp,width:170,padding:"7px 12px",fontSize:13 }}/>
            <select style={{ ...inp,width:"auto",padding:"7px 10px",fontSize:12.5 }} value={filterStatus} onChange={e=>setFilterStatus(e.target.value)}>
              <option value="all">Todos los estados</option>
              {Object.entries(STATUSES).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}
            </select>
            <select style={{ ...inp,width:"auto",padding:"7px 10px",fontSize:12.5 }} value={filterAssignee} onChange={e=>setFilterAssignee(e.target.value)}>
              <option value="all">Todo el equipo</option>
              {users.map(u=><option key={u.uid} value={u.uid}>{u.name}</option>)}
            </select>
            <div style={{ display:"flex",background:C.bluePale,borderRadius:9,padding:3,gap:2,border:`1px solid ${C.border}` }}>
              {[["list","📋","Lista"],["board","🃏","Tablero"],["calendar","📅","Calendario"]].map(([v,icon,title])=>(
                <button key={v} onClick={()=>setView(v)} title={title} style={{ padding:"5px 10px",fontSize:14,fontFamily:"inherit",fontWeight:700,border:"none",borderRadius:6,cursor:"pointer",background:view===v?C.white:"transparent",color:view===v?C.blue:C.textSoft,boxShadow:view===v?`0 1px 6px rgba(26,79,214,.15)`:"none" }}>{icon}</button>
              ))}
            </div>
            <button onClick={()=>{setEditingTask(null);setShowTaskModal(true);}} style={{ ...btnPri,whiteSpace:"nowrap" }}>+ Nueva tarea</button>
          </>}
        </div>

        {/* CONTENT */}
        <div style={{ flex:1,overflowY:"auto",padding:22 }}>
          {isDash&&<Dashboard tasks={tasks} users={users} projects={activeProjects}/>}
          {isFich&&<Fichajes currentUser={currentUser} users={users} isAdmin={isAdmin}/>}
          {isArch&&(
            <div style={{ display:"flex",flexDirection:"column",gap:12 }}>
              {archivedProjects.length===0&&<EmptyState msg="No hay proyectos archivados."/>}
              {archivedProjects.map(p=>(
                <div key={p.firestoreId} style={{ background:C.white,borderRadius:14,padding:"16px 20px",border:`1px solid ${C.border}`,display:"flex",alignItems:"center",gap:14 }}>
                  <div style={{ width:14,height:14,borderRadius:"50%",background:p.color }}/>
                  <div style={{ flex:1 }}><div style={{ fontWeight:700,fontSize:15,color:C.text }}>{p.name}</div>{p.description&&<div style={{ fontSize:13,color:C.textSoft,marginTop:2 }}>{p.description}</div>}</div>
                  <button onClick={()=>archiveProject(p.firestoreId,false)} style={{ ...btnSec,fontSize:13 }}>Restaurar</button>
                  <button onClick={()=>{if(confirm("¿Eliminar permanentemente?"))deleteProject(p.firestoreId);}} style={{ ...btnSec,color:C.red,borderColor:C.redPale,background:C.redPale,fontSize:13 }}>Eliminar</button>
                </div>
              ))}
            </div>
          )}
          {!isDash&&!isArch&&!isFich&&<>
            {view==="list"&&<div style={{ background:C.white,borderRadius:14,border:`1px solid ${C.border}`,overflow:"hidden",boxShadow:"0 2px 12px rgba(26,79,214,.06)" }}><ListView tasks={filtered} users={users} projects={projects} allTags={allTags} filterTag={filterTag} setFilterTag={setFilterTag} onEdit={t=>{setEditingTask(t);setShowTaskModal(true);}} onStatusChange={changeStatus}/></div>}
            {view==="board"&&<BoardView tasks={filtered} users={users} onEdit={t=>{setEditingTask(t);setShowTaskModal(true);}}/>}
            {view==="calendar"&&<div style={{ background:C.white,borderRadius:14,border:`1px solid ${C.border}`,padding:24,boxShadow:"0 2px 12px rgba(26,79,214,.06)" }}><CalendarView tasks={filtered} onEdit={t=>{setEditingTask(t);setShowTaskModal(true);}}/></div>}
          </>}
        </div>
      </div>

      {/* MODALS */}
      {showTaskModal&&<TaskModal task={editingTask||{title:"",description:"",status:"todo",priority:"medium",assignee:"",dueDate:"",startDate:"",projectId:defaultProjId,tags:[],estimate:""}} projects={activeProjects} users={users} currentUser={currentUser} allTags={allTags} onSave={saveTask} onDelete={deleteTask} onClose={()=>{setShowTaskModal(false);setEditingTask(null);}}/>}
      {showProjModal&&<ProjectModal project={editingProj} onSave={saveProject} onClose={()=>{setShowProjModal(false);setEditingProj(null);}}/>}
    </div>
  );
}
