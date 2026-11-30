"use strict";

const SUPABASE_URL = "https://bazqygvxmbfddsaedkar.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_bkjNt8akG1Y-9LLtdktbxQ_fZXPgziq"; // วาง Publishable key ของ smart-farm-phupipat ระหว่างเครื่องหมายคำพูด
const $ = id => document.getElementById(id);
$("keyInput").value = SUPABASE_ANON_KEY;
const forms = [...document.querySelectorAll("[data-form]")];
const tabs = [...document.querySelectorAll("[data-tab]")];
const authForm = $("authForm");

const tables = {
  greenhouses: {
    title: "โรงเรือน", id: "greenhouse_id",
    columns: {
      greenhouse_id: "ID", greenhouse_name: "ชื่อโรงเรือน",
      crop_type: "พืชที่ปลูก", area_sqm: "พื้นที่ ตร.ม.", status: "สถานะ"
    }
  },
  devices: {
    title: "อุปกรณ์", id: "device_id",
    columns: {
      device_id: "ID", greenhouse_id: "โรงเรือน", device_name: "ชื่ออุปกรณ์",
      device_type: "ประเภท", gpio_pin: "GPIO", installed_date: "วันที่ติดตั้ง"
    }
  },
  sensor_logs: {
    title: "ค่าเซนเซอร์", id: "log_id", time: "recorded_at",
    columns: {
      log_id: "ID", device_id: "เซนเซอร์", temperature: "อุณหภูมิ °C",
      humidity: "ความชื้น %", light_value: "แสง LDR", vr_value: "ค่า VR",
      recorded_at: "เวลาบันทึก"
    }
  },
  actuator_logs: {
    title: "คำสั่งควบคุม", id: "actuator_log_id", time: "changed_at",
    columns: {
      actuator_log_id: "ID", device_id: "อุปกรณ์", state: "สถานะ",
      pwm_level: "PWM", control_mode: "โหมด", changed_at: "เวลาบันทึก"
    }
  }
};

const tableNames = Object.keys(tables);
const records = Object.fromEntries(tableNames.map(name => [name, []]));
let client = null;
let clientKey = "";
let authSubscription = null;
let currentUser = null;
let activeTable = "greenhouses";
let busy = false;

function message(text, isError = false) {
  const element = $(currentUser ? "appMessage" : "authMessage");
  element.textContent = text;
  element.classList.toggle("error", isError);
}

async function run(action) {
  if (busy) return;
  busy = true;
  const controls = [...document.querySelectorAll("input, select, button")];
  controls.forEach(control => { control.disabled = true; });

  try {
    await action();
  } catch (error) {
    message(error.message || String(error), true);
  } finally {
    controls.forEach(control => { control.disabled = false; });
    busy = false;
  }
}

function getClient(key) {
  if (key === clientKey && client) return client;
  if (!window.supabase) throw new Error("โหลด Supabase ไม่สำเร็จ ลองตรวจอินเทอร์เน็ตแล้วเปิดหน้าใหม่");

  authSubscription?.unsubscribe();
  client?.auth.stopAutoRefresh();

  const next = window.supabase.createClient(SUPABASE_URL, key, {
    auth: { persistSession: false, detectSessionInUrl: false }
  });
  client = next;
  clientKey = key;

  authSubscription = client.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT" && client === next && currentUser) showLogin();
  }).data.subscription;

  return client;
}

async function authenticate(isSignup) {
  const key = $("keyInput").value.trim();
  if (!key.startsWith("sb_publishable_")) {
    throw new Error("กรอก Publishable key ของ smart-farm-phupipat ที่ขึ้นต้นด้วย sb_publishable_");
  }

  const supabaseClient = getClient(key);
  const credentials = {
    email: $("emailInput").value.trim(),
    password: $("passwordInput").value
  };

  message(isSignup ? "กำลังสมัครสมาชิก…" : "กำลังเข้าสู่ระบบ…");
  const { data, error } = isSignup
    ? await supabaseClient.auth.signUp(credentials)
    : await supabaseClient.auth.signInWithPassword(credentials);

  if (error) throw error;
  if (!data.session?.user) {
    message("สมัครแล้ว กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ");
    return;
  }

  currentUser = data.session.user;
  $("userEmail").textContent = currentUser.email || credentials.email;
  $("passwordInput").value = "";
  $("authSection").classList.add("hidden");
  $("appSection").classList.remove("hidden");
  chooseTable("greenhouses");
  message("กำลังโหลดข้อมูลฟาร์ม…");
  await loadTables();
  if (currentUser) message("โหลดข้อมูลฟาร์มสำเร็จ");
}

function showLogin() {
  currentUser = null;
  tableNames.forEach(name => { records[name] = []; });
  forms.forEach(form => form.reset());
  refillChoices();
  renderList();
  $("userEmail").textContent = "";
  $("appSection").classList.add("hidden");
  $("authSection").classList.remove("hidden");
  message("ออกจากระบบแล้ว");
}

function refillSelect(id, choices, label, key) {
  const select = $(id);
  const previous = select.value;
  const options = choices.map(row => new Option(label(row), String(row[key])));
  select.replaceChildren(...(options.length ? options : [new Option("ยังไม่มีรายการให้เลือก", "")]));
  if (options.some(option => option.value === previous)) select.value = previous;
}

function referenceLabel(rows, key, name, id) {
  const item = rows.find(row => String(row[key]) === String(id));
  return item ? item[name] + " (#" + id + ")" : "#" + id;
}

