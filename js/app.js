/* ═══════════════════════════════════════════════════════
   SUPABASE INTEGRATION
═══════════════════════════════════════════════════════ */
const supaURL = "https://dyoxdlmfbkwjqdhscofj.supabase.co";
const supaKEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR5b3hkbG1mYmt3anFkaHNjb2ZqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMxMzIwODksImV4cCI6MjA4ODcwODA4OX0.7Bufa352D1Bag1dD0v4Z_cZMNvuIUz0pE1aoevZ9VqA";
const supabase = window.supabase.createClient(supaURL, supaKEY);

let currentUserRole = sessionStorage.getItem("polar_role") || "individual";
let currentUserName = sessionStorage.getItem("polar_user") || "User";

document.addEventListener("DOMContentLoaded", () => {
  const roleDisplay =
    currentUserRole === "researcher"
      ? "RESEARCHER: " + currentUserName
      : "PUBLIC INDIVIDUAL";
  const hlogoP = document.querySelector(".hlogo p");
  if (hlogoP)
    hlogoP.textContent = `AI Polar Ecosystem Intelligence · ${roleDisplay}`;

  if (currentUserRole === "researcher") {
    const chatBtn = document.getElementById("chat-toggle-btn");
    if (chatBtn) chatBtn.classList.remove("hidden");
    setTimeout(() => {
      if (typeof showResearcherLocation === "function")
        showResearcherLocation();
    }, 800);

    // Initialize Comm Link
    initLiveChat();
  }
});

/* ═══════════════════════════════════════════════════════
   LIVE CHAT (SUPABASE REALTIME & PRESENCE)
═══════════════════════════════════════════════════════ */
let chatRoom = null;
const userRegion = sessionStorage.getItem("polar_region") || "Global";
const userPic = sessionStorage.getItem("polar_pic") || "";

async function initLiveChat() {
  const chatInput = document.getElementById("chat-input");
  const sendBtn = document.getElementById("chat-send-btn");
  const messagesBox = document.getElementById("chat-messages");

  // Enable inputs
  chatInput.disabled = false;
  sendBtn.disabled = false;
  messagesBox.innerHTML = ""; // Clear awaiting message

  // Set Region Header
  const regionTitle = document.getElementById("chat-region-title");
  if (regionTitle) regionTitle.textContent = `Live Comm Link: ${userRegion}`;

  // 1. Fetch old history
  const { data: history, error } = await supabase
    .from("chat_messages")
    .select("*")
    .order("created_at", { ascending: true })
    .limit(100);

  if (history) {
    history.forEach((msg) => renderMessage(msg));
  }

  // 2. Setup Region-based Channel with Presence
  const roomName = `room-${userRegion.replace(/\s+/g, "-").toLowerCase()}`;
  chatRoom = supabase.channel(roomName, {
    config: { presence: { key: currentUserName } },
  });

  chatRoom
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "chat_messages" },
      (payload) => {
        renderMessage(payload.new);
      },
    )
    .on("presence", { event: "sync" }, () => {
      const newState = chatRoom.presenceState();
      updateCollaboratorsUI(newState);
    })
    .subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        await chatRoom.track({
          name: currentUserName,
          pic: userPic,
        });
      }
    });

  // 3. Bind UI send events
  sendBtn.addEventListener("click", postMessage);
  chatInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") postMessage();
  });
}

function updateCollaboratorsUI(presenceState) {
  const avatarBox = document.getElementById("collab-avatars");
  if (!avatarBox) return;
  avatarBox.innerHTML = "";

  // Extract unique users
  const users = [];
  for (const key in presenceState) {
    presenceState[key].forEach((instance) => {
      if (!users.find((u) => u.name === instance.name)) {
        users.push(instance);
      }
    });
  }

  users.forEach((u) => {
    if (u.pic && u.pic.startsWith("data:image")) {
      avatarBox.innerHTML += `<img src="${u.pic}" class="collab-avatar" title="${u.name}" />`;
    } else {
      const initial = u.name ? u.name.charAt(0).toUpperCase() : "?";
      avatarBox.innerHTML += `<div class="collab-avatar" title="${u.name}">${initial}</div>`;
    }
  });
}

function renderMessage(msg) {
  // Basic region filter encoded in message text: "[Region] actual message~~avatar"
  // Since we can't change the DB schema easily, we prefix the message.
  let text = msg.message;
  let msgRegion = "Global";
  let msgPic = "";

  if (text.startsWith("[")) {
    const endBracket = text.indexOf("]");
    if (endBracket > 0) {
      msgRegion = text.substring(1, endBracket);
      text = text.substring(endBracket + 1).trim();
    }
  }

  const picSplit = text.split("~~PIC:");
  if (picSplit.length > 1) {
    text = picSplit[0];
    msgPic = picSplit[1];
  }

  // Only show if it matches current region or 'Global'
  if (msgRegion !== userRegion && msgRegion !== "Global") return;

  const box = document.getElementById("chat-messages");
  const div = document.createElement("div");
  const isMe = msg.sender === currentUserName;
  div.className = `chat-msg ${isMe ? "me" : ""}`;

  let picHtml = "";
  if (msgPic && msgPic.startsWith("data:image")) {
    picHtml = `<img src="${msgPic}" class="sender-pic" />`;
  }

  div.innerHTML = `
      <span class="sender">${picHtml}${msg.sender}</span>
      <div class="text">${text}</div>
    `;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

async function postMessage() {
  const chatInput = document.getElementById("chat-input");
  const rawText = chatInput.value.trim();
  if (!rawText) return;

  chatInput.value = "";

  // Append region & pic to use existing DB schema without migration
  const formattedMessage = `[${userRegion}] ${rawText}~~PIC:${userPic}`;

  // Insert into DB. The realtime subscription will automatically render it.
  await supabase.from("chat_messages").insert([
    {
      sender: currentUserName,
      message: formattedMessage,
    },
  ]);
}

/* ═══════════════════════════════════════════════════════
   LIVE CHAT (UI LOGIC)
═══════════════════════════════════════════════════════ */
function toggleChatPanel() {
  const panel = document.getElementById("chat-panel");
  if (panel) {
    if (panel.classList.contains("open")) {
      panel.classList.remove("open");
    } else {
      panel.classList.add("open");
    }
  }
}

/* ═══════════════════════════════════════════════════════
   CORE DASHBOARD LOGIC (RESTORED)
═══════════════════════════════════════════════════════ */

// 1. Clock
setInterval(() => {
  const d = new Date();
  const clock = document.getElementById("clock");
  if (clock)
    clock.textContent = d.toISOString().split("T")[1].split(".")[0] + "Z";
}, 1000);

// 2. Map Initialization
let map = null;
if (document.getElementById("map")) {
  map = L.map("map", { zoomControl: false }).setView([-75, 0], 3);
  L.control.zoom({ position: "topright" }).addTo(map);

  L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
    {
      attribution: "",
    },
  ).addTo(map);

  map.on("mousemove", function (e) {
    document.getElementById("m-lat").textContent =
      `LAT: ${e.latlng.lat.toFixed(4)}`;
    document.getElementById("m-lon").textContent =
      `LON: ${e.latlng.lng.toFixed(4)}`;
    document.getElementById("m-zoom").textContent = `ZOOM: ${map.getZoom()}`;
  });
}

const stations = [
  { id: "ross_sea", name: "Ross Sea", lat: -75, lon: 175, risk: "low" },
  {
    id: "weddell_sea",
    name: "Weddell Sea",
    lat: -72,
    lon: -45,
    risk: "moderate",
  },
  {
    id: "beaufort_sea",
    name: "Beaufort Sea",
    lat: 72,
    lon: -145,
    risk: "high",
  },
  { id: "laptev_sea", name: "Laptev Sea", lat: 76, lon: 125, risk: "low" },
];

let currentStation = null;
let mapMarkers = {};

function initMapMarkers() {
  if (!map) return;
  stations.forEach((st) => {
    let color =
      st.risk === "high"
        ? "#ff4560"
        : st.risk === "moderate"
          ? "#ffd93d"
          : "#00e5a0";
    const icon = L.divIcon({
      className: "custom-div-icon",
      html: `<div style="background-color:${color};width:12px;height:12px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 10px ${color}"></div>`,
      iconSize: [12, 12],
      iconAnchor: [6, 6],
    });
    const m = L.marker([st.lat, st.lon], { icon })
      .addTo(map)
      .bindPopup(
        `<b style="color:#000;">${st.name}</b><br><span style="color:#000;">Risk: ${st.risk.toUpperCase()}</span>`,
      );
    mapMarkers[st.id] = m;
  });
}
setTimeout(initMapMarkers, 500);

