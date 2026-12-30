const SHEET_NAME = 'ucapan';
const HEADERS = ['timestamp', 'nama', 'kehadiran', 'pesan'];
const MAX_NAME_LENGTH = 50;
const MAX_MESSAGE_LENGTH = 1000;

function doGet(e) {
    const callback = String(e && e.parameter && e.parameter.callback || '');

    try {
        const sheet = getSheet_();
        const lastRow = sheet.getLastRow();
        const rows = lastRow < 2
            ? []
            : sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();

        const entries = rows.map(function (row) {
            return {
                timestamp: row[0] instanceof Date
                    ? Utilities.formatDate(row[0], Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss')
                    : String(row[0] || ''),
                nama: String(row[1] || ''),
                kehadiran: String(row[2] || ''),
                pesan: String(row[3] || ''),
            };
        }).reverse();

        return output_({ ok: true, data: entries }, callback);
    } catch (error) {
        return output_({ ok: false, error: error.message || 'Gagal membaca ucapan.' }, callback);
    }
}

function doPost(e) {
    const params = e && e.parameter || {};
    const requestId = String(params.requestId || '');
    let result;

    try {
        if (String(params.website || '').trim()) {
            throw new Error('Permintaan tidak valid.');
        }

        const nama = validateText_(params.nama, 'Nama', 2, MAX_NAME_LENGTH);
        const pesan = validateText_(params.pesan, 'Pesan', 1, MAX_MESSAGE_LENGTH);
        const kehadiran = String(params.kehadiran || '');
        if (kehadiran !== '1' && kehadiran !== '2') {
            throw new Error('Silakan pilih kehadiran.');
        }

        const attendance = kehadiran === '1' ? 'Datang' : 'Berhalangan';
        const timestamp = new Date();
        const entry = {
            timestamp: Utilities.formatDate(timestamp, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss'),
            nama: nama,
            kehadiran: attendance,
            pesan: pesan,
        };

        const lock = LockService.getScriptLock();
        lock.waitLock(10000);
        try {
            getSheet_().appendRow([
                timestamp,
                safeCellText_(nama),
                attendance,
                safeCellText_(pesan),
            ]);
        } finally {
            lock.releaseLock();
        }

        result = { ok: true, requestId: requestId, data: entry };
    } catch (error) {
        result = {
            ok: false,
            requestId: requestId,
            error: error.message || 'Ucapan gagal disimpan.',
        };
    }

    return params.transport === 'iframe' ? iframeOutput_(result) : jsonOutput_(result);
}

function getSheet_() {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    if (!spreadsheet) {
        throw new Error('Apps Script harus terhubung ke Google Sheets.');
    }

    let sheet = spreadsheet.getSheetByName(SHEET_NAME);
    if (!sheet) {
        sheet = spreadsheet.insertSheet(SHEET_NAME);
    }

    if (sheet.getLastRow() === 0) {
        sheet.appendRow(HEADERS);
    }

    return sheet;
}

function validateText_(value, label, minLength, maxLength) {
    const text = String(value || '').trim();
    if (text.length < minLength || text.length > maxLength) {
        throw new Error(label + ' harus berisi ' + minLength + ' sampai ' + maxLength + ' karakter.');
    }

    return text;
}

function safeCellText_(value) {
    return /^[=+\-@]/.test(value) ? "'" + value : value;
}

function output_(data, callback) {
    if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(callback)) {
        const jsonp = JSON.stringify(data)
            .replace(/</g, '\\u003c')
            .replace(/\u2028/g, '\\u2028')
            .replace(/\u2029/g, '\\u2029');
        return ContentService.createTextOutput(callback + '(' + jsonp + ');')
            .setMimeType(ContentService.MimeType.JAVASCRIPT);
    }

    return jsonOutput_(data);
}

function jsonOutput_(data) {
    return ContentService.createTextOutput(JSON.stringify(data))
        .setMimeType(ContentService.MimeType.JSON);
}

function iframeOutput_(data) {
    const payload = JSON.stringify(data)
        .replace(/</g, '\\u003c')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
    const html = '<!doctype html><html><head><meta charset="utf-8"></head><body><script>' +
        'window.parent.postMessage(' + payload + ', "*");' +
        '</script></body></html>';

    return HtmlService.createHtmlOutput(html)
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
