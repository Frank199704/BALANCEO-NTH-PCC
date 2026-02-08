const wanFields = document.getElementById("wanFields");
const wansInput = document.getElementById("wans");
const mainWanSelect = document.getElementById("mainWan");
const btnGen = document.getElementById("btnGen");
const btnCopy = document.getElementById("btnCopy");
const btnDownload = document.getElementById("btnDownload");

function q(s){ return `"${String(s).replace(/\\/g,"\\\\").replace(/"/g,'\\\"')}"`; }
function mbpsToLimit(x){
  const n = parseFloat(x);
  if (!x || Number.isNaN(n) || n <= 0) return "";
  return `${n}M`;
}
function safeName(s){
  const cleaned = String(s || "").trim().replace(/\s+/g,"_").replace(/[^A-Za-z0-9_-]/g,"");
  return cleaned || "ISP";
}
function gcd(a,b){ a=Math.abs(a); b=Math.abs(b); while(b){ const t=a%b; a=b; b=t; } return a||0; }

/**
 * PESO % INTELIGENTE (CORREGIDO):
 * - Toda WAN SIEMPRE tiene 1 slot base (balance normal 1:1).
 * - Si pones wt>0 en una WAN, SOLO esa WAN recibe slots extra.
 * - Los extra slots se calculan por MCD entre WANs con wt>0:
 *   norm = wt / gcd(all wt>0)
 *   slots = 1 + norm  (así, con un solo peso, se agrega 1 extra)
 *
 * Ejemplo:
 *  WAN1 wt=0 => 1
 *  WAN2 wt=0 => 1
 *  WAN3 wt=50 (solo) => gcd=50, norm=1 => 1+1=2
 *  TOTAL = 4 => 4/0=wan1, 4/1=wan2, 4/2=wan3, 4/3=wan3
 */
function buildSlotsSmart(wans){
  // PESO % INTELIGENTE (PROPORCIONAL + AUTO-ESCALA):
  // - Toda WAN SIEMPRE tiene 1 regla base (balance normal 1:1).
  // - Si wt>0, SOLO esa WAN recibe reglas EXTRA, proporcional a su %.
  // - Se reduce por MCD para mantener proporción.
  // - Si el total de reglas sale muy grande (ej. 63/xx), se AUTO-ESCALA hacia abajo
  //   manteniendo proporción, SIN poner un "max 3" fijo.
  //
  // Target automático: max(12, wans*4)  (pocas reglas pero proporcional).
  const raw = wans.map(w=>{
    const x = parseInt(String(w.wt||"0"), 10);
    return (!Number.isNaN(x) && x > 0) ? x : 0;
  });

  const positives = raw.filter(x=>x>0);
  let g = 1;
  if (positives.length){
    g = positives[0];
    for (let i=1;i<positives.length;i++) g = gcd(g, positives[i]);
    if (!g) g = 1;
  }

  // extras reducidos por MCD (0 si no tiene peso)
  let extras = raw.map(x=> x>0 ? Math.max(1, Math.round(x / g)) : 0);

  // total inicial = base(1 por WAN) + suma(extras)
  const baseSlots = wans.length;
  let total = baseSlots + extras.reduce((a,b)=>a+b,0);

  // auto-escala si total muy alto
  const target = Math.max(12, wans.length * 4);
  if (total > target){
    const extraSum = extras.reduce((a,b)=>a+b,0);
    const allowedExtra = Math.max(0, target - baseSlots);

    // factor de compresión: divide extras por factor manteniendo proporción
    const factor = Math.ceil(extraSum / Math.max(1, allowedExtra));
    extras = extras.map(e=> e>0 ? Math.max(1, Math.floor(e / factor)) : 0);

    // recompute total
    total = baseSlots + extras.reduce((a,b)=>a+b,0);

    // si todavía se pasó por redondeos, recorta 1 a los extras más grandes en ciclo
    while (total > target){
      let idx = -1, best = 0;
      for (let i=0;i<extras.length;i++){
        if (extras[i] > best){
          best = extras[i];
          idx = i;
        }
      }
      if (idx < 0 || best <= 1) break;
      extras[idx]--;
      total--;
    }
  }

  // shares = 1 base + extra
  const shares = extras.map(e=> 1 + e);

  const slots = [];
  shares.forEach((cnt, idx)=>{
    for (let k=0;k<cnt;k++) slots.push(wans[idx]);
  });

  return { slots, shares, gcdUsed: g, targetUsed: target };
}