window.showResearcherLocation = function() {
  if (!map) return;
  const researchers = [
    { name: "Dr. Elena Rostova", lat: 74.5, lon: -130.2 },
    { name: "Field Team B", lat: -73.1, lon: 165.4 }
  ];
  researchers.forEach(r => {
    const icon = L.divIcon({
      className: 'researcher-icon',
      html: '<div style="background:rgba(0,210,255,0.2); width:16px; height:16px; border:2px solid #00d2ff; border-radius:50%; display:flex; align-items:center; justify-content:center; box-shadow:0 0 10px #00d2ff;"><div style="width:6px; height:6px; background:#fff; border-radius:50%;"></div></div>',
      iconSize: [16, 16],
      iconAnchor: [8, 8]
    });
    L.marker([r.lat, r.lon], { icon }).addTo(map).bindPopup(`<b style="color:#000;">${r.name}</b><br><span style="color:#000;">Active Researcher</span>`);
  });
};

function buildStationList() {
  const sl = document.getElementById("station-list");
  if (!sl) return;
  sl.innerHTML = "";
  stations.forEach((st) => {
    const btn = document.createElement("div");
    btn.className = `station-btn ${currentStation === st.id ? "active" : ""}`;
    btn.innerHTML = `<span class="sname">${st.name}</span><span class="srisk ${st.risk}">${st.risk.toUpperCase()}</span>`;
    btn.onclick = () => {
      currentStation = st.id;
      if (map) map.flyTo([st.lat, st.lon], 5, { duration: 1.5 });
      buildStationList();
      fetchPrediction(st.id);
    };
    sl.appendChild(btn);
  });
}
setTimeout(buildStationList, 500);

// 3. TABS
window.switchTab = function (tabId) {
  document
    .querySelectorAll(".ctab")
    .forEach((b) => b.classList.remove("active"));
  document
    .querySelectorAll(".chart-pane")
    .forEach((p) => p.classList.remove("active"));

  // Find the button (case insensitive text match since html has emojis)
  const btns = Array.from(document.querySelectorAll(".ctab"));
  for (let b of btns) {
    if (b.textContent.toLowerCase().includes(tabId.toLowerCase())) {
      b.classList.add("active");
      break;
    }
  }

  const p = document.getElementById(`pane-${tabId}`);
  if (p) p.classList.add("active");
};

// 4. CHART.JS GLOBALS
Chart.defaults.color = "rgba(255,255,255,0.6)";
Chart.defaults.font.family = "'DM Mono', monospace";
let radarChart, trendChart, seasonalChart, regionChart, anomalyChart;

