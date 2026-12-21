(() => {
  if (window.__CAELVYR_DESKTOP_HUB__) return;
  window.__CAELVYR_DESKTOP_HUB__ = true;

  const style = document.createElement("style");
  style.textContent =
    "#cv-desktop-toggle{position:fixed;top:14px;right:14px;z-index:2147483000;border:1px solid #cfb47b;border-radius:5px;padding:10px 14px;background:linear-gradient(135deg,#e2cc9d,#b89b65);color:#10171c;font:900 10px ui-monospace,monospace;letter-spacing:.14em;cursor:pointer;box-shadow:0 8px 26px #0008}" +
    "#cv-desktop-panel{position:fixed;z-index:2147483001;top:58px;right:14px;width:min(460px,calc(100vw - 28px));max-height:calc(100vh - 76px);overflow:auto;color:#e8ece9;background:linear-gradient(150deg,#17242c,#091219 76%);border:1px solid #bca27088;border-radius:8px;box-shadow:0 22px 70px #000b;font:13px/1.5 Inter,system-ui,sans-serif}" +
    "#cv-desktop-panel[hidden]{display:none!important}#cv-desktop-panel *{box-sizing:border-box}" +
    "#cv-desktop-panel .cv-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:18px 18px 14px;border-bottom:1px solid #cfb47b44}" +
    "#cv-desktop-panel .cv-kicker{color:#d0b77e;font:800 9px ui-monospace,monospace;letter-spacing:.2em}" +
    "#cv-desktop-panel h2{margin:5px 0 0;color:#f4f0e5;font-size:21px;letter-spacing:-.04em}" +
    "#cv-desktop-panel .cv-close{border:1px solid #71818a66;background:#0c171e;color:#e8ece9;border-radius:4px;width:32px;height:32px;cursor:pointer;font-size:18px}" +
    "#cv-desktop-panel .cv-body{padding:14px 18px 18px;display:grid;gap:15px}" +
    "#cv-desktop-panel .cv-status{color:#a8bac0;font-size:11px}#cv-desktop-panel .cv-status[data-kind=error]{color:#ffb4a8}#cv-desktop-panel .cv-status[data-kind=success]{color:#b6d6b8}" +
    "#cv-desktop-panel section{padding:13px;border:1px solid #81929b30;border-radius:6px;background:#ffffff06}" +
    "#cv-desktop-panel h3{margin:0 0 11px;color:#d6bd8a;font:800 10px ui-monospace,monospace;letter-spacing:.14em}" +
    "#cv-desktop-panel label{display:grid;gap:5px;margin:0 0 10px;color:#aebbc0;font-size:11px}" +
    "#cv-desktop-panel input,#cv-desktop-panel select,#cv-desktop-panel textarea{width:100%;min-width:0;border:1px solid #66798588;border-radius:4px;padding:9px 10px;color:#f0f2ee;background:#081219;font:12px system-ui,sans-serif}" +
    "#cv-desktop-panel textarea{min-height:58px;resize:vertical}#cv-desktop-panel .cv-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}" +
    "#cv-desktop-panel .cv-check{display:flex;align-items:center;gap:8px}#cv-desktop-panel .cv-check input{width:auto}" +
    "#cv-desktop-panel .cv-action{border:1px solid #e4d0a3;border-radius:4px;padding:9px 12px;color:#11181d;background:linear-gradient(135deg,#e1cb9c,#bda06a);font:900 10px ui-monospace,monospace;letter-spacing:.1em;cursor:pointer}" +
    "#cv-desktop-panel .cv-record{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center;padding:9px 0;border-top:1px solid #8797a126}" +
    "#cv-desktop-panel .cv-record strong{display:block;color:#eef0e9;font-size:12px}#cv-desktop-panel .cv-record span{display:block;color:#9fb0b6;font-size:10px}" +
    "#cv-desktop-panel .cv-delete{border:1px solid #81929b55;border-radius:4px;padding:6px 8px;color:#d8e0de;background:#17252d;cursor:pointer;font-size:10px}" +
    "#cv-desktop-panel .cv-empty{color:#82949c;font-size:11px;padding:7px 0}" +
    "@media(max-width:560px){#cv-desktop-toggle{top:8px;right:8px}#cv-desktop-panel{top:50px;right:8px;width:calc(100vw - 16px);max-height:calc(100vh - 58px)}#cv-desktop-panel .cv-head,#cv-desktop-panel .cv-body{padding-left:12px;padding-right:12px}}";
  document.head.appendChild(style);

  const launcher = document.createElement("button");
  launcher.id = "cv-desktop-toggle";
  launcher.type = "button";
  launcher.textContent = "FLIGHT OPS HUB";
  launcher.setAttribute("aria-expanded", "false");

  const panel = document.createElement("aside");
  panel.id = "cv-desktop-panel";
  panel.hidden = true;
  panel.innerHTML =
    '<div class="cv-head"><div><div class="cv-kicker">SKYBOUND SYSTEMS / LOCAL DESKTOP SERVICES</div><h2>Flight Operations Hub</h2></div><button class="cv-close" id="cv-hub-close" type="button" aria-label="Close">×</button></div>' +
    '<div class="cv-body">' +
    '<div class="cv-status" id="cv-hub-status" role="status">Connecting to local services…</div>' +
    '<section><h3>PILOT PROFILE</h3><form id="cv-profile-form">' +
    '<label>Display name<input name="displayName" maxlength="48" autocomplete="nickname"></label>' +
    '<div class="cv-grid"><label>Home airport<input name="homeAirport" maxlength="12" placeholder="KIN"></label>' +
    '<label>Preferred aircraft<input name="preferredAircraft" maxlength="64" placeholder="Airbus A320"></label></div>' +
    '<button class="cv-action" type="submit">SAVE PROFILE</button></form></section>' +
    '<section><h3>DESKTOP PREFERENCES</h3><form id="cv-settings-form">' +
    '<div class="cv-grid"><label>Measurement units<select name="units"><option value="metric">Metric</option><option value="imperial">Imperial</option></select></label>' +
    '<label>Graphics preference<select name="graphicsPreset"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="ultra">Ultra</option></select></label></div>' +
    '<label class="cv-check"><input type="checkbox" name="autoSaveFlightLog"> Enable flight-log reminders</label>' +
    '<button class="cv-action" type="submit">SAVE PREFERENCES</button></form></section>' +
    '<section><h3>LOCAL FLIGHT LOG</h3><form id="cv-flight-form">' +
    '<label>Aircraft<input name="aircraft" required maxlength="64" placeholder="Airbus A320"></label>' +
    '<div class="cv-grid"><label>Departure<input name="origin" maxlength="12" placeholder="KIN"></label><label>Arrival<input name="destination" maxlength="12" placeholder="MBJ"></label></div>' +
    '<label>Flight duration (minutes)<input name="durationMinutes" type="number" min="1" max="1440" value="60" required></label>' +
    '<label>Notes<textarea name="notes" maxlength="500" placeholder="Optional flight notes"></textarea></label>' +
    '<button class="cv-action" type="submit">SAVE FLIGHT RECORD</button></form>' +
    '<div style="margin-top:14px"><h3>RECENT RECORDS</h3><div id="cv-flight-list" class="cv-empty">No flights recorded on this device yet.</div></div></section>' +
    '<div class="cv-status">Your desktop profile and flight records are stored locally on this device. They are not uploaded to a cloud account.</div>' +
    '</div>';

  document.body.appendChild(launcher);
  document.body.appendChild(panel);

  const byId = (id) => document.getElementById(id);
  const status = byId("cv-hub-status");

  function setStatus(message, kind) {
    status.textContent = message;
    status.dataset.kind = kind || "";
  }

  async function api(path, options) {
    const response = await fetch(path, {
      headers: { "Content-Type": "application/json" },
      ...(options || {})
    });
    const payload = response.status === 204 ? null : await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload && payload.error ? payload.error : "Local service request failed.");
    }
    return payload;
  }

  function setForm(formId, values) {
    const form = byId(formId);
    Object.keys(values).forEach((key) => {
      const control = form.elements.namedItem(key);
      if (!control) return;
      if (control.type === "checkbox") control.checked = Boolean(values[key]);
      else control.value = values[key] == null ? "" : values[key];
    });
  }

  function formObject(formId) {
    return Object.fromEntries(new FormData(byId(formId)).entries());
  }

  function renderFlights(flights) {
    const list = byId("cv-flight-list");
    list.replaceChildren();
    if (!flights.length) {
      list.className = "cv-empty";
      list.textContent = "No flights recorded on this device yet.";
      return;
    }

    list.className = "";
    flights.forEach((flight) => {
      const row = document.createElement("div");
      row.className = "cv-record";
      const description = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = flight.aircraft;
      const route = document.createElement("span");
      route.textContent = (flight.origin || "—") + " → " + (flight.destination || "—") +
        " · " + flight.durationMinutes + " min";
      const note = document.createElement("span");
      note.textContent = flight.notes || new Date(flight.loggedAt).toLocaleString();
      description.append(title, route, note);

      const remove = document.createElement("button");
      remove.className = "cv-delete";
      remove.type = "button";
      remove.textContent = "DELETE";
      remove.addEventListener("click", async () => {
        try {
          await api("/api/v1/flights/" + encodeURIComponent(flight.id), { method: "DELETE" });
          await refresh();
          setStatus("Flight record deleted.", "success");
        } catch (error) {
          setStatus(error.message, "error");
        }
      });
      row.append(description, remove);
      list.appendChild(row);
    });
  }

  async function refresh() {
    const result = await Promise.all([
      api("/api/v1/health"),
      api("/api/v1/profile"),
      api("/api/v1/settings"),
      api("/api/v1/flights?limit=8")
    ]);
    const health = result[0];
    const profile = result[1];
    const settings = result[2];
    const flights = result[3];
    setForm("cv-profile-form", profile);
    setForm("cv-settings-form", settings);
    renderFlights(flights);
    setStatus("LOCAL SERVICES ONLINE · " + health.platform.toUpperCase() +
      " · VERSION " + health.version + " · " + flights.length + " RECENT RECORDS", "success");
  }

  launcher.addEventListener("click", async () => {
    panel.hidden = !panel.hidden;
    launcher.setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) {
      try { await refresh(); }
      catch (error) { setStatus(error.message, "error"); }
    }
  });

  byId("cv-hub-close").addEventListener("click", () => {
    panel.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
  });

  byId("cv-profile-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      await api("/api/v1/profile", {
        method: "PUT",
        body: JSON.stringify(formObject("cv-profile-form"))
      });
      setStatus("Pilot profile saved on this device.", "success");
    } catch (error) {
      setStatus(error.message, "error");
    }
  });

  byId("cv-settings-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const values = formObject("cv-settings-form");
      values.autoSaveFlightLog = byId("cv-settings-form").elements.namedItem("autoSaveFlightLog").checked;
      await api("/api/v1/settings", { method: "PUT", body: JSON.stringify(values) });
      setStatus("Desktop preferences saved.", "success");
    } catch (error) {
      setStatus(error.message, "error");
    }
  });

  byId("cv-flight-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const values = formObject("cv-flight-form");
      values.durationMinutes = Number(values.durationMinutes);
      await api("/api/v1/flights", { method: "POST", body: JSON.stringify(values) });
      byId("cv-flight-form").reset();
      byId("cv-flight-form").elements.namedItem("durationMinutes").value = "60";
      await refresh();
      setStatus("Flight record saved to local storage.", "success");
    } catch (error) {
      setStatus(error.message, "error");
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) {
      panel.hidden = true;
      launcher.setAttribute("aria-expanded", "false");
    }
  });
})();