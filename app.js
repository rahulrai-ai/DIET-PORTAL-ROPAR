(() => {
  'use strict';

  // Optional: Paste your deployed Google Apps Script Web App URL (/exec) below
  // so the portal connects automatically for all visitors without manual setup.
  const DEFAULT_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzR4Le8tlEEj8R9HEUakk6_ciYl-zdD1RV9A7S1dNbWuYtbqBfqr-jzR8Bzl__UEgOv/exec';

  const STORAGE_KEYS = {
    SCRIPT_URL: 'ropar_portal_apps_script_url'
  };

  const state = {
    scriptUrl: DEFAULT_APPS_SCRIPT_URL || (typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEYS.SCRIPT_URL) : '') || '',
    adminPin: '',
    isAdmin: false,
    teachers: [],
    viewMode: 'cards',
    map: null,
    mapLayer: null,
    charts: {}
  };

  // Coordinates across Rupnagar (Ropar) District blocks, towns & villages
  const LOCATION_COORDS = [
    // Nangal / Bhakra / Kiratpur / Anandpur Sahib Belt (North Ropar)
    { block: 'Nangal', keys: ['nangal', 'shivalik', 'kotla power'], lat: 31.3831, lng: 76.3748 },
    { block: 'Nangal', keys: ['bhabhaur', 'bhallan', 'bassowal', 'dher', 'dubeta'], lat: 31.3280, lng: 76.3950 },
    { block: 'Anandpur Sahib', keys: ['nangran', 'kalitran', 'mehandli', 'manakpur', 'samlah', 'sukhsal'], lat: 31.2850, lng: 76.4350 },
    { block: 'Anandpur Sahib', keys: ['anandpur', 'agampur', 'lodhipur', 'jhinjri', 'jindbari', 'thaluh', 'kulgran', 'dasgrain', 'darauli', 'ghambirpur', 'rampur jhajer'], lat: 31.2356, lng: 76.4988 },
    { block: 'Kiratpur Sahib', keys: ['kiratpur', 'kangar', 'bhangal', 'khera kalmot', 'bhalian'], lat: 31.1846, lng: 76.5716 },
    // Nurpur Bedi Belt (West-Central Ropar)
    { block: 'Nurpur Bedi', keys: ['nurpur', 'abiana', 'bajrur', 'barwa', 'khad bathlore', 'bhauwal', 'chanauli', 'dhamana', 'garh bagga', 'jhaj', 'kalwan', 'kartarpur', 'mukari', 'takhatgarh', 'thana', 'tibba tapprian', 'chak karman', 'ghahi majra'], lat: 31.1584, lng: 76.3821 },
    // Ghanauli / Bharatgarh / North-East Rupnagar
    { block: 'Ghanauli', keys: ['ghanauli', 'ghanaula', 'sainfalpur', 'purkhali', 'kotla nihang', 'laudi majra', 'malikpur', 'mianpur', 'naggal sirsa', 'singh', 'pirthipur', 'saskaur'], lat: 31.0450, lng: 76.5750 },
    // Bela / Chamkaur Sahib Belt (South-West Ropar)
    { block: 'Bela', keys: ['bela', 'chandpur bela', 'balamgarh', 'mandwara', 'behrampur', 'jhallian', 'chotti jhallian', 'chhota phool', 'balewal', 'attari', 'alowal'], lat: 31.0150, lng: 76.4250 },
    { block: 'Chamkaur Sahib', keys: ['chamkaur', 'hafizabad', 'barsalpur', 'bassi gujjran', 'bazidpur', 'kotla sarmukh', 'haripur', 'raipur', 'fasse', 'sandhuan', 'dalla', 'jindanpur', 'bhaku majra'], lat: 30.8926, lng: 76.4105 },
    // Morinda Belt (South Ropar)
    { block: 'Morinda', keys: ['morinda', 'marauli', 'boor majra', 'chatamali', 'dhanauri', 'dhangrali', 'dumna', 'kalaran', 'lutheri', 'rattangarh', 'tajpur', 'salempur', 'manku majra', 'kheri salabatpur', 'kishanpura', 'dugri', 'gardlay', 'goslan'], lat: 30.7908, lng: 76.4982 },
    // Rupnagar City & Surroundings
    { block: 'Rupnagar', keys: ['ropar', 'rupnagar', 'roopnagar', 'boys ropar', 'ropar girls', 'nielit', 'diet'], lat: 30.9664, lng: 76.5331 }
  ];

  // --- Helpers ---
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.add('hidden'), 3500);
  }

  function initials(name) {
    return String(name || 'T')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(p => p[0].toUpperCase())
      .join('');
  }

  function normalizePhotoUrl(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    const m = raw.match(/(?:drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=)|docs\.google\.com\/uc\?id=)([a-zA-Z0-9_-]+)/);
    return m ? `https://lh3.googleusercontent.com/d/${m[1]}` : raw;
  }

  function splitSchools(val) {
    return String(val || '')
      .split(/\s*[;|•]\s*|\s+\/\s+/)
      .map(s => s.trim())
      .filter(Boolean);
  }

  /**
   * Normalizes all rows (keeping all 103 school entries: 36 + 34 + 33).
   */
  function consolidateTeachers(rawList) {
    const perBatch = Math.max(1, Math.ceil(rawList.length / 3));
    return rawList.map((origRow, idx) => {
      const row = Object.assign({}, origRow, {
        organisation: origRow.organisation || origRow.school_name || '',
        contact: origRow.contact || origRow.mob_no || '',
        token: origRow.token || origRow.old_token || '',
        status: origRow.status || 'In-service',
        track: origRow.track || (origRow.day1_status ? `Day 1: ${origRow.day1_status}` : 'ICT Training')
      });
      row.organisations = splitSchools(row.organisation);
      const raw = String(row.batch_index || '').trim();
      if (/^[123]$/.test(raw)) {
        row.batch_index = `Batch ${raw}`;
      } else if (/\b([123])\b/.test(raw)) {
        const m = raw.match(/\b([123])\b/);
        row.batch_index = `Batch ${m[1]}`;
      } else {
        const bNum = Math.min(3, Math.floor(idx / perBatch) + 1);
        row.batch_index = `Batch ${bNum}`;
      }
      return row;
    });
  }

  // --- Live Data Loading (Google Apps Script) ---
  async function loadData() {
    const pill = $('#connectionPill');
    const banner = $('#syncErrorBanner');
    banner.classList.add('hidden');
    banner.textContent = '';

    if (!state.scriptUrl) {
      state.teachers = [];
      if (pill) { pill.textContent = 'Not Connected'; pill.className = 'status-pill demo'; }
      renderAll();
      return;
    }

    if (!state.scriptUrl.includes('/exec')) {
      const msg = 'Invalid URL: Use the deployed Web App URL ending in /exec (not /dev or /edit).';
      showToast(msg);
      banner.textContent = msg;
      banner.classList.remove('hidden');
      if (pill) { pill.textContent = 'Invalid URL'; pill.className = 'status-pill demo'; }
      renderAll();
      return;
    }

    try {
      if (pill) pill.textContent = 'Syncing...';
      const action = state.isAdmin ? `admin&pin=${encodeURIComponent(state.adminPin)}` : 'public';
      const res = await fetch(`${state.scriptUrl}?action=${action}`, { redirect: 'follow' });
      const text = await res.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error('Apps Script returned HTML instead of JSON. In Apps Script, set Deploy -> Who has access to "Anyone".');
      }
      if (!json.ok) throw new Error(json.error || 'Failed to load from Google Sheet');

      state.teachers = consolidateTeachers(json.teachers || []);
      if (json.settings) {
        applyCustomSettings(json.settings);
      }
      if (typeof localStorage !== 'undefined') {
        const localCustom = localStorage.getItem('ropar_portal_custom_settings');
        if (localCustom) {
          try { applyCustomSettings(JSON.parse(localCustom)); } catch {}
        }
      }
      if (pill) { pill.textContent = 'Live Google Sheet'; pill.className = 'status-pill live'; }
      renderAll();
    } catch (err) {
      const msg = err.message === 'Failed to fetch'
        ? 'Failed to fetch: In Google Apps Script, deploy as Web App with "Execute as: Me" and "Who has access: Anyone", and use the /exec URL.'
        : 'Sheet sync error: ' + err.message;
      showToast(msg);
      banner.textContent = msg;
      banner.classList.remove('hidden');
      if (pill) { pill.textContent = 'Sync Error'; pill.className = 'status-pill demo'; }
      renderAll();
    }
  }

  function applyCustomSettings(settings) {
    if (!settings) return;
    if (settings.PORTAL_TITLE && $('.inst-title-center h1')) {
      $('.inst-title-center h1').textContent = settings.PORTAL_TITLE;
    }
    if (settings.PUBLIC_NOTICE && $('.inst-sub')) {
      $('.inst-sub').textContent = settings.PUBLIC_NOTICE;
    }
    if (settings.TARGET_TEACHERS && $('.stat-pill-dark .stat-val')) {
      $('.stat-pill-dark .stat-val').textContent = settings.TARGET_TEACHERS;
    }
  }

  function syncCustomizationInputs() {
    if ($('#customTitleInput')) $('#customTitleInput').value = $('.inst-title-center h1')?.textContent.trim() || '';
    if ($('#customNoticeInput')) $('#customNoticeInput').value = $('.inst-sub')?.textContent.trim() || '';
    if ($('#customTargetInput')) $('#customTargetInput').value = $('.stat-pill-dark .stat-val')?.textContent.trim() || '103';
  }
  function renderAll() {
    renderKPIs();
    populateDirectoryFilters();
    renderDirectory();
    renderInsights();
    if (state.isAdmin) renderAdminTable();
  }

  function renderKPIs() {
    const total = state.teachers.length;
    const verified = state.teachers.filter(t => /verified|approved|active|completed|in-service/i.test(t.status || '')).length;
    const orgSet = new Set();
    state.teachers.forEach(t => {
      const list = Array.isArray(t.organisations) && t.organisations.length ? t.organisations : splitSchools(t.organisation);
      list.forEach(s => orgSet.add(s.toLowerCase()));
    });
    const orgs = orgSet.size;
    const batches = new Set(state.teachers.map(t => String(t.batch_index || '').trim()).filter(Boolean)).size;
    $('#kpiTotal').textContent = total;
    $('#kpiVerified').textContent = verified;
    $('#kpiOrgs').textContent = orgs;
    $('#kpiBatches').textContent = batches;
  }

  function populateDirectoryFilters() {
    const fillSelect = (id, key, label) => {
      const sel = $(id);
      const prev = sel.value;
      const vals = Array.from(new Set(state.teachers.map(t => String(t[key] || '').trim()).filter(Boolean))).sort();
      sel.innerHTML = `<option value="">${label}</option>` +
        vals.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');
      if (vals.includes(prev)) sel.value = prev;
    };

    fillSelect('#filterTrack', 'track', 'All Tracks');
    fillSelect('#filterLevel', 'level', 'All Levels');
    fillSelect('#filterBatch', 'batch_index', 'All Batches');
    fillSelect('#filterStatus', 'status', 'All Statuses');
    fillSelect('#dashFilterBatch', 'batch_index', 'All Batches');
    fillSelect('#dashFilterTrack', 'track', 'All Tracks');

    const blockSel = $('#dashFilterBlock');
    if (blockSel) {
      const prevB = blockSel.value;
      const blocks = Array.from(new Set(state.teachers.map(t => resolveTeacherLocation(t).block))).sort();
      blockSel.innerHTML = '<option value="">All Blocks</option>' +
        blocks.map(b => `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join('');
      if (blocks.includes(prevB)) blockSel.value = prevB;
    }
  }

  function getFilteredTeachers() {
    const q = $('#searchInput').value.trim().toLowerCase();
    const track = $('#filterTrack').value;
    const level = $('#filterLevel').value;
    const batch = $('#filterBatch').value;
    const status = $('#filterStatus').value;

    return state.teachers.filter(t => {
      if (track && String(t.track || '') !== track) return false;
      if (level && String(t.level || '') !== level) return false;
      if (batch && String(t.batch_index || '') !== batch) return false;
      if (status && String(t.status || '') !== status) return false;
      if (!q) return true;
      const hay = [
        t.id, t.token, t.title, t.name, t.organisation, t.department,
        t.designation, t.email, t.resource_centre, t.highest_qual
      ].join(' ').toLowerCase();
      return hay.includes(q);
    });
  }

  function renderDirectory() {
    const list = getFilteredTeachers();
    $('#directoryCount').textContent = `Showing ${list.length} of ${state.teachers.length} teachers`;

    const cardsEl = $('#teachersCards');
    const tableWrap = $('#teachersTableWrap');

    if (!list.length) {
      cardsEl.classList.remove('hidden');
      tableWrap.classList.add('hidden');
      cardsEl.innerHTML = `<div class="card"><p class="muted">${
        state.scriptUrl
          ? 'No teachers match the current filters.'
          : 'Open the Admin Portal tab to connect your Google Sheet URL and load the 103 Ropar teachers.'
      }</p></div>`;
      window._currentFilteredTeachers = [];
      return;
    }

    if (state.viewMode === 'cards') {
      cardsEl.classList.remove('hidden');
      tableWrap.classList.add('hidden');
      cardsEl.innerHTML = list.map((t, idx) => {
        const isPending = /pending|draft/i.test(t.status || '');
        const photoSrc = normalizePhotoUrl(t.photo_url);
        const avatarHtml = photoSrc
          ? `<img src="${escapeHtml(photoSrc)}" alt="${escapeHtml(t.name)}" onerror="this.remove()" />`
          : escapeHtml(initials(t.name));
        return `
          <div class="teacher-card" data-teacher-idx="${idx}">
            <div class="teacher-top">
              <div class="avatar">${avatarHtml}</div>
              <div>
                <div class="teacher-name">${escapeHtml((t.title ? t.title + ' ' : '') + (t.name || 'Unnamed'))}</div>
                <div class="teacher-role">${escapeHtml([t.designation, t.department].filter(Boolean).join(' • ') || 'Educator')}</div>
              </div>
            </div>
            <div class="muted">${escapeHtml(t.organisation || 'Ropar District School')}</div>
            <div class="teacher-tags">
              ${(t.organisations && t.organisations.length > 1) ? `<span class="tag" style="background:#dbeafe;color:#1e40af;">${t.organisations.length} Schools</span>` : ''}
              ${t.highest_qual ? `<span class="tag">${escapeHtml(t.highest_qual)}</span>` : ''}
              ${t.batch_index ? `<span class="tag">${escapeHtml(t.batch_index)}</span>` : ''}
              <span class="badge-status ${isPending ? 'pending' : ''}">${escapeHtml(t.status || 'Active')}</span>
            </div>
          </div>
        `;
      }).join('');
    } else {
      cardsEl.classList.add('hidden');
      tableWrap.classList.remove('hidden');
      $('#teachersTableBody').innerHTML = list.map((t, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td><strong>${escapeHtml(t.id || t.token || '-')}</strong></td>
          <td>${escapeHtml((t.title ? t.title + ' ' : '') + (t.name || ''))}</td>
          <td>${escapeHtml([t.designation, t.department].filter(Boolean).join(' • '))}</td>
          <td>${escapeHtml(t.organisation || '')} ${(t.organisations && t.organisations.length > 1) ? `<span class="tag" style="background:#dbeafe;color:#1e40af;margin-left:4px;">${t.organisations.length} Schools</span>` : ''}</td>
          <td>${escapeHtml([t.track, t.level, t.batch_index].filter(Boolean).join(' / '))}</td>
          <td>${escapeHtml(t.resource_centre || '-')}</td>
          <td><span class="badge-status ${/pending/i.test(t.status || '') ? 'pending' : ''}">${escapeHtml(t.status || 'Active')}</span></td>
          <td><button class="btn btn-outline btn-sm" data-teacher-idx="${idx}">View</button></td>
        </tr>
      `).join('');
    }

    window._currentFilteredTeachers = list;
  }

  function openTeacherModal(teacher) {
    if (!teacher) return;
    const eduList = [1, 2, 3]
      .map(n => [teacher[`edu${n}_year`], teacher[`edu${n}_degree`], teacher[`edu${n}_university`]].filter(Boolean).join(' — '))
      .filter(Boolean);
    const expList = [1, 2, 3]
      .map(n => [teacher[`exp${n}_year`], teacher[`exp${n}_area`], teacher[`exp${n}_centre`]].filter(Boolean).join(' — '))
      .filter(Boolean);

    const modalPhoto = normalizePhotoUrl(teacher.photo_url);
    const locInfo = resolveTeacherLocation(teacher);
    const day1Info = [teacher.day1_date, teacher.day1_status].filter(Boolean).join(': ') || '-';
    const day2Info = [teacher.day2_date, teacher.day2_status].filter(Boolean).join(': ') || '-';

    $('#teacherModalBody').innerHTML = `
      <div class="teacher-top">
        <div class="avatar" style="width:64px;height:64px;font-size:1.2rem;">${modalPhoto ? `<img src="${escapeHtml(modalPhoto)}" alt="">` : escapeHtml(initials(teacher.name))}</div>
        <div>
          <h3 style="margin:0">${escapeHtml((teacher.title ? teacher.title + ' ' : '') + (teacher.name || ''))}</h3>
          <div class="muted">${escapeHtml([teacher.designation, teacher.department, teacher.organisation].filter(Boolean).join(' • '))}</div>
          ${teacher.highest_qual ? `<div style="margin-top:4px;"><span class="tag" style="background:#eff6ff;color:#1d4ed8;">${escapeHtml(teacher.highest_qual)}</span></div>` : ''}
        </div>
      </div>

      <div class="profile-section">
        <h4>Training Attendance &amp; Cohort</h4>
        <div class="kv-grid">
          <div><strong>ID / Sr. No.:</strong> ${escapeHtml(teacher.id || '-')} ${teacher.sr_no ? `(Sr. ${escapeHtml(teacher.sr_no)})` : ''}</div>
          <div><strong>Batch:</strong> ${escapeHtml(teacher.batch_index || '-')}</div>
          <div><strong>Day 1 Attendance:</strong> ${escapeHtml(day1Info)}</div>
          <div><strong>Day 2 Attendance:</strong> ${escapeHtml(day2Info)}</div>
          <div><strong>Status:</strong> ${escapeHtml(teacher.status || '-')}</div>
          <div><strong>Resource Centre:</strong> ${escapeHtml(teacher.resource_centre || '-')}</div>
          ${(teacher.course_start_date || teacher.course_end_date) ? `<div><strong>Course Dates:</strong> ${escapeHtml(teacher.course_start_date || '-')} to ${escapeHtml(teacher.course_end_date || '-')}</div>` : ''}
        </div>
      </div>

      <div class="profile-section">
        <h4>Academic &amp; School Profile</h4>
        <div class="kv-grid">
          <div><strong>School(s):</strong> ${escapeHtml((teacher.organisations && teacher.organisations.length ? teacher.organisations.join(', ') : teacher.organisation) || '-')}</div>
          <div><strong>Block:</strong> ${escapeHtml(locInfo.block)}</div>
          <div><strong>Highest Qualification:</strong> ${escapeHtml(teacher.highest_qual || '-')}</div>
          <div><strong>Designation / Dept:</strong> ${escapeHtml([teacher.designation, teacher.department].filter(Boolean).join(' • ') || '-')}</div>
          <div><strong>District / State:</strong> ${escapeHtml(teacher.district || 'Rupnagar')}, ${escapeHtml(teacher.native_state || 'Punjab')}</div>
          ${state.isAdmin ? `<div><strong>Email:</strong> ${escapeHtml(teacher.institute_email || teacher.email || '-')}</div>` : ''}
          ${state.isAdmin ? `<div><strong>Mobile:</strong> ${escapeHtml(teacher.mob_no || teacher.contact || '-')}</div>` : ''}
          ${teacher.institute_address ? `<div><strong>Institute Address:</strong> ${escapeHtml(teacher.institute_address)}</div>` : ''}
        </div>
      </div>

      ${eduList.length ? `
        <div class="profile-section">
          <h4>Education</h4>
          <ul>${eduList.map(e => `<li>${escapeHtml(e)}</li>`).join('')}</ul>
        </div>` : ''}

      ${expList.length ? `
        <div class="profile-section">
          <h4>Experience</h4>
          <ul>${expList.map(e => `<li>${escapeHtml(e)}</li>`).join('')}</ul>
        </div>` : ''}

      ${(teacher.prev_fsp || teacher.prev_fsp_details) ? `
        <div class="profile-section">
          <h4>Previous FSP</h4>
          <p class="muted">${escapeHtml(teacher.prev_fsp || '')} ${escapeHtml(teacher.prev_fsp_details || '')}</p>
        </div>` : ''}

      ${state.isAdmin ? `
        <div class="profile-section" style="display:flex;gap:10px;flex-wrap:wrap;">
          ${teacher.pdf_url ? `<a class="btn btn-primary btn-sm" href="${escapeHtml(teacher.pdf_url)}" target="_blank" rel="noopener">View PDF / Certificate</a>` : ''}
          ${teacher.sign_url ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(teacher.sign_url)}" target="_blank" rel="noopener">View Signature</a>` : ''}
          ${teacher.whatsapp_link ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(teacher.whatsapp_link)}" target="_blank" rel="noopener">WhatsApp Group</a>` : ''}
          ${teacher.google_form_link ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(teacher.google_form_link)}" target="_blank" rel="noopener">Submission Form</a>` : ''}
        </div>
        <div class="profile-section">
          <h4>Quick Admin Edit</h4>
          <form id="modalQuickEditForm" class="stack-form">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
              <select id="modalEditStatus" class="select">
                ${Array.from(new Set([teacher.status || '', 'In-service', 'Verified', 'Approved', 'Pending', 'Completed', 'Inactive'].filter(Boolean))).map(st =>
                  `<option value="${escapeHtml(st)}" ${(teacher.status || '') === st ? 'selected' : ''}>${escapeHtml(st)}</option>`
                ).join('')}
              </select>
              <select id="modalEditBatch" class="select">
                ${['Batch 1', 'Batch 2', 'Batch 3'].map(b =>
                  `<option value="${b}" ${(teacher.batch_index || '') === b ? 'selected' : ''}>${b}</option>`
                ).join('')}
              </select>
            </div>
            <input type="text" id="modalEditNotes" class="input" placeholder="Admin notes..." value="${escapeHtml(teacher.admin_notes || '')}" />
            <button type="submit" class="btn btn-primary btn-sm">Save Changes to Sheet</button>
          </form>
        </div>
      ` : `
        <div class="profile-section">
          <p class="muted" style="margin:0;">Certificate, contact details, and private links are visible only after Admin login.</p>
        </div>
      `}
    `;
    $('#teacherModal').classList.remove('hidden');

    const qForm = $('#modalQuickEditForm');
    if (qForm) {
      qForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const updates = {
          status: $('#modalEditStatus').value,
          batch_index: $('#modalEditBatch').value,
          admin_notes: $('#modalEditNotes').value.trim()
        };
        try {
          const res = await postToScript({
            pin: state.adminPin,
            action: 'updateTeacher',
            id: teacher.id || '',
            token: teacher.token || '',
            updates
          });
          if (!res.ok) throw new Error(res.error || 'Update failed');
          Object.assign(teacher, updates);
          renderAll();
          showToast('Saved to Google Sheet!');
          $('#teacherModal').classList.add('hidden');
        } catch (err) {
          showToast('Error: ' + err.message);
        }
      });
    }
  }

  function hashCode(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = ((h << 5) - h) + str.charCodeAt(i);
      h |= 0;
    }
    return Math.abs(h);
  }

  function resolveTeacherLocation(t) {
    const school = String(t.school_name || t.organisation || '').trim();
    const text = [school, t.institute_address, t.district, t.resource_centre]
      .filter(Boolean).join(' ').toLowerCase();

    for (const loc of LOCATION_COORDS) {
      if (loc.keys.some(k => text.includes(k))) {
        return { label: school || loc.block, block: loc.block, lat: loc.lat, lng: loc.lng };
      }
    }
    return { label: school || t.district || 'Rupnagar (Ropar)', block: 'Rupnagar', lat: 30.9664, lng: 76.5331 };
  }

  function destroyChart(id) {
    if (state.charts[id]) {
      state.charts[id].destroy();
      delete state.charts[id];
    }
  }

  function renderInsights() {
    const batchFilter = $('#dashFilterBatch')?.value || '';
    const blockFilter = $('#dashFilterBlock')?.value || '';
    const trackFilter = $('#dashFilterTrack')?.value || '';

    const data = state.teachers.filter(t => {
      if (batchFilter && String(t.batch_index || '') !== batchFilter) return false;
      if (blockFilter && resolveTeacherLocation(t).block !== blockFilter) return false;
      if (trackFilter && String(t.track || '') !== trackFilter) return false;
      return true;
    });

    if ($('#kpiShowing')) $('#kpiShowing').textContent = data.length;
    if ($('#mapAttendedVal')) $('#mapAttendedVal').textContent = data.length;
    if ($('#summarySyncText')) {
      $('#summarySyncText').textContent = state.teachers.length
        ? `${data.length} school entries shown across 3 batches. Live from Google Sheet.`
        : 'Connect your Google Sheet in Admin Portal to view live analytics.';
    }
    if ($('#summaryBatchPills')) {
      const b1 = data.filter(t => t.batch_index === 'Batch 1').length;
      const b2 = data.filter(t => t.batch_index === 'Batch 2').length;
      const b3 = data.filter(t => t.batch_index === 'Batch 3').length;
      $('#summaryBatchPills').innerHTML = data.length
        ? `<span class="batch-pill">Batch 1: ${b1}</span><span class="batch-pill">Batch 2: ${b2}</span><span class="batch-pill">Batch 3: ${b3}</span>`
        : '';
    }

    // 1. Geographical Map (Leaflet)
    if (typeof L !== 'undefined' && $('#roparMap')) {
      if (!state.map) {
        state.map = L.map('roparMap').setView([31.02, 76.50], 10);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 18
        }).addTo(state.map);
        state.mapLayer = L.layerGroup().addTo(state.map);
      }
      state.mapLayer.clearLayers();

      const groups = new Map();
      data.forEach(t => {
        const loc = resolveTeacherLocation(t);
        const key = loc.label.toUpperCase();
        if (!groups.has(key)) groups.set(key, { ...loc, total: 0, teachers: [], batches: new Set() });
        const g = groups.get(key);
        g.total++;
        if (t.name) g.teachers.push(t.name);
        if (t.batch_index) g.batches.add(t.batch_index);
      });

      const bounds = [];
      window._mapMarkersBySchool = {};
      const schoolNames = [];
      groups.forEach(g => {
        // Deterministic spread around block/village center so every attended school is visible
        const h = hashCode(g.label);
        const angle = (h % 360) * (Math.PI / 180);
        const dist = 0.006 + ((h % 17) * 0.0018);
        const lat = g.lat + Math.sin(angle) * dist;
        const lng = g.lng + Math.cos(angle) * dist;
        const radius = Math.min(18, Math.max(6, 5 + Math.sqrt(g.total) * 2.5));
        const marker = L.circleMarker([lat, lng], {
          radius,
          color: '#1e40af',
          weight: 2,
          fillColor: '#2563eb',
          fillOpacity: 0.72
        });
        marker.bindPopup(`
          <strong>${escapeHtml(g.label)}</strong><br/>
          Block: ${escapeHtml(g.block)}<br/>
          Faculty: ${escapeHtml(g.teachers.join(', ') || '-')}<br/>
          Batch: ${escapeHtml(Array.from(g.batches).join(', ') || '-')}<br/>
          <button type="button" class="btn btn-primary btn-sm" style="margin-top:6px;" onclick="window._filterDirectoryByCentre('${escapeHtml(g.label).replace(/'/g, "\\'")}')">View in Directory &rarr;</button>
        `);
        marker.addTo(state.mapLayer);
        window._mapMarkersBySchool[g.label] = { marker, lat, lng };
        schoolNames.push(g.label);
        bounds.push([lat, lng]);
      });

      const schoolSel = $('#mapSchoolSelect');
      if (schoolSel) {
        schoolSel.innerHTML = '<option value="">Locate a school on map...</option>' +
          schoolNames.sort().map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
      }

      $('#mapCountLabel').textContent = `${groups.size} attended school${groups.size === 1 ? '' : 's'} mapped across District Rupnagar`;
      if (bounds.length > 1) {
        state.map.fitBounds(bounds, { padding: [30, 30], maxZoom: 12 });
      }
      setTimeout(() => state.map && state.map.invalidateSize(), 60);
    }

    if (typeof Chart === 'undefined') return;

    // 2. Headcount by Batch / Resource Centre (Clean Blue Rounded Bar Chart)
    const batchCounts = {};
    data.forEach(t => {
      const b = String(t.batch_index || t.resource_centre || 'Unassigned').trim();
      batchCounts[b] = (batchCounts[b] || 0) + 1;
    });
    const batchLabels = Object.keys(batchCounts).sort();
    destroyChart('batch');
    state.charts.batch = new Chart($('#chartBatch'), {
      type: 'bar',
      data: {
        labels: batchLabels,
        datasets: [
          { label: 'Teachers', data: batchLabels.map(l => batchCounts[l]), backgroundColor: '#2563eb', borderRadius: 6, maxBarThickness: 36 }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false } },
          y: { beginAtZero: true, grid: { color: '#eef2f7' } }
        }
      }
    });

    // 3. Teachers by Track (Doughnut)
    const trackCounts = {};
    data.forEach(t => {
      const k = String(t.track || 'Unspecified').trim();
      trackCounts[k] = (trackCounts[k] || 0) + 1;
    });
    destroyChart('track');
    state.charts.track = new Chart($('#chartTrack'), {
      type: 'doughnut',
      data: {
        labels: Object.keys(trackCounts),
        datasets: [{
          data: Object.values(trackCounts),
          backgroundColor: ['#1d4ed8', '#0f766e', '#d97706', '#7c3aed', '#db2777', '#059669', '#0284c7']
        }]
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
    });

    // 4. Top Resource Centres (Horizontal Bar)
    const centreCounts = {};
    data.forEach(t => {
      const k = String(t.resource_centre || t.organisation || 'Unspecified').trim();
      centreCounts[k] = (centreCounts[k] || 0) + 1;
    });
    const topCentres = Object.entries(centreCounts).sort((a, b) => b[1] - a[1]).slice(0, 7);
    destroyChart('centre');
    state.charts.centre = new Chart($('#chartCentre'), {
      type: 'bar',
      data: {
        labels: topCentres.map(c => c[0].length > 26 ? c[0].slice(0, 24) + '…' : c[0]),
        datasets: [{ label: 'Teachers', data: topCentres.map(c => c[1]), backgroundColor: '#1d4ed8', borderRadius: 4 }]
      },
      options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
    });

    // 5. Timeline (Submissions / Course Start Date)
    const dateCounts = {};
    data.forEach(t => {
      const raw = String(t.submitted_at || t.course_start_date || '').slice(0, 10);
      if (raw) dateCounts[raw] = (dateCounts[raw] || 0) + 1;
    });
    const sortedDates = Object.keys(dateCounts).sort();
    destroyChart('timeline');
    state.charts.timeline = new Chart($('#chartTimeline'), {
      type: 'line',
      data: {
        labels: sortedDates.length ? sortedDates : ['No Dates'],
        datasets: [{
          label: 'Registrations',
          data: sortedDates.length ? sortedDates.map(d => dateCounts[d]) : [0],
          borderColor: '#0f766e',
          backgroundColor: 'rgba(15, 118, 110, 0.14)',
          fill: true,
          tension: 0.3
        }]
      },
      options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } }
    });
  }

  // --- Admin ---
  function renderAdminTable() {
    const q = $('#adminSearchInput').value.trim().toLowerCase();
    const list = state.teachers.filter(t => {
      if (!q) return true;
      return [t.id, t.token, t.name, t.contact, t.status, t.track].join(' ').toLowerCase().includes(q);
    });

    $('#adminTableBody').innerHTML = list.map((t, idx) => {
      const rowKey = t.id || t.token || '';
      return `
        <tr>
          <td>${idx + 1}</td>
          <td>${escapeHtml(rowKey)}</td>
          <td><strong>${escapeHtml(t.name || '')}</strong><br><span class="muted">${escapeHtml(t.organisation || '')}</span></td>
          <td>${escapeHtml(t.contact || '-')}</td>
          <td>${escapeHtml(t.aadhar || '-')}</td>
          <td>${escapeHtml([t.track, t.batch_index].filter(Boolean).join(' / '))}</td>
          <td>
            <select class="select admin-status-select" data-row-id="${escapeHtml(t.id || '')}" data-row-token="${escapeHtml(t.token || '')}">
              ${Array.from(new Set([t.status || '', 'In-service', 'Verified', 'Approved', 'Pending', 'Completed', 'Inactive'].filter(Boolean))).map(st =>
                `<option value="${escapeHtml(st)}" ${(t.status || '') === st ? 'selected' : ''}>${escapeHtml(st)}</option>`
              ).join('')}
            </select>
          </td>
          <td>
            <button class="btn btn-primary btn-sm admin-save-row" data-row-id="${escapeHtml(t.id || '')}" data-row-token="${escapeHtml(t.token || '')}">Save</button>
          </td>
        </tr>
      `;
    }).join('');
  }

  async function postToScript(payload) {
    if (!state.scriptUrl) {
      throw new Error('No Google Apps Script URL connected. Click "Connect Sheet" first.');
    }
    try {
      const res = await fetch(state.scriptUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      const text = await res.text();
      try {
        return JSON.parse(text);
      } catch {
        return { ok: false, error: 'Apps Script returned HTML instead of JSON. Set "Who has access" to "Anyone".' };
      }
    } catch (err) {
      if (err.message === 'Failed to fetch') {
        throw new Error('Failed to fetch: Check that Apps Script is deployed as Web App with "Who has access: Anyone" and URL ends in /exec.');
      }
      throw err;
    }
  }

  function parseDelimited(text) {
    const firstLine = text.split(/\r?\n/)[0] || '';
    const delimiter = firstLine.includes('\t') ? '\t' : ',';
    const rows = [];
    let cur = '';
    let inQuotes = false;
    let row = [];

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"') {
        if (inQuotes && text[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        row.push(cur.trim());
        cur = '';
      } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cur.trim());
        if (row.some(Boolean)) rows.push(row);
        row = [];
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.length || row.length) {
      row.push(cur.trim());
      if (row.some(Boolean)) rows.push(row);
    }

    if (rows.length < 2) return [];
    const headers = rows[0].map(h => h.trim());
    return rows.slice(1).map(r => {
      const obj = {};
      headers.forEach((h, idx) => {
        if (h) obj[h] = r[idx] || '';
      });
      return obj;
    });
  }

  // --- Event Listeners ---
  function bindEvents() {
    $$('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        $$('.nav-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const tab = btn.dataset.tab;
        $$('.tab-panel').forEach(p => p.classList.remove('active'));
        $(`#tab-${tab}`).classList.add('active');
        if (tab === 'analytics') {
          setTimeout(() => state.map && state.map.invalidateSize(), 60);
        }
      });
    });

    ['#dashFilterBatch', '#dashFilterBlock', '#dashFilterTrack'].forEach(sel => {
      $(sel)?.addEventListener('change', renderInsights);
    });
    $('#dashResetBtn').addEventListener('click', () => {
      $('#dashFilterBatch').value = '';
      if ($('#dashFilterBlock')) $('#dashFilterBlock').value = '';
      $('#dashFilterTrack').value = '';
      renderInsights();
    });
    $('#mapSchoolSelect')?.addEventListener('change', (e) => {
      const target = (window._mapMarkersBySchool || {})[e.target.value];
      if (target && state.map) {
        state.map.setView([target.lat, target.lng], 14, { animate: true });
        target.marker.openPopup();
      }
    });

    $$('[data-jump]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.jump;
        const nav = $(`.nav-btn[data-tab="${target}"]`);
        if (nav) nav.click();
      });
    });

    ['#searchInput', '#filterTrack', '#filterLevel', '#filterBatch', '#filterStatus'].forEach(sel => {
      $(sel).addEventListener('input', renderDirectory);
      $(sel).addEventListener('change', renderDirectory);
    });

    $('#resetFiltersBtn').addEventListener('click', () => {
      $('#searchInput').value = '';
      $('#filterTrack').value = '';
      $('#filterLevel').value = '';
      $('#filterBatch').value = '';
      $('#filterStatus').value = '';
      renderDirectory();
    });

    $('#viewCardsBtn').addEventListener('click', () => {
      state.viewMode = 'cards';
      $('#viewCardsBtn').className = 'btn btn-sm btn-primary';
      $('#viewTableBtn').className = 'btn btn-sm btn-outline';
      renderDirectory();
    });

    $('#viewTableBtn').addEventListener('click', () => {
      state.viewMode = 'table';
      $('#viewTableBtn').className = 'btn btn-sm btn-primary';
      $('#viewCardsBtn').className = 'btn btn-sm btn-outline';
      renderDirectory();
    });

    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-teacher-idx]');
      if (el) {
        const idx = Number(el.dataset.teacherIdx);
        openTeacherModal((window._currentFilteredTeachers || [])[idx]);
      }
      const closeTarget = e.target.dataset.close;
      if (closeTarget) $(`#${closeTarget}`).classList.add('hidden');
    });

    $('#openConnectBtn').addEventListener('click', () => {
      $('#appsScriptUrlInput').value = state.scriptUrl;
      $('#connectModal').classList.remove('hidden');
    });

    $('#connectForm').addEventListener('submit', (e) => {
      e.preventDefault();
      state.scriptUrl = $('#appsScriptUrlInput').value.trim();
      if (state.scriptUrl) {
        localStorage.setItem(STORAGE_KEYS.SCRIPT_URL, state.scriptUrl);
      } else {
        localStorage.removeItem(STORAGE_KEYS.SCRIPT_URL);
      }
      $('#connectModal').classList.add('hidden');
      loadData();
    });

    const isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
    if (isLocalHost && $('#pushGithubBtn')) {
      $('#pushGithubBtn').classList.remove('hidden');
      $('#pushGithubBtn').addEventListener('click', async () => {
        const btn = $('#pushGithubBtn');
        btn.disabled = true;
        btn.textContent = 'Pushing...';
        try {
          const res = await fetch('/api/git-push', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: 'Update portal via local Admin' })
          });
          const data = await res.json().catch(() => ({ ok: false, error: 'Start local_server.py (or start-portal.bat) for 1-click GitHub push.' }));
          if (!res.ok || !data.ok) throw new Error(data.error || 'Push failed');
          showToast('Pushed to GitHub!');
        } catch (err) {
          showToast('GitHub push error: ' + err.message);
        } finally {
          btn.disabled = false;
          btn.textContent = 'Push to GitHub';
        }
      });
    }

    $('#quickFetchForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const url = $('#quickSheetUrlInput').value.trim();
      state.scriptUrl = url;
      if (url) {
        localStorage.setItem(STORAGE_KEYS.SCRIPT_URL, url);
        if (isLocalHost && url.includes('/exec')) {
          fetch('/api/set-default-url', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url })
          }).catch(() => {});
        }
      } else {
        localStorage.removeItem(STORAGE_KEYS.SCRIPT_URL);
      }
      await loadData();
      if (state.teachers.length) showToast(`Fetched ${state.teachers.length} teachers from Google Sheet!`);
    });

    $('#adminLoginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pin = $('#adminPinInput').value.trim();
      const errEl = $('#adminLoginError');
      errEl.classList.add('hidden');

      if (state.scriptUrl) {
        try {
          const res = await postToScript({ pin, action: 'verifyPin' });
          if (!res.ok) throw new Error(res.error || 'Invalid PIN');
        } catch (err) {
          errEl.textContent = err.message;
          errEl.classList.remove('hidden');
          return;
        }
      } else if (pin !== '12345678') {
        errEl.textContent = 'Invalid 8-digit Admin PIN';
        errEl.classList.remove('hidden');
        return;
      }

      if ($('#quickSheetUrlInput')) {
        $('#quickSheetUrlInput').value = state.scriptUrl;
      }

      state.adminPin = pin;
      state.isAdmin = true;
      $('#adminLoginBox').classList.add('hidden');
      $('#adminWorkspace').classList.remove('hidden');
      await loadData();
      syncCustomizationInputs();
      showToast('Admin unlocked');
    });

    $('#customMenuForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const settings = {
        PORTAL_TITLE: $('#customTitleInput').value.trim(),
        PUBLIC_NOTICE: $('#customNoticeInput').value.trim(),
        TARGET_TEACHERS: $('#customTargetInput').value.trim() || '103'
      };
      applyCustomSettings(settings);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('ropar_portal_custom_settings', JSON.stringify(settings));
      }
      if (state.scriptUrl) {
        try {
          const res = await postToScript({ pin: state.adminPin, action: 'updateSettings', settings });
          if (res.ok) showToast('Customization saved to Google Sheet & applied live!');
          else showToast('Applied locally (Sheet update: ' + (res.error || 'skipped') + ')');
        } catch (err) {
          showToast('Applied locally: ' + err.message);
        }
      } else {
        showToast('Customization applied live!');
      }
    });

    $('#adminLogoutBtn').addEventListener('click', () => {
      state.isAdmin = false;
      state.adminPin = '';
      $('#adminWorkspace').classList.add('hidden');
      $('#adminLoginBox').classList.remove('hidden');
      loadData();
    });

    $('#adminSearchInput').addEventListener('input', renderAdminTable);

    $('#adminTableBody').addEventListener('click', async (e) => {
      const btn = e.target.closest('.admin-save-row');
      if (!btn) return;
      const id = btn.dataset.rowId;
      const token = btn.dataset.rowToken;
      const row = btn.closest('tr');
      const newStatus = row.querySelector('.admin-status-select').value;

      btn.disabled = true;
      btn.textContent = '...';
      try {
        const res = await postToScript({
          pin: state.adminPin,
          action: 'updateTeacher',
          id,
          token,
          updates: { status: newStatus }
        });
        if (!res.ok) throw new Error(res.error || 'Update failed');
        const target = state.teachers.find(t => (id && String(t.id) === id) || (token && String(t.token) === token));
        if (target) target.status = newStatus;
        renderAll();
        showToast('Teacher status updated in Google Sheet');
      } catch (err) {
        showToast('Error: ' + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Save';
      }
    });

    function handleFileUpload(e) {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || '');
        const records = file.name.endsWith('.json') ? JSON.parse(text) : parseDelimited(text);
        if (!records.length) return showToast('No valid rows found in file');
        state.teachers = consolidateTeachers(records);
        renderAll();
        showToast(`Loaded ${records.length} teacher records live!`);
      };
      reader.readAsText(file);
      e.target.value = '';
    }

    $('#importFileInput').addEventListener('change', handleFileUpload);
    $('#reuploadFileInput')?.addEventListener('change', handleFileUpload);

    $('#exportCsvBtn').addEventListener('click', () => {
      if (!state.teachers.length) return;
      const headers = Object.keys(state.teachers[0]).filter(k => !k.startsWith('_'));
      const csv = [
        headers.join(','),
        ...state.teachers.map(row =>
          headers.map(h => `"${String(row[h] ?? '').replace(/"/g, '""')}"`).join(',')
        )
      ].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'ropar_103_teachers_export.csv';
      a.click();
    });
  }

  window._filterDirectoryByCentre = (label) => {
    const dirBtn = document.querySelector('.nav-btn[data-tab="directory"]');
    if (dirBtn) dirBtn.click();
    if ($('#searchInput')) {
      $('#searchInput').value = label;
      renderDirectory();
    }
  };

  bindEvents();
  loadData();
})();
