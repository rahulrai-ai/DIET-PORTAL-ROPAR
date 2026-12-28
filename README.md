# DIET Ropar District Teachers Portal

A live data visualization dashboard, consolidated teacher directory, and Google Sheets Admin portal built for the **District Rupnagar (Ropar) Teachers Training Cohort**.

## Features
- **Live Dashboard**: 5 KPI cards (**Total Teachers**, **Batches**, **Verified / In-Service**, **Schools**, **Showing**), interactive **Leaflet.js** geographical map of Ropar centres, and **Chart.js** visualizations across 3 training batches (`Batch 1`, `Batch 2`, `Batch 3`).
- **Consolidated Teachers Directory**: Automatically merges teachers serving multiple schools into a single educator record while listing all assigned schools (`2 Schools` badge), with Card/Table views, serial numbers (`S.No.`), and detailed profile modals.
- **Admin Portal**: PIN-protected access to connect the Google Apps Script Web App URL, view full records, update teacher statuses directly in Google Sheets, and import/export CSV.

## Setup (Google Apps Script)
1. Open your Google Sheet containing the teacher registration columns (`token`, `submitted_at`, ..., `id`).
2. Go to **Extensions → Apps Script** and paste the code from `appscript/Code.gs`.
3. Update `CONFIG.DATA_SHEET_NAME` if your sheet tab is not `Sheet1`, and set your Admin PIN using the **Ropar Portal Admin → Set Admin PIN** menu in Google Sheets.
4. Click **Deploy → New deployment → Web app** (`Execute as: Me`, `Who has access: Anyone`) and copy the `/exec` URL.
5. Open the portal, go to **ADMIN PORTAL**, enter your `/exec` URL and Admin PIN, and click **Unlock Admin**.