function refillChoices() {
  refillSelect("deviceGreenhouse", records.greenhouses,
    row => row.greenhouse_name + " (#" + row.greenhouse_id + ")", "greenhouse_id");

  const deviceOption = row => row.device_name + " · " +
    referenceLabel(records.greenhouses, "greenhouse_id", "greenhouse_name", row.greenhouse_id);

  refillSelect("sensorDevice", records.devices.filter(row => row.device_type === "sensor"), deviceOption, "device_id");
  refillSelect("actuatorDevice", records.devices.filter(row => row.device_type === "actuator"), deviceOption, "device_id");
  syncPwm();
}

function syncPwm() {
  const device = records.devices.find(row => String(row.device_id) === $("actuatorDevice").value);
  const forceZero = $("actuatorState").value === "0" || /pump|ปั๊ม/i.test(device?.device_name || "");
  $("pwmLevel").readOnly = forceZero;
  if (forceZero) $("pwmLevel").value = "0";
}

async function loadTables(names = tableNames) {
  const user = currentUser;
  const results = await Promise.all(names.map(async name => {
    const table = tables[name];
    let query = client.from(name).select(Object.keys(table.columns).join(","));
    query = table.time
      ? query.order(table.time, { ascending: false }).order(table.id, { ascending: false }).limit(10)
      : query.order(table.id);

    const { data, error } = await query;
    if (error) throw new Error(name + " — " + error.message);
    return [name, data || []];
  }));

  if (currentUser !== user) return;
  Object.assign(records, Object.fromEntries(results));
  refillChoices();
  renderList();
}

function chooseTable(name) {
  activeTable = name;
  $("searchInput").value = "";
  tabs.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.tab === name)));
  forms.forEach(form => form.classList.toggle("hidden", form.dataset.form !== name));
  renderList();
}

function formatCell(field, value) {
  if (value == null) return "—";
  if (activeTable === "devices" && field === "greenhouse_id") {
    return referenceLabel(records.greenhouses, "greenhouse_id", "greenhouse_name", value);
  }
  if (field === "device_id" && tables[activeTable].time) {
    return referenceLabel(records.devices, "device_id", "device_name", value);
  }
  if (field === "state") return Number(value) === 1 ? "ON — เปิด" : "OFF — ปิด";
  if (field === tables[activeTable].time) {
    return new Date(value).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" });
  }
  return String(value);
}

function renderList() {
  const table = tables[activeTable];
  const keyword = $("searchInput").value.trim().toLowerCase();
  const columns = Object.entries(table.columns);
  const rows = records[activeTable]
    .map(row => columns.map(([field]) => formatCell(field, row[field])))
    .filter(cells => cells.some(cell => cell.toLowerCase().includes(keyword)));

  $("listTitle").textContent = "รายการ" + table.title + " (" + rows.length + ")" +
    (table.time ? " · 10 รายการล่าสุด" : "");

  $("tableHead").replaceChildren(...columns.map(([, label]) => {
    const heading = document.createElement("th");
    heading.scope = "col";
    heading.textContent = label;
    return heading;
  }));

  $("tableBody").replaceChildren(...rows.map(cells => {
    const row = document.createElement("tr");
    cells.forEach(cell => { row.insertCell().textContent = cell; });
    return row;
  }));

  $("tableWrap").classList.toggle("hidden", rows.length === 0);
  $("emptyText").classList.toggle("hidden", rows.length !== 0);
}

function readForm(form) {
  const payload = {};
  for (const field of form.querySelectorAll("[name]")) {
    const value = field.value.trim();
    if (field.required && !value) throw new Error("กรอกข้อมูลที่จำเป็นให้ครบ");
    const numeric = field.type === "number" || field.hasAttribute("data-number");
    payload[field.name] = value === "" ? null : numeric ? Number(value) : value;
  }
  return payload;
}

async function saveRow(form) {
  const user = currentUser;
  if (!user) return;

  const name = form.dataset.form;
  const table = tables[name];
  if (name === "actuator_logs") syncPwm();
  const payload = readForm(form);
  message("กำลังบันทึก…");

  const { data, error } = await client.from(name).insert(payload).select(table.id).single();
  if (error) throw new Error(name + " — " + error.message);
  if (currentUser !== user) return;

  const saved = "บันทึก" + table.title + "สำเร็จ (#" + data[table.id] + ")";
  if (!table.time) form.reset();
  message(saved);

  try {
    await loadTables([name]);
  } catch (error) {
    message(saved + " แต่รีเฟรชรายการไม่สำเร็จ กดรีเฟรชเพื่อลองอีกครั้ง", true);
  }
}

authForm.addEventListener("submit", event => {
  event.preventDefault();
  const isSignup = event.submitter?.value === "signup";
  run(() => authenticate(isSignup));
});

$("logoutBtn").onclick = () => run(async () => {
  const { error } = await client.auth.signOut({ scope: "local" });
  if (error) throw error;
  if (currentUser) showLogin();
});

tabs.forEach(button => {
  button.onclick = () => chooseTable(button.dataset.tab);
});

forms.forEach(form => {
  form.addEventListener("submit", event => {
    event.preventDefault();
    run(() => saveRow(form));
  });
});

$("refreshBtn").onclick = () => run(async () => {
  await loadTables();
  if (currentUser) message("รีเฟรชข้อมูลแล้ว");
});

$("searchInput").oninput = renderList;
$("actuatorDevice").onchange = syncPwm;
$("actuatorState").onchange = syncPwm;
$("randomBtn").onclick = () => {
  const input = document.querySelector('[data-form="sensor_logs"]').elements;
  input.namedItem("temperature").value = (24 + Math.random() * 12).toFixed(1);
  input.namedItem("humidity").value = (45 + Math.random() * 40).toFixed(1);
  input.namedItem("light_value").value = Math.floor(Math.random() * 4096);
  input.namedItem("vr_value").value = Math.floor(Math.random() * 4096);
};

refillChoices();
renderList();