/**
 * DIET Ropar District 103 Teachers Portal - Google Apps Script Backend
 * Designed for Master_103_Ropar_Teachers.xlsx (Tabs: "Teachers" and "Admin_Settings")
 *
 * Setup:
 * 1. Upload Master_103_Ropar_Teachers.xlsx to Google Drive and open with Google Sheets.
 * 2. Go to Extensions -> Apps Script, paste this entire file into Code.gs, and save.
 * 3. Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Copy the /exec Web App URL and enter it in the Portal's Admin Portal tab.
 */

const CONFIG = {
  TEACHERS_SHEET: 'Teachers',
  ADMIN_SHEET: 'Admin_Settings',
  DEFAULT_ADMIN_PIN: 'CHANGE_ME', // Overridden by Admin_Settings tab -> ADMIN_PIN
  PUBLIC_HIDDEN_FIELDS: [
    'mob_no', 'contact', 'aadhar', 'dob',
    'email', 'institute_email', 'institute_contact',
    'pdf_url', 'sign_url', 'whatsapp_link', 'google_form_link', 'admin_notes'
  ]
};

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Ropar Portal Admin')
    .addItem('Initialize Admin_Settings Tab', 'setupAdminSheet')
    .addItem('Set Admin PIN', 'promptSetAdminPin')
    .addToUi();
}

function setupAdminSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(CONFIG.ADMIN_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.ADMIN_SHEET);
    sheet.appendRow(['setting_key', 'setting_value', 'description']);
    sheet.getRange(1, 1, 1, 3).setFontWeight('bold');
    sheet.appendRow(['ADMIN_PIN', '12345678', 'PIN required to unlock Admin Portal']);
    sheet.appendRow(['PORTAL_TITLE', 'TEACHERS TRAINING IN ICT & DIGITAL INITIATIVES', 'Main header title']);
    sheet.appendRow(['TARGET_TEACHERS', '103', 'Target count shown on map badge']);
    sheet.appendRow(['PUBLIC_NOTICE', 'District Rupnagar (Ropar) • Capacity Building Programme', 'Header subtitle']);
  }
  return sheet;
}

function readAdminSettings_(ss) {
  const sheet = ss.getSheetByName(CONFIG.ADMIN_SHEET);
  const settings = {};
  if (!sheet) return settings;
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    const key = String(data[i][0] || '').trim();
    if (key) settings[key] = String(data[i][1] ?? '').trim();
  }
  return settings;
}

function getAdminPin_(ss) {
  const settings = readAdminSettings_(ss);
  if (settings.ADMIN_PIN) return settings.ADMIN_PIN;
  const props = PropertiesService.getScriptProperties();
  return props.getProperty('ADMIN_PIN') || CONFIG.DEFAULT_ADMIN_PIN;
}

function promptSetAdminPin() {
  const ui = SpreadsheetApp.getUi();
  const result = ui.prompt('Set Portal Admin PIN', 'Enter new Admin PIN:', ui.ButtonSet.OK_CANCEL);
  if (result.getSelectedButton() === ui.Button.OK) {
    const pin = result.getResponseText().trim();
    if (pin.length < 4) {
      ui.alert('PIN must be at least 4 characters.');
      return;
    }
    PropertiesService.getScriptProperties().setProperty('ADMIN_PIN', pin);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(CONFIG.ADMIN_SHEET);
    if (sheet) {
      const data = sheet.getDataRange().getValues();
      for (let i = 1; i < data.length; i++) {
        if (String(data[i][0]).trim() === 'ADMIN_PIN') {
          sheet.getRange(i + 1, 2).setValue(pin);
          break;
        }
      }
    }
    ui.alert('Admin PIN updated successfully.');
  }
}

function readSheetAsObjects_(sheet) {
  if (!sheet) return [];
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  const headers = data[0].map(h => String(h).trim());
  const rows = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (row.every(cell => cell === '' || cell === null || cell === undefined)) continue;
    const obj = { _rowNumber: i + 1 };
    for (let j = 0; j < headers.length; j++) {
      const key = headers[j];
      if (!key) continue;
      let val = row[j];
      if (val instanceof Date) {
        val = Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
      }
      obj[key] = val;
    }
    rows.push(obj);
  }
  return rows;
}

function sanitizeTeacher_(teacher) {
  const copy = Object.assign({}, teacher);
  CONFIG.PUBLIC_HIDDEN_FIELDS.forEach(field => {
    delete copy[field];
  });
  return copy;
}

function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    const action = params.action || 'public';
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const dataSheet = ss.getSheetByName(CONFIG.TEACHERS_SHEET) || ss.getSheets()[0];
    const teachersRaw = readSheetAsObjects_(dataSheet);

    const allSettings = readAdminSettings_(ss);
    const publicSettings = {
      PORTAL_TITLE: allSettings.PORTAL_TITLE || '',
      TARGET_TEACHERS: allSettings.TARGET_TEACHERS || '103',
      PUBLIC_NOTICE: allSettings.PUBLIC_NOTICE || ''
    };

    if (action === 'admin') {
      const pin = params.pin || '';
      if (pin !== getAdminPin_(ss)) {
        return jsonResponse_({ ok: false, error: 'Invalid Admin PIN' });
      }
      return jsonResponse_({
        ok: true,
        mode: 'admin',
        teachers: teachersRaw,
        settings: publicSettings,
        updatedAt: new Date().toISOString()
      });
    }

    return jsonResponse_({
      ok: true,
      mode: 'public',
      teachers: teachersRaw.map(sanitizeTeacher_),
      settings: publicSettings,
      updatedAt: new Date().toISOString()
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const pin = body.pin || '';
    if (pin !== getAdminPin_(ss)) {
      return jsonResponse_({ ok: false, error: 'Unauthorized: Invalid Admin PIN' });
    }

    const action = body.action;
    if (action === 'verifyPin') {
      return jsonResponse_({ ok: true, message: 'PIN verified' });
    }

    if (action === 'updateTeacher') {
      const sheet = ss.getSheetByName(CONFIG.TEACHERS_SHEET) || ss.getSheets()[0];
      const data = sheet.getDataRange().getValues();
      const headers = data[0].map(h => String(h).trim());
      const idCol = headers.indexOf('id');
      const tokenCol = headers.indexOf('old_token') >= 0 ? headers.indexOf('old_token') : headers.indexOf('token');

      let targetRow = -1;
      for (let i = 1; i < data.length; i++) {
        const rowId = idCol >= 0 ? String(data[i][idCol]) : '';
        const rowToken = tokenCol >= 0 ? String(data[i][tokenCol]) : '';
        if ((body.id && rowId === String(body.id)) || (body.token && rowToken === String(body.token))) {
          targetRow = i + 1;
          break;
        }
      }

      if (targetRow === -1) {
        return jsonResponse_({ ok: false, error: 'Teacher record not found' });
      }

      const updates = body.updates || {};
      Object.keys(updates).forEach(key => {
        const colIdx = headers.indexOf(key);
        if (colIdx >= 0) {
          sheet.getRange(targetRow, colIdx + 1).setValue(updates[key]);
        }
      });

      return jsonResponse_({ ok: true, message: 'Teacher updated', row: targetRow });
    }

    return jsonResponse_({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