function crearWans(){
  wanFields.innerHTML = "";

  let n = parseInt(wansInput.value || "2", 10);
  if (Number.isNaN(n)) n = 2;
  n = Math.max(2, Math.min(200, n));
  wansInput.value = n;

  const prev = mainWanSelect.value || "1";
  mainWanSelect.innerHTML = "";
  for (let i=1;i<=n;i++){
    const opt = document.createElement("option");
    opt.value = String(i);
    opt.textContent = `WAN${i}`;
    mainWanSelect.appendChild(opt);
  }
  mainWanSelect.value = prev && parseInt(prev,10) <= n ? prev : "1";

  for (let i=1;i<=n;i++){
    const div = document.createElement("div");
    div.className = "wanBox";
    div.innerHTML = `
      <h3>WAN ${i}</h3>

      <label>Nombre WAN${i} (para colas)</label>
      <input id="name${i}" value="ISP${i}" placeholder="Ej: STARLINK1 / CLARO / ALTICE" />

      <label>Interface WAN${i}</label>
      <input id="if${i}" value="WAN${i}" placeholder="Ej: ether1 / pppoe-out1 / vlan10" />

      <label>Gateway WAN${i}</label>
      <input id="gw${i}" value="" placeholder="Ej: 192.168.1.1" />

      <label>Peso WAN${i} (%) (opcional)</label>
      <input id="wt${i}" type="number" min="0" step="1" placeholder="Ej: 50 (solo si quieres más carga en esta WAN)" />

      <div class="grid2">
        <div>
          <label>Download WAN${i} (Mbps)</label>
          <input id="down${i}" type="number" min="0" step="1" placeholder="Ej: 300" />
        </div>
        <div>
          <label>Upload WAN${i} (Mbps)</label>
          <input id="up${i}" type="number" min="0" step="1" placeholder="Ej: 50" />
        </div>
      </div>
      <div class="help">Si no pones peso, queda 1:1. Si pones peso, solo esa WAN recibe reglas extra.</div>
    `;
    wanFields.appendChild(div);
  }

  scheduleRegen();
}

document.addEventListener("DOMContentLoaded", crearWans);
wansInput.addEventListener("input", crearWans);
wansInput.addEventListener("change", crearWans);