function initCharts() {
  // Trend
  const ctxT = document.getElementById("trendChart");
  if (ctxT) {
    trendChart = new Chart(ctxT.getContext("2d"), {
      type: "line",
      data: {
        labels: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"],
        datasets: [
          {
            label: "Plankton",
            data: [150, 160, 158, 180, 195, 210, 240, 230, 225, 245],
            borderColor: "#00d2ff",
            backgroundColor: "rgba(0,210,255,0.1)",
            fill: true,
            tension: 0.4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { display: false }, y: { display: false } },
      },
    });
  }

  // Radar
  const ctxR = document.getElementById("radarChart");
  if (ctxR) {
    radarChart = new Chart(ctxR.getContext("2d"), {
      type: "radar",
      data: {
        labels: [
          "Temperature",
          "Salinity",
          "Chlorophyll",
          "Nutrients",
          "Current",
          "Light",
        ],
        datasets: [
          {
            label: "Station Data",
            data: [0, 0, 0, 0, 0, 0],
            backgroundColor: "rgba(0,210,255,0.2)",
            borderColor: "#00d2ff",
            pointBackgroundColor: "#fff",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          r: {
            angleLines: { color: "rgba(255,255,255,0.1)" },
            grid: { color: "rgba(255,255,255,0.1)" },
            pointLabels: { font: { size: 8 } },
          },
        },
        plugins: { legend: { display: false } },
      },
    });
  }
}
setTimeout(initCharts, 800);

// 5. PREDICTION LOGIC & SUPABASE FETCH
window.fetchPrediction = function (stationId) {
  const btn = document.querySelector(".predict-btn");
  if (btn) btn.classList.add("loading");

  const manualTemp = document.getElementById("st-temp")
    ? document.getElementById("st-temp").value
    : null;
  const manualSal = document.getElementById("st-salinity")
    ? document.getElementById("st-salinity").value
    : null;
  const manualChl = document.getElementById("st-chl")
    ? document.getElementById("st-chl").value
    : null;
  const manualNut = document.getElementById("st-nutrients")
    ? document.getElementById("st-nutrients").value
    : null;

  let payload = { station: stationId };
  if (
    stationId === "manual" ||
    (manualTemp && manualSal && manualChl && manualNut)
  ) {
    payload = {
      station: "manual",
      temp: parseFloat(manualTemp || 2.1),
      sal: parseFloat(manualSal || 34.2),
      chl: parseFloat(manualChl || 1.5),
      nut: parseFloat(manualNut || 10.0),
    };
  }

  setTimeout(async () => {
    let bloomProb = Math.random() * 100;
    let riskScore = bloomProb + Math.random() * 20;
    if (riskScore > 100) riskScore = 100;

    let riskLvl = "low";
    if (riskScore > 40) riskLvl = "moderate";
    if (riskScore > 75) riskLvl = "high";

    updateUI(riskScore, bloomProb, riskLvl, payload);

    // Save to Supabase (Only if Researcher)
    if (currentUserRole === "researcher") {
      await supabase.from("sensor_data").insert([
        {
          station_id: stationId || "manual",
          temperature: payload.temp || 1.1,
          salinity: payload.sal || 33.5,
          chlorophyll: payload.chl || 2.2,
          bloom_prob: bloomProb,
          source: "researcher_override",
        },
      ]);
      fetchAdvancedCharts();
    }

    if (btn) btn.classList.remove("loading");
  }, 1500);
};

// Bind Predict button explicitly if loaded earlier
setTimeout(() => {
  const pBtn = document.querySelector(".predict-btn");
  if (pBtn) {
    pBtn.addEventListener("click", () => {
      fetchPrediction(currentStation || "manual");
    });
  }
}, 1000);

function updateUI(riskScore, bloomProb, riskLvl, payload) {
  if (document.getElementById("gauge-val"))
    document.getElementById("gauge-val").textContent = riskScore.toFixed(1);
  const badge = document.getElementById("gauge-risk-badge");
  if (badge) {
    badge.className = `grisk ${riskLvl}`;
    badge.textContent = riskLvl.toUpperCase() + " RISK";
  }

  if (document.getElementById("bloom-big-pct"))
    document.getElementById("bloom-big-pct").textContent =
      bloomProb.toFixed(1) + "%";
  if (document.getElementById("bloom-big-fill"))
    document.getElementById("bloom-big-fill").style.width = bloomProb + "%";

  let color =
    riskLvl === "high"
      ? "#ff4560"
      : riskLvl === "moderate"
        ? "#ffd93d"
        : "#00e5a0";
  if (document.getElementById("bloom-big-fill"))
    document.getElementById("bloom-big-fill").style.background = color;
  if (document.getElementById("bloom-conc-val"))
    document.getElementById("bloom-conc-val").textContent = (
      bloomProb * 8
    ).toFixed(0);

  // Alert Card
  const aCard = document.getElementById("big-alert-card");
  if (aCard) {
    aCard.className = `big-alert ${riskLvl}`;
    document.getElementById("ba-level").textContent =
      riskLvl.toUpperCase() + " DANGER";
    document.getElementById("ba-score").textContent =
      riskScore.toFixed(0) + "/100";
  }

  if (radarChart) {
    radarChart.data.datasets[0].data = [
      payload.temp || 2,
      payload.sal || 34,
      payload.chl || 1,
      payload.nut || 15,
      Math.random() * 10,
      Math.random() * 10,
    ];
    radarChart.update();
  }
}

// 6. FETCH ADVANCED SUPABASE CHARTS
async function fetchAdvancedCharts() {
  const { data, error } = await supabase
    .from("sensor_data")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(30);
  if (error || !data || data.length === 0) return;

  const dates = data.map((d) => new Date(d.created_at).toLocaleTimeString());
  const probs = data.map((d) => Number(d.bloom_prob).toFixed(1));
  const temps = data.map((d) => Number(d.temperature).toFixed(1));
  const sals = data.map((d) => Number(d.salinity).toFixed(1));

  // Seasonal Chart
  const ctxS = document.getElementById("seasonalChart");
  if (ctxS && !seasonalChart) {
    seasonalChart = new Chart(ctxS.getContext("2d"), {
      type: "line",
      data: {
        labels: dates.reverse(),
        datasets: [
          {
            label: "Bloom Risk %",
            data: probs.reverse(),
            borderColor: "#ff4560",
            backgroundColor: "rgba(255,69,96,0.1)",
            fill: true,
            tension: 0.4,
          },
        ],
      },
      options: { responsive: true, maintainAspectRatio: false },
    });
  } else if (seasonalChart) {
    seasonalChart.data.labels = dates.reverse();
    seasonalChart.data.datasets[0].data = probs.reverse();
    seasonalChart.update();
  }

  // Region Chart
  const ctxRG = document.getElementById("regionChart");
  if (ctxRG && !regionChart) {
    regionChart = new Chart(ctxRG.getContext("2d"), {
      type: "line",
      data: {
        labels: dates.reverse(),
        datasets: [
          {
            label: "Temp °C",
            data: temps.reverse(),
            borderColor: "#00d2ff",
            backgroundColor: "rgba(0,210,255,0.1)",
            fill: true,
            tension: 0.4
          },
        ],
      },
      options: { responsive: true, maintainAspectRatio: false },
    });
  } else if (regionChart) {
    regionChart.data.labels = dates.reverse();
    regionChart.data.datasets[0].data = temps.reverse();
    regionChart.update();
  }

  // Anomaly Chart (Line)
  const ctxA = document.getElementById("anomalyChart");
  if (ctxA && !anomalyChart) {
    anomalyChart = new Chart(ctxA.getContext("2d"), {
      type: "line",
      data: {
        labels: dates.reverse(),
        datasets: [
          { 
            label: "Anomalies", 
            data: sals.reverse(), 
            borderColor: "#ffd93d",
            backgroundColor: "rgba(255,217,61,0.1)",
            fill: true,
            tension: 0.4
          },
        ],
      },
      options: { responsive: true, maintainAspectRatio: false },
    });
  } else if (anomalyChart) {
    anomalyChart.data.labels = dates.reverse();
    anomalyChart.data.datasets[0].data = sals.reverse();
    anomalyChart.update();
  }
}
setTimeout(() => {
  if (currentUserRole === "researcher") fetchAdvancedCharts();
}, 2000);

// 7. SIMULATION FEED
function logSim(msg) {
  const feed = document.getElementById("sim-feed");
  if (!feed) return;
  const div = document.createElement("div");
  div.className = "sfl";
  const now = new Date().toISOString().split("T")[1].split(".")[0];
  div.innerHTML = `<span class="st">${now} Z</span> <span style="color:var(--muted)">${msg}</span>`;
  feed.prepend(div);
}
setInterval(() => {
  const evts = [
    "Satellite pass 48B updated Chl-a matrices.",
    "Researcher " + currentUserName + " accessed station.",
    "Anomaly detected in Weddell Sea salinity vectors.",
    "Calibrating neural net weights for ice density.",
    "Awaiting researcher overrides...",
  ];
  logSim(evts[Math.floor(Math.random() * evts.length)]);
}, 6000);

// Alert banner dismiss
window.dismissAlert = function () {
  const ab = document.getElementById("alert-banner");
  if (ab) ab.classList.remove("show");
};

// Report Generation
window.generateReport = function () {
  const ro = document.getElementById("report-overlay");
  const tb = document.getElementById("report-timestamp");
  const rb = document.getElementById("report-body");
  if (!ro) return;
  
  const tfSelect = document.getElementById("report-timeframe");
  const timeframe = tfSelect ? tfSelect.value : "Last Day";
  const smSelect = document.getElementById("report-stim-mode");
  const stimMode = smSelect ? smSelect.value : "Standard Analysis";
  const accessControl = currentUserRole === "researcher" ? "Authorized Personnel Only" : "Public Access Level";
  const riskFactors = activeStation && stationRisks[activeStation] === "High" 
    ? "Elevated temperature, high chlorophyll concentration, localized anomaly patterns detected."
    : "Standard baseline conditions observed.";

  tb.textContent = "Generated: " + new Date().toLocaleString();
  rb.innerHTML = `<h3>EXECUTIVE SUMMARY</h3>
    <p>A recent scan of ${currentStation || "the selected region"} indicated varied levels of environmental anomaly risks.</p>
    <br><h3>KEY METRICS</h3>
    <ul style="list-style:none; padding:0; display:flex; flex-direction:column; gap:8px;">
      <li><strong style="color:var(--glow2);">Time Frame:</strong> ${timeframe}</li>
      <li><strong style="color:var(--glow2);">Risk Factors:</strong> ${riskFactors}</li>
      <li><strong style="color:var(--glow2);">Stimulation Mode:</strong> ${stimMode}</li>
      <li><strong style="color:var(--glow2);">Access Control:</strong> ${accessControl}</li>
      <li><strong style="color:var(--glow2);">Generated by:</strong> ${currentUserName || "System"}</li>
    </ul>`;
  ro.classList.remove("hidden");
};

window.dismissReport = function () {
  const ro = document.getElementById("report-overlay");
  if (ro) ro.classList.add("hidden");
};

/* EXTRACTED FROM INDEX.HTML (LEGACY) */

/* ═══════════════════════════════════════════════════════
   CONFIG — flip USE_LIVE_BACKEND to true when FastAPI ready
═══════════════════════════════════════════════════════ */
// If your backend is on another laptop, replace "127.0.0.1" below with that laptop's ACTUAL IPv4 Address (e.g., 192.168.1.15)
const BACKEND_URL = "http://10.9.41.21:8000";
const USE_LIVE_BACKEND = true; // ← backend is ready!

/* ═══════════════════════════════════════════════════════
   STATION DATA  (NOAA WOA climatological baselines)
   Source: NOAA World Ocean Atlas 2023
═══════════════════════════════════════════════════════ */
const STATIONS = {
  ross_sea: {
    id: "ross_sea",
    name: "Ross Sea",
    region: "Antarctic",
    lat: -76.0,
    lon: 170.0,
    station_type: "Mooring",
    baseline: {
      temperature: -1.5,
      salinity: 34.2,
      chlorophyll: 1.2,
      nutrients: 1.6,
    },
  },
  weddell_sea: {
    id: "weddell_sea",
    name: "Weddell Sea",
    region: "Antarctic",
    lat: -72.0,
    lon: -45.0,
    station_type: "Buoy",
    baseline: {
      temperature: -1.8,
      salinity: 34.5,
      chlorophyll: 0.9,
      nutrients: 1.8,
    },
  },
  amundsen_sea: {
    id: "amundsen_sea",
    name: "Amundsen Sea",
    region: "Antarctic",
    lat: -72.0,
    lon: -112.0,
    station_type: "Vessel",
    baseline: {
      temperature: -1.2,
      salinity: 33.9,
      chlorophyll: 1.4,
      nutrients: 1.5,
    },
  },
  beaufort_sea: {
    id: "beaufort_sea",
    name: "Beaufort Sea",
    region: "Arctic",
    lat: 73.0,
    lon: -140.0,
    station_type: "Mooring",
    baseline: {
      temperature: -1.1,
      salinity: 29.5,
      chlorophyll: 0.6,
      nutrients: 0.9,
    },
  },
  laptev_sea: {
    id: "laptev_sea",
    name: "Laptev Sea",
    region: "Arctic",
    lat: 76.0,
    lon: 125.0,
    station_type: "Ice Station",
    baseline: {
      temperature: -1.4,
      salinity: 30.2,
      chlorophyll: 0.8,
      nutrients: 1.1,
    },
  },
  greenland_sea: {
    id: "greenland_sea",
    name: "Greenland Sea",
    region: "Arctic",
    lat: 77.0,
    lon: -5.0,
    station_type: "Mooring",
    baseline: {
      temperature: 0.8,
      salinity: 34.8,
      chlorophyll: 1.8,
      nutrients: 1.3,
    },
  },
  barents_sea: {
    id: "barents_sea",
    name: "Barents Sea",
    region: "Arctic",
    lat: 75.0,
    lon: 40.0,
    station_type: "Buoy",
    baseline: {
      temperature: 2.1,
      salinity: 34.9,
      chlorophyll: 2.4,
      nutrients: 1.0,
    },
  },
};

/* ═══════════════════════════════════════════════════════
   FEATURE IMPORTANCE (from Random Forest — fixed weights)
═══════════════════════════════════════════════════════ */
const FEAT_IMPORTANCE = {
  chlorophyll: 0.31,
  nutrients: 0.24,
  temp_chloro: 0.18,
  temperature: 0.12,
  salinity_nutrient: 0.09,
  salinity: 0.06,
};

/* ═══════════════════════════════════════════════════════
   STATE
═══════════════════════════════════════════════════════ */
let activeStation = null;
let trendHistory = [];
let simInterval = null;
let simRunning = false;
let simCount = 0;
let stationRisks = {};

/* ═══════════════════════════════════════════════════════
   CLOCK
═══════════════════════════════════════════════════════ */
setInterval(() => {
  document.getElementById("clock").textContent =
    new Date().toUTCString().split(" ")[4] + " UTC";
}, 1000);

/* ═══════════════════════════════════════════════════════
   BG PARTICLES
═══════════════════════════════════════════════════════ */
(function () {
  const cv = document.getElementById("bg-canvas");
  if (!cv) return; // Exit if canvas is removed for video wallpaper
  const ctx = cv.getContext("2d");
  cv.width = window.innerWidth;
  cv.height = window.innerHeight;
  const pts = Array.from({ length: 90 }, () => ({
    x: Math.random() * cv.width,
    y: Math.random() * cv.height,
    r: Math.random() * 0.8 + 0.2,
    op: Math.random() * 0.5 + 0.1,
    dx: (Math.random() - 0.5) * 0.12,
    dy: (Math.random() - 0.5) * 0.12,
  }));
  function draw() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    pts.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(200,235,245,${p.op})`;
      ctx.fill();
      p.x += p.dx;
      p.y += p.dy;
      if (p.x < 0 || p.x > cv.width) p.dx *= -1;
      if (p.y < 0 || p.y > cv.height) p.dy *= -1;
    });
    requestAnimationFrame(draw);
  }
  draw();
})();

/* ═══════════════════════════════════════════════════════
   MAP
═══════════════════════════════════════════════════════ */
map = L.map("map", {
  center: [10, 0],
  zoom: 2,
  minZoom: 2,
  maxZoom: 9,
  zoomControl: true,
});
// Using Esri World Imagery / Street Map to ensure strong green land and blue water
const baseMaps = {
  Satellite: L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
    { maxZoom: 19 },
  ).addTo(map),
};

const stationsLayer = L.layerGroup().addTo(map);
const chlLayer = L.layerGroup();
const tempLayer = L.layerGroup();
const heatLayerGroup = L.layerGroup();

const overlays = {
  "Research Stations": stationsLayer,
  "Chlorophyll Layer": chlLayer,
  "Temperature Layer": tempLayer,
  "Bloom Risk Heatmap": heatLayerGroup,
};
L.control.layers(baseMaps, overlays, { position: "topright" }).addTo(map);

map.on("mousemove", (e) => {
  document.getElementById("m-lat").textContent =
    "LAT: " + e.latlng.lat.toFixed(3) + "°";
  document.getElementById("m-lon").textContent =
    "LON: " + e.latlng.lng.toFixed(3) + "°";
});
map.on(
  "zoomend",
  () =>
    (document.getElementById("m-zoom").textContent = "ZOOM: " + map.getZoom()),
);

/* mapMarkers already declared */;

function riskColor(risk) {
  if (!risk || risk === "unknown") return "#888";
  if (risk === "Low") return "#00e5a0";
  if (risk === "Moderate") return "#ffd93d";
  return "#ff4560";
}

function makeMarkerIcon(color, pulse = false) {
  return L.divIcon({
    className: "",
    html: `<div style="width:13px;height:13px;border-radius:50%;background:${color};border:2px solid ${color};
      box-shadow:0 0 10px ${color},0 0 20px ${color}44;position:relative;">
      ${
        pulse
          ? `<div style="position:absolute;inset:-7px;border-radius:50%;border:1px solid ${color};
        opacity:.3;animation:markerPulse 2s ease-in-out infinite;"></div>`
          : ""
      }
    </div>`,
    iconSize: [13, 13],
    iconAnchor: [6, 6],
  });
}

function popupHTML(st, risk, plankton, bloom) {
  const c = riskColor(risk);
  return `<div style="font-family:'DM Mono',monospace;padding:4px 0;min-width:170px;">
    <div style="font-family:'Orbitron',sans-serif;color:#00d2ff;font-size:10px;letter-spacing:2px;margin-bottom:8px;">${st.name}</div>
    <div style="font-size:9px;color:rgba(180,220,235,.4);letter-spacing:1px;margin-bottom:6px;text-transform:uppercase;">${st.region} Ocean</div>
    ${[
      ["Temperature", st.temp + "°C"],
      ["Salinity", st.sal + " ppt"],
      ["Chlorophyll", st.chl + " μg/L"],
      ["Nutrients", st.nut + " μM"],
      ["Plankton", plankton ? plankton + " cells/L" : "—"],
      ["Bloom", bloom ? bloom + "%" : "—"],
      ["Risk", risk || "—"],
    ]
      .map(
        ([k, v]) =>
          `<div style="display:flex;justify-content:space-between;gap:18px;margin:3px 0;">
        <span style="color:rgba(180,220,235,.45)">${k}</span>
        <span style="color:${k === "Risk" ? c : "#dff0f7"};font-weight:${k === "Risk" ? 700 : 400}">${v}</span>
      </div>`,
      )
      .join("")}
    <div style="margin-top:8px;font-size:7.5px;color:rgba(0,210,255,.3);letter-spacing:1px;">Source: NOAA WOA Climatology</div>
  </div>`;
}

Object.entries(STATIONS).forEach(([id, st]) => {
  // We use the mock Predict to instantly give these base stations a real realistic risk color
  const tempRisk = mockPredict(
    st.baseline.temperature,
    st.baseline.salinity,
    st.baseline.chlorophyll,
    st.baseline.nutrients,
  );
  stationRisks[id] = tempRisk.ecosystem_risk;

  const m = L.marker([st.lat, st.lon], {
    icon: makeMarkerIcon(riskColor(stationRisks[id]), false),
  }).addTo(stationsLayer);
  m.bindPopup(
    popupHTML(
      st,
      stationRisks[id],
      tempRisk.plankton_concentration,
      tempRisk.bloom_probability,
    ),
    { maxWidth: 220 },
  );
  m.on("click", () => selectStation(id));
  mapMarkers[id] = m;
});

// Init Heatmap
function initHeatmap() {
  if (typeof L.heatLayer !== "undefined") {
    const heatData = Object.values(STATIONS).map((st) => {
      const risk = mockPredict(
        st.baseline.temperature,
        st.baseline.salinity,
        st.baseline.chlorophyll,
        st.baseline.nutrients,
      );
      return [st.lat, st.lon, risk.plankton_concentration];
    });
    L.heatLayer(heatData, {
      radius: 30,
      blur: 20,
      maxZoom: 5,
      gradient: { 0.4: "blue", 0.6: "yellow", 0.8: "red" },
    }).addTo(heatLayerGroup);
  }
}
setTimeout(initHeatmap, 1000);

/* ═══════════════════════════════════════════════════════
   RESEARCHER LOCATION MAP MARKER
═══════════════════════════════════════════════════════ */
let researcherMarker = null;
function showResearcherLocation() {
  if (researcherMarker) map.removeLayer(researcherMarker);
  // Pick a random location near the arctic to represent the researcher
  const rLat = 78.0 + (Math.random() * 2 - 1);
  const rLon = 15.0 + (Math.random() * 20 - 10);

  const iconHtml = `<div style="width:16px;height:16px;background:#00d2ff;border:2px solid #fff;border-radius:50%;box-shadow:0 0 15px #00d2ff;display:flex;align-items:center;justify-content:center;font-size:10px;">👤</div>`;
  const rIcon = L.divIcon({
    className: "",
    html: iconHtml,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });

  researcherMarker = L.marker([rLat, rLon], { icon: rIcon }).addTo(map);
  researcherMarker
    .bindPopup(
      `<div style="font-family:'DM Mono',font-size:10px;color:#00d2ff;text-align:center;"><b>${currentUserName}</b><br><span style="color:#aaa;font-size:8px;">Active Research Field Unit</span></div>`,
    )
    .openPopup();
  map.flyTo([rLat, rLon], 4, { duration: 2 });
}

/* ═══════════════════════════════════════════════════════
   STATION LIST (left panel)
═══════════════════════════════════════════════════════ */
function buildStationList() {
  const el = document.getElementById("station-list");
  el.innerHTML = "";
  Object.entries(STATIONS).forEach(([id, st]) => {
    const risk = stationRisks[id] || "unknown";
    const div = document.createElement("div");
    div.className = "station-btn" + (activeStation === id ? " active" : "");
    div.id = "sbtn-" + id;
    div.innerHTML = `<span class="sname">${st.name}</span>
      <span class="srisk ${risk.toLowerCase()}">${risk === "unknown" ? "—" : risk}</span>`;
    div.onclick = () => selectStation(id);
    el.appendChild(div);
  });
}
buildStationList();

function selectStation(id) {
  activeStation = id;
  const st = STATIONS[id];
  document.getElementById("i-temp").value = st.temp;
  document.getElementById("i-sal").value = st.sal;
  document.getElementById("i-chl").value = st.chl;
  document.getElementById("i-nut").value = st.nut;
  updateSensorEcho();
  map.flyTo([st.lat, st.lon], 5, { duration: 1.4 });
  document
    .querySelectorAll(".station-btn")
    .forEach((b) => b.classList.remove("active"));
  const btn = document.getElementById("sbtn-" + id);
  if (btn) btn.classList.add("active");
  showToast("Loaded: " + st.name);
  runPrediction();
}

/* ═══════════════════════════════════════════════════════
   SENSOR ECHO
═══════════════════════════════════════════════════════ */
["temp", "sal", "chl", "nut"].forEach((k) => {
  document
    .getElementById("i-" + k[0])
    .addEventListener("input", updateSensorEcho);
});
function updateSensorEcho() {
  const t = +document.getElementById("i-temp").value || 0;
  const s = +document.getElementById("i-sal").value || 0;
  const c = +document.getElementById("i-chl").value || 0;
  const n = +document.getElementById("i-nut").value || 0;
  document.getElementById("sv-t").textContent = t + "°C";
  document.getElementById("sv-s").textContent = s + "ppt";
  document.getElementById("sv-c").textContent = c + "μg/L";
  document.getElementById("sv-n").textContent = n + "μM";
  document.getElementById("sf-t").style.width =
    Math.min(100, ((t + 2) / 12) * 100) + "%";
  document.getElementById("sf-s").style.width =
    Math.min(100, ((s - 28) / 9) * 100) + "%";
  document.getElementById("sf-c").style.width =
    Math.min(100, (c / 5) * 100) + "%";
  document.getElementById("sf-n").style.width =
    Math.min(100, (n / 2) * 100) + "%";
}

/* ═══════════════════════════════════════════════════════
   PREDICTION
═══════════════════════════════════════════════════════ */
async function runPrediction() {
  const t = parseFloat(document.getElementById("i-temp").value);
  const s = parseFloat(document.getElementById("i-sal").value);
  const c = parseFloat(document.getElementById("i-chl").value);
  const n = parseFloat(document.getElementById("i-nut").value);
  if ([t, s, c, n].some(isNaN)) {
    showToast("Fill all 4 parameters");
    return;
  }

  const btn = document.getElementById("predict-btn");
  btn.classList.add("loading");
  document.getElementById("btn-txt").textContent = "ANALYZING…";

  let result;
  if (USE_LIVE_BACKEND) {
    try {
      let res;
      if (activeStation) {
        res = await fetch(`${BACKEND_URL}/station/${activeStation}`);
      } else {
        res = await fetch(`${BACKEND_URL}/predict`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            temperature: t,
            salinity: s,
            chlorophyll: c,
            nutrients: n,
          }),
        });
      }
      result = await res.json();
      result.plankton_concentration =
        result.plankton_concentration || result.concentration;
      result.bloom_probability = result.bloom_probability || result.bloom;
      result.ecosystem_risk = result.ecosystem_risk || result.risk;
      result.message = result.message || "";
      result.alert = result.alert || "";
      setBadge(true);
      document.getElementById("source-badge").textContent =
        "Source: " + (result.data_source || "NOAA ERDDAP + WOA");
    } catch (e) {
      result = mockPredict(t, s, c, n);
      setBadge(false);
      showToast("Backend unreachable — using demo mode");
    }
  } else {
    await new Promise((r) => setTimeout(r, 900));
    result = mockPredict(t, s, c, n);
  }

  btn.classList.remove("loading");
  document.getElementById("btn-txt").textContent = "⚡ ANALYZE ECOSYSTEM";

  applyResult(result, t, s, c, n);
}

function mockPredict(t, s, c, n) {
  const tc = t * c,
    sn = s * n;
  const concentration = Math.round(
    70 + t * 14 + c * 52 + n * 42 + tc * 9 + sn * 1.3 + Math.random() * 18,
  );
  const bloom = Math.min(100, Math.round((concentration / 500) * 100));
  const score = Math.min(100, Math.round(bloom * 1.05));
  let risk, msg, alert_msg;
  if (concentration < 200) {
    risk = "Low";
    msg =
      "Ecosystem is stable. Phytoplankton levels are within normal polar range. Routine monitoring is sufficient.";
    alert_msg = "🟢 SAFE — Ecosystem stable. No immediate action required.";
  } else if (concentration < 400) {
    risk = "Moderate";
    msg =
      "Elevated phytoplankton activity detected. Bloom risk is increasing — recommend increased monitoring frequency and watch for cascade effects on the food chain.";
    alert_msg = "🟡 WARNING — Moderate plankton activity. Increase monitoring.";
  } else {
    risk = "High";
    msg =
      "⚠ Critical bloom risk detected. Potential ecosystem disruption event. Immediate assessment recommended. Marine food chain may be impacted.";
    alert_msg =
      "🔴 RED ALERT — Harmful bloom likely. Immediate action required!";
  }
  return {
    plankton_concentration: concentration,
    bloom_probability: bloom,
    ecosystem_risk: risk,
    risk_score: score,
    message: msg,
    alert: alert_msg,
  };
}

function applyResult(r, t, s, c, n) {
  const risk = r.ecosystem_risk;
  const conc = r.plankton_concentration;
  const bloom = r.bloom_probability;
  const score = r.risk_score || Math.min(100, Math.round((bloom || 0) * 1.05));
  const rl = risk.toLowerCase();

  // ── Left panel results ──
  show("r-metrics");
  show("r-bloom");
  show("r-risk");
  animNum("v-plankton", conc, " cells/L");
  animNum("v-score", score, "/100");
  const fill = document.getElementById("bloom-fill");
  fill.style.background =
    bloom < 40
      ? "linear-gradient(90deg,#00e5a0,#00d2ff)"
      : bloom < 70
        ? "linear-gradient(90deg,#ffd93d,#ff9f43)"
        : "linear-gradient(90deg,#ff4560,#ff6b35)";
  fill.style.width = bloom + "%";
  document.getElementById("v-bloom").textContent = bloom + "%";
  document.getElementById("v-bloom").style.color =
    bloom < 40 ? "#00e5a0" : bloom < 70 ? "#ffd93d" : "#ff4560";
  const rc = document.getElementById("r-risk");
  rc.className = "risk-card visible fade-in " + rl;
  document.getElementById("v-risk").innerHTML =
    { Low: "🟢", Moderate: "🟡", High: "🔴" }[risk] +
    " " +
    risk.toUpperCase() +
    " RISK";
  document.getElementById("v-msg").textContent = r.message || r.msg || "";

  // ── GAUGE TAB ──
  drawGauge(score, risk);
  document.getElementById("gauge-msg-text").textContent =
    r.message || r.msg || "";

  // ── BLOOM TAB ──
  const bpct = document.getElementById("bloom-big-pct");
  bpct.textContent = bloom + "%";
  bpct.style.color =
    bloom < 40 ? "#00e5a0" : bloom < 70 ? "#ffd93d" : "#ff4560";
  const bf = document.getElementById("bloom-big-fill");
  bf.style.background =
    bloom < 40
      ? "linear-gradient(90deg,#00e5a0,#00d2ff)"
      : bloom < 70
        ? "linear-gradient(90deg,#ffd93d,#ff9f43)"
        : "linear-gradient(90deg,#ff4560,#ff6b35)";
  bf.style.width = bloom + "%";
  document.getElementById("bloom-conc-val").textContent = conc;
  document.getElementById("bloom-conc-val").style.color =
    conc < 200 ? "#00e5a0" : conc < 400 ? "#ffd93d" : "#ff4560";

  // ── RADAR TAB stats ──
  document.getElementById("rs-temp").innerHTML =
    t + '<span class="rstat-unit">°C</span>';
  document.getElementById("rs-sal").innerHTML =
    s + '<span class="rstat-unit">ppt</span>';
  document.getElementById("rs-chl").innerHTML =
    c + '<span class="rstat-unit">μg/L</span>';
  document.getElementById("rs-nut").innerHTML =
    n + '<span class="rstat-unit">μM</span>';
  document.getElementById("rf-temp").style.width =
    Math.min(100, ((t + 2) / 12) * 100) + "%";
  document.getElementById("rf-sal").style.width =
    Math.min(100, ((s - 28) / 9) * 100) + "%";
  document.getElementById("rf-chl").style.width =
    Math.min(100, (c / 5) * 100) + "%";
  document.getElementById("rf-nut").style.width =
    Math.min(100, (n / 2) * 100) + "%";

  // ── RISK TAB ──
  const icons = { Low: "🟢", Moderate: "🟡", High: "🔴" };
  const card = document.getElementById("big-alert-card");
  card.className = "big-alert " + rl;
  document.getElementById("ba-icon").textContent = icons[risk];
  document.getElementById("ba-level").textContent =
    risk.toUpperCase() + " RISK";
  document.getElementById("ba-msg").textContent = r.message || r.msg || "";
  document.getElementById("ba-score").textContent = score + "/100";

  // ── Trend ──
  trendHistory.push(conc);
  if (trendHistory.length > 10) trendHistory.shift();
  updateTrend();

  // ── Radar ──
  updateRadar(t, s, c, n);

  // ── Explainability ──
  buildExplain(t, s, c, n, risk, conc);

  // ── Alert banner + log ──
  showAlertBanner(r.alert || "Analysis complete.", rl);
  addAlertLog(
    rl,
    (activeStation ? STATIONS[activeStation].name : "Manual") +
      " — " +
      risk +
      " — " +
      conc +
      " cells/L",
  );

  // ── Map marker ──
  if (activeStation) {
    stationRisks[activeStation] = risk;
    const color = riskColor(risk);
    mapMarkers[activeStation].setIcon(makeMarkerIcon(color, true));
    mapMarkers[activeStation].setPopupContent(
      popupHTML(STATIONS[activeStation], risk, conc, bloom),
    );
    buildStationList();
  }

  // ── Wildlife ──
  triggerWildlife(risk);

  // ── Auto-switch to relevant tab based on risk ──
  if (risk === "High") switchTab("risk");
}

/* ═══════════════════════════════════════════════════════
   TAB SWITCHING
═══════════════════════════════════════════════════════ */
function switchTab(name) {
  document
    .querySelectorAll(".ctab")
    .forEach((t) => t.classList.remove("active"));
  document
    .querySelectorAll(".chart-pane")
    .forEach((p) => p.classList.remove("active"));
  document.getElementById("pane-" + name).classList.add("active");
  const idx = [
    "gauge",
    "bloom",
    "radar",
    "risk",
    "seasons",
    "regions",
    "anomalies",
  ].indexOf(name);
  if (idx >= 0) document.querySelectorAll(".ctab")[idx].classList.add("active");
}

/* ═══════════════════════════════════════════════════════
   GAUGE CANVAS
═══════════════════════════════════════════════════════ */
function drawGauge(score, risk) {
  const cv = document.getElementById("gaugeCanvas");
  const W = cv.parentElement.clientWidth - 48;
  cv.width = Math.max(200, W);
  cv.height = Math.round(cv.width * 0.52);
  const ctx = cv.getContext("2d");
  ctx.clearRect(0, 0, cv.width, cv.height);

  const cx = cv.width / 2;
  const cy = cv.height - 10;
  const r = cv.height - 22;
  const lw = Math.max(14, r * 0.13);

  // background track
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, 0);
  ctx.strokeStyle = "rgba(255,255,255,.06)";
  ctx.lineWidth = lw;
  ctx.stroke();

  // zone segments (decorative)
  const zones = [
    { start: 0, end: 0.4, color: "rgba(0,229,160,.15)" },
    { start: 0.4, end: 0.7, color: "rgba(255,217,61,.12)" },
    { start: 0.7, end: 1, color: "rgba(255,69,96,.12)" },
  ];
  zones.forEach((z) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI + z.start * Math.PI, Math.PI + z.end * Math.PI);
    ctx.strokeStyle = z.color;
    ctx.lineWidth = lw + 4;
    ctx.stroke();
  });

  // value arc
  const pct = Math.min(score, 100) / 100;
  const color = score < 40 ? "#00e5a0" : score < 70 ? "#ffd93d" : "#ff4560";
  const grad = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
  grad.addColorStop(0, "#00e5a0");
  grad.addColorStop(0.45, "#ffd93d");
  grad.addColorStop(1, "#ff4560");
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, Math.PI + pct * Math.PI);
  ctx.strokeStyle = grad;
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  ctx.stroke();

  // glow arc
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.arc(
    cx,
    cy,
    r,
    Math.PI + Math.max(0, pct - 0.05) * Math.PI,
    Math.PI + pct * Math.PI,
  );
  ctx.strokeStyle = color;
  ctx.lineWidth = lw / 2;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();

  // needle
  const angle = Math.PI + pct * Math.PI;
  const nx = cx + Math.cos(angle) * (r + 4),
    ny = cy + Math.sin(angle) * (r + 4);
  const nb = cx + Math.cos(angle + Math.PI) * 12,
    nbb = cy + Math.sin(angle + Math.PI) * 12;
  ctx.beginPath();
  ctx.moveTo(nb, nbb);
  ctx.lineTo(nx, ny);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // center dot
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;
  ctx.fill();
  ctx.shadowBlur = 0;

  // tick marks
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI + i * 0.1 * Math.PI;
    const inner = r - lw / 2 - 6,
      outer = r + lw / 2 + 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
    ctx.strokeStyle =
      i % 5 === 0 ? "rgba(180,220,235,.35)" : "rgba(180,220,235,.12)";
    ctx.lineWidth = i % 5 === 0 ? 1.5 : 0.8;
    ctx.stroke();
  }

  // labels
  ctx.font = `${Math.max(10, lw * 0.65)}px Orbitron`;
  ctx.fillStyle = "rgba(180,220,235,.4)";
  ctx.textAlign = "center";
  ctx.fillText("0", cx - r - 2, cy + 18);
  ctx.fillText("50", cx, cy - r - 8);
  ctx.fillText("100", cx + r + 2, cy + 18);

  // update DOM badge
  document.getElementById("gauge-val").textContent =
    score === "—" ? "—" : score;
  document.getElementById("gauge-val").style.color = color;
  const rb = document.getElementById("gauge-risk-badge");
  rb.className = "grisk " + (risk ? risk.toLowerCase() : "unknown");
  rb.textContent = risk ? risk.toUpperCase() + " RISK" : "AWAITING DATA";
}

/* ═══════════════════════════════════════════════════════
   CHART.JS CHARTS
═══════════════════════════════════════════════════════ */
const chartDefaults = {
  color: "rgba(180,220,235,.6)",
  plugins: {
    legend: {
      labels: {
        color: "rgba(180,220,235,.5)",
        font: { family: "DM Mono", size: 9 },
        boxWidth: 10,
      },
    },
  },
  scales: {
    x: {
      ticks: { color: "rgba(180,220,235,.4)", font: { size: 8 } },
      grid: { color: "rgba(0,210,255,.07)" },
    },
    y: {
      ticks: { color: "rgba(180,220,235,.4)", font: { size: 8 } },
      grid: { color: "rgba(0,210,255,.07)" },
    },
  },
};

// Feature Importance
const featCtx = document.getElementById("featChart").getContext("2d");
const featChart = new Chart(featCtx, {
  type: "bar",
  data: {
    labels: Object.keys(FEAT_IMPORTANCE),
    datasets: [
      {
        label: "Importance",
        data: Object.values(FEAT_IMPORTANCE),
        backgroundColor: [
          "rgba(0,229,160,.7)",
          "rgba(0,210,255,.7)",
          "rgba(255,217,61,.7)",
          "rgba(0,229,160,.5)",
          "rgba(0,210,255,.5)",
          "rgba(255,217,61,.5)",
        ],
        borderColor: [
          "#00e5a0",
          "#00d2ff",
          "#ffd93d",
          "#00e5a0",
          "#00d2ff",
          "#ffd93d",
        ],
        borderWidth: 1,
        borderRadius: 3,
      },
    ],
  },
  options: {
    indexAxis: "y",
    responsive: true,
    maintainAspectRatio: true,
    plugins: {
      legend: { display: false },
      tooltip: { callbacks: { label: (c) => (c.raw * 100).toFixed(0) + "%" } },
    },
    scales: {
      x: {
        max: 0.35,
        ticks: {
          color: "rgba(180,220,235,.4)",
          font: { size: 8 },
          callback: (v) => (v * 100).toFixed(0) + "%",
        },
        grid: { color: "rgba(0,210,255,.07)" },
      },
      y: {
        ticks: { color: "rgba(180,220,235,.5)", font: { size: 8.5 } },
        grid: { color: "rgba(0,210,255,.04)" },
      },
    },
  },
});

// Seasonal & Lunar Trend Chart
const seasonalCtx = document.getElementById("seasonalChart").getContext("2d");
seasonalChart = new Chart(seasonalCtx, {
  type: "line",
  data: {
    labels: ["12am", "4am", "8am", "12pm", "4pm", "8pm"],
    datasets: [
      {
        label: "Bloom Probability (%)",
        data: [15, 12, 18, 45, 60, 25],
        borderColor: "#00d2ff",
        backgroundColor: "rgba(0,210,255,.1)",
        borderWidth: 2,
        fill: true,
        tension: 0.4,
        pointRadius: 3,
      },
    ],
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: {
      x: {
        ticks: { color: "rgba(180,220,235,.4)", font: { size: 8 } },
        grid: { color: "rgba(0,210,255,.07)" },
      },
      y: {
        min: 0,
        max: 100,
        ticks: { color: "rgba(180,220,235,.4)", font: { size: 8 } },
        grid: { color: "rgba(0,210,255,.07)" },
      },
    },
  },
});

function updateSeasonalChart(timeframe, btn) {
  // UI active state
  if (btn) {
    btn.parentElement
      .querySelectorAll(".sim-toggle")
      .forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
  }

  // Mock Data generation based on timeframe
  let lbls = [],
    data = [];
  if (timeframe === "1d") {
    lbls = ["12am", "4am", "8am", "12pm", "4pm", "8pm"];
    data = [15, 12, 18, 45, 60, 25];
  } else if (timeframe === "1m") {
    lbls = ["Wk1", "Wk2", "Wk3 (Full Moon)", "Wk4"];
    data = [20, 35, 85, 30];
  } else if (timeframe === "6m") {
    lbls = ["Aug", "Sep", "Oct", "Nov", "Dec", "Jan"];
    data = [90, 75, 40, 15, 5, 10];
  } else if (timeframe === "1y") {
    lbls = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
    data = [5, 10, 25, 45, 60, 85, 95, 90, 55, 30, 15, 5]; // summer peak
  }

  seasonalChart.data.labels = lbls;
  seasonalChart.data.datasets[0].data = data;
  seasonalChart.update();
}

// Region Comparison Chart
const regionCtx = document.getElementById("regionChart").getContext("2d");
const regionChart = new Chart(regionCtx, {
  type: "bar",
  data: {
    labels: ["Active Station", "Arctic Avg", "Antarctic Avg"],
    datasets: [
      {
        label: "Temperature (°C)",
        data: [2.3, -1.2, -1.5],
        backgroundColor: "rgba(255,159,67,.7)",
      },
      {
        label: "Chlorophyll (μg/L)",
        data: [1.7, 1.4, 1.2],
        backgroundColor: "rgba(0,229,160,.7)",
      },
    ],
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: "bottom",
        labels: { color: "rgba(180,220,235,.6)", font: { size: 9 } },
      },
    },
    scales: {
      x: {
        ticks: { color: "rgba(180,220,235,.5)", font: { size: 8 } },
        grid: { display: false },
      },
      y: {
        ticks: { color: "rgba(180,220,235,.4)", font: { size: 8 } },
        grid: { color: "rgba(0,210,255,.07)" },
      },
    },
  },
});

// Anomaly Detection Chart
const anomalyCtx = document.getElementById("anomalyChart").getContext("2d");
const anomalyChart = new Chart(anomalyCtx, {
  type: "scatter",
  data: {
    datasets: [
      {
        label: "Normal Readings",
        data: [
          { x: 34.2, y: 1.2 },
          { x: 34.5, y: 0.9 },
          { x: 33.9, y: 1.4 },
        ],
        backgroundColor: "#00d2ff",
        pointRadius: 4,
      },
      {
        label: "Detected Anomalies",
        data: [
          { x: 29.5, y: 4.8 },
          { x: 36.1, y: 5.2 },
        ],
        backgroundColor: "#ff4560",
        pointRadius: 6,
        pointStyle: "triangle",
      },
    ],
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: "bottom",
        labels: { color: "rgba(180,220,235,.6)", font: { size: 9 } },
      },
    },
    scales: {
      x: {
        title: {
          display: true,
          text: "Salinity (ppt)",
          color: "rgba(180,220,235,.4)",
          font: { size: 8 },
        },
        ticks: { color: "rgba(180,220,235,.4)" },
        grid: { color: "rgba(0,210,255,.07)" },
      },
      y: {
        title: {
          display: true,
          text: "Chlorophyll (μg/L)",
          color: "rgba(180,220,235,.4)",
          font: { size: 8 },
        },
        ticks: { color: "rgba(180,220,235,.4)" },
        grid: { color: "rgba(0,210,255,.07)" },
      },
    },
  },
});

// Trend
const trendCtx = document.getElementById("trendChart").getContext("2d");
const trendChart = new Chart(trendCtx, {
  type: "line",
  data: {
    labels: [
      "T-9",
      "T-8",
      "T-7",
      "T-6",
      "T-5",
      "T-4",
      "T-3",
      "T-2",
      "T-1",
      "Now",
    ],
    datasets: [
      {
        label: "Plankton",
        data: Array(10).fill(null),
        borderColor: "#00d2ff",
        backgroundColor: "rgba(0,210,255,.07)",
        pointBackgroundColor: "#00d2ff",
        pointRadius: 3,
        pointHoverRadius: 5,
        borderWidth: 1.5,
        tension: 0.4,
        fill: true,
      },
    ],
  },
  options: {
    responsive: true,
    maintainAspectRatio: true,
    plugins: { legend: { display: false } },
    scales: {
      x: {
        ticks: { color: "rgba(180,220,235,.4)", font: { size: 8 } },
        grid: { color: "rgba(0,210,255,.05)" },
      },
      y: {
        ticks: { color: "rgba(180,220,235,.4)", font: { size: 8 } },
        grid: { color: "rgba(0,210,255,.05)" },
      },
    },
  },
});

function updateTrend() {
  const data = Array(10).fill(null);
  trendHistory.forEach((v, i) => {
    data[10 - trendHistory.length + i] = v;
  });
  trendChart.data.datasets[0].data = data;
  trendChart.update("active");
}

// Radar
const radarCtx = document.getElementById("radarChart").getContext("2d");
const radarChart = new Chart(radarCtx, {
  type: "radar",
  data: {
    labels: ["Temp", "Salinity", "Chlorophyll", "Nutrients"],
    datasets: [
      {
        label: "Current",
        data: [0, 0, 0, 0],
        borderColor: "#00d2ff",
        backgroundColor: "rgba(0,210,255,.1)",
        pointBackgroundColor: "#00d2ff",
        borderWidth: 1.5,
      },
    ],
  },
  options: {
    responsive: true,
    maintainAspectRatio: true,
    plugins: { legend: { display: false } },
    scales: {
      r: {
        ticks: { display: false },
        grid: { color: "rgba(0,210,255,.12)" },
        pointLabels: { color: "rgba(180,220,235,.6)", font: { size: 9 } },
        angleLines: { color: "rgba(0,210,255,.1)" },
      },
    },
  },
});

function updateRadar(t, s, c, n) {
  radarChart.data.datasets[0].data = [
    Math.min(100, ((t + 2) / 12) * 100),
    Math.min(100, ((s - 28) / 9) * 100),
    Math.min(100, (c / 5) * 100),
    Math.min(100, (n / 2) * 100),
  ];
  radarChart.update("active");
}

/* ═══════════════════════════════════════════════════════
   EXPLAINABILITY
═══════════════════════════════════════════════════════ */
function buildExplain(t, s, c, n, risk, conc) {
  const tc = t * c,
    sn = s * n;
  const dominant =
    c > 2
      ? "chlorophyll"
      : n > 1.2
        ? "nutrient levels"
        : t > 2
          ? "elevated temperature"
          : "temperature-chlorophyll interaction";
  const climateNote =
    t > 3
      ? " Warmer-than-average temperatures may be accelerating phytoplankton growth."
      : t < -1
        ? " Cold temperatures are suppressing bloom formation."
        : "";
  const text = `The model identified <em>${dominant}</em> as the primary driver of this prediction. Chlorophyll (${c} μg/L) accounts for ~31% of model weight, while nutrients (${n} μM) contribute ~24%. The derived interaction feature temp×chloro (${tc.toFixed(2)}) further amplified the signal.${climateNote} Predicted concentration of <em>${conc} cells/L</em> places this reading in the <em>${risk}</em> risk category.`;
  document.getElementById("explain-text").innerHTML = text;
  show("r-explain");
}

/* ═══════════════════════════════════════════════════════
   ALERT SYSTEM
═══════════════════════════════════════════════════════ */
function showAlertBanner(msg, level) {
  const b = document.getElementById("alert-banner");
  document.getElementById("alert-text").textContent = msg;
  b.className = "show " + level;
  if (level !== "high") setTimeout(() => b.classList.remove("show"), 5000);
}
function dismissAlert() {
  document.getElementById("alert-banner").classList.remove("show");
}

function addAlertLog(level, msg) {
  const log = document.getElementById("alert-log");
  if (!log) return;
  const now = new Date().toUTCString().split(" ")[4];
  const row = document.createElement("div");
  row.className = "alog-row " + level;
  row.innerHTML = `<span class="at">${now}</span><span class="av">${msg}</span>`;
  log.insertBefore(row, log.firstChild);
  if (log.children.length > 14) log.removeChild(log.lastChild);
}

/* ═══════════════════════════════════════════════════════
   WILDLIFE ANIMATIONS
═══════════════════════════════════════════════════════ */
const ANIMALS = [
  { emoji: "🐻‍❄️", name: "polar-bear", speed: 18, bottom: 2, dir: "right" },
  { emoji: "🦭", name: "seal", speed: 12, bottom: 0, dir: "right" },
  { emoji: "🐧", name: "penguin", speed: 10, bottom: 0, dir: "left" },
  { emoji: "🐋", name: "whale", speed: 22, bottom: 8, dir: "right" },
  { emoji: "🐟", name: "fish", speed: 8, bottom: 4, dir: "left" },
];

function buildWildlife() {
  const stage = document.getElementById("wildlife-stage");
  stage.innerHTML = "";
  ANIMALS.forEach((a) => {
    const el = document.createElement("div");
    el.className = "animal";
    el.id = "animal-" + a.name;
    el.textContent = a.emoji;
    el.style.bottom = a.bottom + "px";
    el.style.fontSize = "28px";
    if (a.dir === "right") {
      el.style.left = "-60px";
    } else {
      el.style.right = "-60px";
      el.style.transform = "scaleX(-1)";
    }
    stage.appendChild(el);
    startAnimalWalk(el, a);
  });
}

function startAnimalWalk(el, a) {
  const dur = a.speed + Math.random() * 8;
  const delay = Math.random() * 10;
  if (a.dir === "right") {
    el.style.animation = `walkR ${dur}s ${delay}s linear infinite`;
  } else {
    el.style.animation = `walkL ${dur}s ${delay}s linear infinite`;
  }
}

function triggerWildlife(risk) {
  ANIMALS.forEach((a) => {
    const el = document.getElementById("animal-" + a.name);
    if (!el) return;
    el.style.animation = "none";
    if (risk === "High") {
      // scatter
      const anims = ["scatterR", "scatterL", "scatterUp"];
      const pick = anims[Math.floor(Math.random() * anims.length)];
      el.style.animation = `${pick} 1.2s ease forwards`;
      setTimeout(() => {
        el.style.opacity = "1";
        el.style.transform = a.dir === "left" ? "scaleX(-1)" : "none";
        if (a.dir === "right") el.style.left = "-60px";
        else el.style.right = "-60px";
        startAnimalWalk(el, a);
      }, 2500);
    } else if (risk === "Moderate") {
      // faster walk
      const dur = a.speed * 0.65 + Math.random() * 4;
      el.style.animation =
        a.dir === "right"
          ? `walkR ${dur}s linear infinite`
          : `walkL ${dur}s linear infinite`;
    } else {
      // calm
      startAnimalWalk(el, a);
    }
  });
}
buildWildlife();

/* ═══════════════════════════════════════════════════════
   SIMULATION
═══════════════════════════════════════════════════════ */
function toggleSim() {
  simRunning = !simRunning;
  const btn = document.getElementById("sim-toggle");
  if (simRunning) {
    btn.textContent = "⏹ Stop";
    btn.classList.add("active");
    runSim();
    simInterval = setInterval(runSim, 3800);
  } else {
    btn.textContent = "▶ Start";
    btn.classList.remove("active");
    clearInterval(simInterval);
  }
}

const simLocs = [
  "Beaufort Sea",
  "Ross Sea",
  "Weddell Sea",
  "Laptev Sea",
  "Barents Sea",
  "Kara Sea",
];
const mockResearchers = [
  "Dr. Chen",
  "S. Rossi (Field)",
  "Prof. A. Miller",
  "Drone 4B",
  "Automated Buoy",
];

function runSim() {
  simCount++;
  const feed = document.getElementById("sim-feed");
  const div = document.createElement("div");
  div.className = "sfl";

  // 30% chance of a researcher log (Simulating multi-user access)
  if (Math.random() > 0.7) {
    const res =
      mockResearchers[Math.floor(Math.random() * mockResearchers.length)];
    const acts = [
      "updated regional prediction model.",
      "uploaded new sample data elements.",
      "flagged anomaly for review.",
      "calibrated offshore sensor link.",
    ];
    const act = acts[Math.floor(Math.random() * acts.length)];
    div.innerHTML = `<span class="st" style="color:#ffd93d;">USR-MSG:</span>
      <span style="color:#00d2ff">[${res}] ${act}</span>`;
  } else {
    // Standard automated sensor node log
    const t = +(-2 + Math.random() * 8).toFixed(1);
    const s = +(29 + Math.random() * 7).toFixed(1);
    const c = +(0.2 + Math.random() * 4.5).toFixed(1);
    const n = +(0.2 + Math.random() * 1.8).toFixed(1);
    const r = mockPredict(t, s, c, n);
    const loc = simLocs[Math.floor(Math.random() * simLocs.length)];
    const cols = { Low: "#00e5a0", Moderate: "#ffd93d", High: "#ff4560" };
    const col = cols[r.ecosystem_risk];

    div.innerHTML = `<span class="st">SN-${String(simCount).padStart(2, "0")}:</span>
      <span style="color:${col}">[${loc}] ${r.ecosystem_risk} — ${r.plankton_concentration} cells/L</span>`;
  }

  feed.insertBefore(div, feed.firstChild);
  if (feed.children.length > 7) feed.removeChild(feed.lastChild);
}

function generateReport() {
  if (!activeStation) {
    showToast("Select a Station first to generate a report.");
    return;
  }
  const st = STATIONS[activeStation];
  const risk = stationRisks[activeStation] || "Unknown";
  const c = document.getElementById("i-chl").value;
  const t = document.getElementById("i-temp").value;
  const s = document.getElementById("i-sal").value;
  const n = document.getElementById("i-nut").value;

  const body = `
    <h3>Location: ${st.name} (${st.region} Region)</h3>
    <p>Coordinates: ${st.lat}°, ${st.lon}°</p>
    <br>
    <h3>Current Environmental Factors</h3>
    <ul>
      <li>Temperature: ${t} °C</li>
      <li>Salinity: ${s} ppt</li>
      <li>Chlorophyll: ${c} μg/L</li>
      <li>Nutrients: ${n} μM</li>
    </ul>
    <br>
    <h3>AI Assessment & Risk Analysis</h3>
    <p>Overall Risk Level: <b style="color:${risk === "High" ? "#ff4560" : risk === "Moderate" ? "#ffd93d" : "#00e5a0"}">${risk.toUpperCase()}</b></p>
    <p>The AI model identifies active conditions primarily driven by a ${c} μg/L chlorophyll load and recent thermal inputs. 
    Prolonged exposure to these metrics dramatically increases the tracked probability of severe marine food web disruptions in this localized zone.</p>
    <br>
    <p style="color:rgba(180,220,235,0.4);font-size:9px;margin-top:20px;">Report Requested By: ${currentUserName || "Public User"} · Clearance: ${currentUserRole || "None"}</p>
  `;

  document.getElementById("report-timestamp").textContent =
    "Generated: " + new Date().toUTCString();
  document.getElementById("report-body").innerHTML = body;
  document.getElementById("report-overlay").classList.remove("hidden");
}

function dismissReport() {
  document.getElementById("report-overlay").classList.add("hidden");
}

/* ═══════════════════════════════════════════════════════
   BACKEND BADGE
═══════════════════════════════════════════════════════ */
function setBadge(online) {
  const b = document.getElementById("backend-badge");
  if (online) {
    b.className = "online";
    b.textContent = "✅ Backend Live";
  } else {
    b.className = "offline";
    b.textContent = "⚡ Demo Mode";
  }
}

/* ═══════════════════════════════════════════════════════
   UTILS
═══════════════════════════════════════════════════════ */
function show(id) {
  const el = document.getElementById(id);
  el.classList.remove("hidden");
  el.classList.add("visible", "fade-in");
}
function animNum(id, target, suffix = "") {
  const el = document.getElementById(id);
  let cur = 0;
  const inc = target / 38;
  const iv = setInterval(() => {
    cur += inc;
    if (cur >= target) {
      cur = target;
      clearInterval(iv);
    }
    el.innerHTML = Math.round(cur) + '<span class="u">' + suffix + "</span>";
  }, 22);
}
function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 3000);
}

// Init echo
updateSensorEcho();