function genScript(){
  const v = document.getElementById("version").value;
  const mode = document.getElementById("mode").value; // NTH / PCC
  const lan = document.getElementById("lan").value.trim();
  const brand = (document.getElementById("brand").value || "REDES WISP").trim();
  const phone = (document.getElementById("phone").value || "+18096286215").trim();

  const mkLocalBypass = !!document.getElementById("mkLocalBypass").checked;
  const mkAddrLists = !!document.getElementById("mkAddrLists").checked;
  const mkSticky = !!document.getElementById("mkSticky").checked;
  const failover = !!document.getElementById("failover").checked;
  const mkQueueTree = !!document.getElementById("mkQueueTree").checked;

  let n = parseInt(document.getElementById("wans").value || "2", 10);
  if (Number.isNaN(n)) n = 2;
  n = Math.max(2, Math.min(200, n));
  const mainWan = parseInt(mainWanSelect.value || "1", 10);

  if (!lan) return "# ERROR: Falta interfaz LAN\n";

  const wans = [];
  const usedNames = new Map();

  for (let i=1;i<=n;i++){
    const iface = document.getElementById(`if${i}`).value.trim();
    const gw = document.getElementById(`gw${i}`).value.trim();
    const wt = document.getElementById(`wt${i}`)?.value ?? "";
    const down = document.getElementById(`down${i}`)?.value ?? "";
    const up = document.getElementById(`up${i}`)?.value ?? "";
    const raw = document.getElementById(`name${i}`)?.value ?? `ISP${i}`;
    let label = safeName(raw);

    const count = (usedNames.get(label) || 0) + 1;
    usedNames.set(label, count);
    if (count > 1) label = `${label}_${i}`;

    if (!iface) return `# ERROR: Falta interface en WAN${i}\n`;
    if (!gw) return `# ERROR: Falta gateway en WAN${i}\n`;

    wans.push({
      i, iface, gw, wt, down, up, label,
      table: `to-ISP-${i}`,
      conn: `ISP${i}_conn`,
      pcqDown: `pcq-down${i}`,
      pcqUp: `pcq-up${i}`,
      L: `L${i}_`
    });
  }

  const gwMain = wans[mainWan-1]?.gw;
  if (!gwMain) return "# ERROR: WAN principal sin gateway\n";

  const { slots, shares, gcdUsed, targetUsed } = buildSlotsSmart(wans);

  let t = "";
  t += "# ======================================\n";
  t += `#  S-MART ${mode} FULL + FAILOVER - ${brand}\n`;
  t += "#  PESO % INTELIGENTE (CORREGIDO): WAN sin % = 1 regla, WAN con % = reglas extra solo en esa WAN\n";
  if (gcdUsed) t += `#  MCD usado para reducir pesos: ${gcdUsed}\n`;
  if (targetUsed) t += `#  Target auto de reglas (aprox): ${targetUsed}\n`;
  t += "# ======================================\n\n";

  // Placeholders address-lists
  if (mkAddrLists) {
    t += "/ip firewall address-list\n";
    if (mkSticky) t += `add list=${q("STICKY")} address=0.0.0.0/0 disabled=yes comment=${q("PLACEHOLDER STICKY")}\n`;
    wans.forEach(w=> t += `add list=${q(`ISP${w.i}`)} address=0.0.0.0/0 disabled=yes comment=${q(`PLACEHOLDER ISP${w.i}`)}\n`);
    t += "\n";
  }

  // LOCAL-IP list
  if (mkLocalBypass) {
    t += "/ip firewall address-list\n";
    t += `add list="LOCAL-IP" address=10.0.0.0/8 comment="RFC1918"\n`;
    t += `add list="LOCAL-IP" address=172.16.0.0/12 comment="RFC1918"\n`;
    t += `add list="LOCAL-IP" address=192.168.0.0/16 comment="RFC1918"\n\n`;
  }

  // routing tables v7
  if (v === "7") {
    t += "/routing table\n";
    wans.forEach(w=> t += `add name=${q(w.table)} fib comment=${q(`S-MART Route to ISP-${w.i}`)}\n`);
    t += "\n";
  }

  // MANGLE
  t += "/ip firewall mangle\n";
  if (mkLocalBypass) {
    t += `add chain=prerouting action=accept src-address-list="LOCAL-IP" dst-address-list="LOCAL-IP" comment=${q(`// LOCAL TRAFFIC BYPASS - ${brand} ${phone}`)}\n\n`;
  }

  // 1) Balanceo -> mark-connection
  if (mode === "NTH") {
    t += "# ===== 1) NTH -> MARK-CONNECTION =====\n";
    const nthTotal = slots.length;
    slots.forEach((w, idx)=>{
      const c = (idx === 0) ? ` comment=${q(`// S-MART NTH LOAD BALANCING - ${brand} ${phone}`)}` : "";
      t += `add chain=prerouting in-interface=${q(lan)} connection-state=new connection-mark=no-mark nth=${nthTotal},${idx+1} action=mark-connection new-connection-mark=${q(w.conn)} passthrough=yes${c}\n`;
    });
  } else {
    t += "# ===== 1) PCC -> MARK-CONNECTION =====\n";
    const div = slots.length;
    slots.forEach((w, rem)=>{
      const c = (rem === 0) ? ` comment=${q(`// S-MART PCC LOAD BALANCING - ${brand} ${phone}`)}` : "";
      t += `add chain=prerouting in-interface=${q(lan)} connection-state=new connection-mark=no-mark per-connection-classifier=both-addresses:${div}/${rem} action=mark-connection new-connection-mark=${q(w.conn)} passthrough=yes${c}\n`;
    });
  }
  t += "\n";

  // Address-List ISPx + STICKY
  if (mkAddrLists) {
    t += "# ===== Address-List ISPx (IPs por WAN, 24h) =====\n";
    if (mkSticky) {
      t += "# STICKY: 1 IP = 1 WAN (no se duplica)\n";
      wans.forEach(w=>{
        t += `add chain=prerouting in-interface=${q(lan)} connection-state=new connection-mark=${q(w.conn)} src-address-list=!${q("STICKY")} action=add-src-to-address-list address-list=${q(`ISP${w.i}`)} address-list-timeout=1d passthrough=yes\n`;
        t += `add chain=prerouting in-interface=${q(lan)} connection-state=new connection-mark=${q(w.conn)} src-address-list=!${q("STICKY")} action=add-src-to-address-list address-list=${q("STICKY")} address-list-timeout=1d passthrough=yes\n`;
      });
    } else {
      wans.forEach(w=>{
        t += `add chain=prerouting in-interface=${q(lan)} connection-mark=${q(w.conn)} action=add-src-to-address-list address-list=${q(`ISP${w.i}`)} address-list-timeout=1d passthrough=yes\n`;
      });
    }
    t += "\n";
  }

  // 2) Routing marks
  t += "# ===== 2) ROUTING MARKS (POR CONNECTION-MARK) =====\n";
  wans.forEach((w, idx)=>{
    const c = (idx === 0) ? ` comment=${q(`S-MART Routing Mark to ISP-${w.i} // ${brand} ${phone}`)}` : "";
    t += `add chain=prerouting in-interface=${q(lan)} connection-mark=${q(w.conn)} action=mark-routing new-routing-mark=${q(w.table)} passthrough=no${c}\n`;
  });
  t += "\n";

  // 3) QoS packet marks (simple)
  t += "# ===== 3) QoS PACKET-MARKS (POR ISP*_conn) =====\n";
  wans.forEach(w=>{
    const L = w.L;
    t += `# ---------------- WAN${w.i} (${w.label}) ----------------\n`;
    t += `add chain=forward action=mark-packet connection-mark=${q(w.conn)} out-interface=${q(lan)} new-packet-mark=${q(L+'PRIO1_down')} passthrough=no protocol=udp src-port=53 comment=${q(`WAN${w.i} DNS DOWN - ${brand} ${phone}`)}\n`;
    t += `add chain=forward action=mark-packet connection-mark=${q(w.conn)} in-interface=${q(lan)} new-packet-mark=${q(L+'PRIO1_up')} passthrough=no protocol=udp dst-port=53\n`;
    t += `add chain=forward action=mark-packet connection-mark=${q(w.conn)} out-interface=${q(lan)} new-packet-mark=${q(L+'PRIO3_down')} passthrough=no protocol=tcp src-port=80,443,8080,8081 comment=${q(`WAN${w.i} WEB DOWN - ${brand} ${phone}`)}\n`;
    t += `add chain=forward action=mark-packet connection-mark=${q(w.conn)} out-interface=${q(lan)} new-packet-mark=${q(L+'PRIO3_down')} passthrough=no protocol=udp src-port=80,443,8080,8081 comment=${q(`WAN${w.i} WEB QUIC/UDP DOWN - ${brand} ${phone}`)}\n`;
    t += `add chain=forward action=mark-packet connection-mark=${q(w.conn)} in-interface=${q(lan)} new-packet-mark=${q(L+'PRIO3_up')} passthrough=no protocol=tcp src-port=80,443,8080,8081\n`;
    t += `add chain=forward action=mark-packet connection-mark=${q(w.conn)} in-interface=${q(lan)} new-packet-mark=${q(L+'PRIO3_up')} passthrough=no protocol=udp src-port=80,443,8080,8081\n`;
    t += `add chain=forward action=mark-packet connection-mark=${q(w.conn)} out-interface=${q(lan)} packet-mark=no-mark new-packet-mark=${q(L+'PRIO8_down')} passthrough=no comment=${q(`WAN${w.i} OTHER DOWN - ${brand} ${phone}`)}\n`;
    t += `add chain=forward action=mark-packet connection-mark=${q(w.conn)} in-interface=${q(lan)} packet-mark=no-mark new-packet-mark=${q(L+'PRIO8_up')} passthrough=no\n\n`;
  });

  // Routes
  t += "/ip route\n";
  wans.forEach(w=>{
    if (v === "7") {
      t += `add dst-address=0.0.0.0/0 gateway=${w.gw} routing-table=${q(w.table)} distance=1 check-gateway=ping comment=${q(`S-MART Default Route to ISP-${w.i}`)}\n`;
    } else {
      t += `add dst-address=0.0.0.0/0 gateway=${w.gw} routing-mark=${q(w.table)} distance=1 check-gateway=ping comment=${q(`S-MART Default Route to ISP-${w.i}`)}\n`;
    }

    if (failover) {
      let d = 2;
      for (let k=1;k<wans.length;k++){
        const bk = wans[(w.i-1+k)%wans.length];
        if (v === "7") {
          t += `add dst-address=0.0.0.0/0 gateway=${bk.gw} routing-table=${q(w.table)} distance=${d} check-gateway=ping comment=${q(`S-MART Backup (dist ${d}) for ISP-${w.i} via ISP-${bk.i}`)}\n`;
        } else {
          t += `add dst-address=0.0.0.0/0 gateway=${bk.gw} routing-mark=${q(w.table)} distance=${d} check-gateway=ping comment=${q(`S-MART Backup (dist ${d}) for ISP-${w.i} via ISP-${bk.i}`)}\n`;
        }
        d++;
      }
    }
  });

  // Main default route
  t += `add dst-address=0.0.0.0/0 gateway=${gwMain} distance=1 check-gateway=ping comment=${q(`S-MART Main Default Route (WAN${mainWan})`)}\n`;
  if (failover) {
    let d=2;
    for (let i=1;i<=wans.length;i++){
      if (i===mainWan) continue;
      t += `add dst-address=0.0.0.0/0 gateway=${wans[i-1].gw} distance=${d} check-gateway=ping comment=${q(`S-MART Main Backup Default (dist ${d}) via WAN${i}`)}\n`;
      d++;
    }
  }
  t += "\n";

  // NAT
  t += "/ip firewall nat\n";
  wans.forEach(w=>{
    t += `add chain=srcnat out-interface=${q(w.iface)} action=masquerade comment=${q(`Nat Masquerade to ISP-${w.i}`)}\n`;
  });

  // Queue Tree + PCQ
  if (mkQueueTree) {
    t += "\n/queue type\n";
    wans.forEach(w=>{
      t += `add name=${q(w.pcqDown)} kind=pcq pcq-classifier=dst-address pcq-rate=0\n`;
      t += `add name=${q(w.pcqUp)} kind=pcq pcq-classifier=src-address pcq-rate=0\n`;
    });

    t += "\n/queue tree\n";
    wans.forEach(w=>{
      const downLim = mbpsToLimit(w.down);
      const upLim = mbpsToLimit(w.up);
      const downMax = downLim ? ` max-limit=${downLim}` : "";
      const upMax = upLim ? ` max-limit=${upLim}` : "";

      const DL = `S-MART_DL_${w.label}`;
      const UL = `S-MART_UL_${w.label}`;

      t += `add name=${q(DL)} parent=global${downMax} priority=1 queue=default comment=${q(`S-MART DOWNLOAD ${w.label}`)}\n`;
      t += `add name=${q(`${w.label}_PRIO1_DN`)} parent=${q(DL)} packet-mark=${q(w.L+'PRIO1_down')} priority=1 queue=${q(w.pcqDown)}\n`;
      t += `add name=${q(`${w.label}_PRIO3_DN`)} parent=${q(DL)} packet-mark=${q(w.L+'PRIO3_down')} priority=3 queue=${q(w.pcqDown)}\n`;
      t += `add name=${q(`${w.label}_PRIO8_DN`)} parent=${q(DL)} packet-mark=${q(w.L+'PRIO8_down')} priority=8 queue=${q(w.pcqDown)}\n`;

      t += `add name=${q(UL)} parent=global${upMax} priority=1 queue=default comment=${q(`S-MART UPLOAD ${w.label}`)}\n`;
      t += `add name=${q(`${w.label}_PRIO1_UP`)} parent=${q(UL)} packet-mark=${q(w.L+'PRIO1_up')} priority=1 queue=${q(w.pcqUp)}\n`;
      t += `add name=${q(`${w.label}_PRIO3_UP`)} parent=${q(UL)} packet-mark=${q(w.L+'PRIO3_up')} priority=3 queue=${q(w.pcqUp)}\n`;
      t += `add name=${q(`${w.label}_PRIO8_UP`)} parent=${q(UL)} packet-mark=${q(w.L+'PRIO8_up')} priority=8 queue=${q(w.pcqUp)}\n\n`;
    });
  }

  t += "\n# FIN\n";
  return t;
}

// Buttons
btnGen.addEventListener("click", (e)=>{ e.preventDefault(); output.value = genScript(); });
btnCopy.addEventListener("click", async (e)=>{ e.preventDefault(); if(!output.value) return; await navigator.clipboard.writeText(output.value); alert("Copiado ✅"); });
btnDownload.addEventListener("click", (e)=>{
  e.preventDefault();
  if(!output.value) return;
  const blob = new Blob([output.value], {type:"text/plain"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "REDES_WISP_S-MART_NTH_PCC_FULL_CORREGIDO.rsc";
  a.click();
  URL.revokeObjectURL(a.href);
});

/* ===== AUTO-REGEN ===== */
let __regenTimer = null;
function regenNow(){ output.value = genScript(); }
function scheduleRegen(){
  if (__regenTimer) clearTimeout(__regenTimer);
  __regenTimer = setTimeout(()=>{ try{ regenNow(); }catch(e){} }, 150);
}
document.addEventListener("input", (e)=>{
  const t = e.target;
  if (!t || t.id === "output") return;
  if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA") scheduleRegen();
}, true);
document.addEventListener("change", (e)=>{
  const t = e.target;
  if (!t || t.id === "output") return;
  if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA") scheduleRegen();
}, true);
