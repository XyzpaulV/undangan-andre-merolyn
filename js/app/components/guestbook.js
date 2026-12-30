const CONFIG_SHEET_URL = 'https://script.google.com/macros/s/AKfycbxWp3pZFY_9biCxAtpZkAge9VzIYc7XSlgYPSNGDhj7lESV0pRS_0tz84yWh-N6-JIy/exec';
const CALLBACK_TIMEOUT = 15000;
const POST_TIMEOUT = 20000;
const GET_RETRY_DELAYS = [800];
const PAGE_SIZE = 5;

export const guestbook = (() => {

    let comments = null;
    let status = null;
    let retry = null;
    let pagination = null;
    let form = null;
    let submitting = false;
    let allEntries = [];
    let currentPage = 1;

    const setStatus = (message, type = 'info') => {
        status.textContent = message;
        status.classList.toggle('text-danger', type === 'error');
        status.classList.toggle('text-success', type === 'success');
        status.classList.toggle('text-secondary', type === 'info');
        retry.classList.toggle('d-none', type !== 'error');
    };

    const getEndpoint = () => {
        if (!CONFIG_SHEET_URL || CONFIG_SHEET_URL.includes('PASTE_')) {
            throw new Error('URL Apps Script belum dikonfigurasi.');
        }

        const endpoint = new URL(CONFIG_SHEET_URL);
        if (endpoint.protocol !== 'https:' || endpoint.hostname !== 'script.google.com') {
            throw new Error('URL harus berupa URL Web App Google Apps Script HTTPS.');
        }

        return endpoint;
    };

    const requestEntries = () => new Promise((resolve, reject) => {
        let endpoint;
        try {
            endpoint = getEndpoint();
        } catch (error) {
            reject(error);
            return;
        }

        const callbackName = `undanganGuestbook${Date.now()}${Math.floor(Math.random() * 1000000)}`;
        const script = document.createElement('script');
        let timeoutId = null;

        const cleanup = () => {
            window.clearTimeout(timeoutId);
            delete window[callbackName];
            script.remove();
        };

        window[callbackName] = (response) => {
            cleanup();
            if (!response || response.ok !== true || !Array.isArray(response.data)) {
                const error = new Error(response?.error || 'Format daftar ucapan dari Apps Script tidak valid.');
                error.code = 'GET_INVALID_RESPONSE';
                error.request = 'GET JSONP';
                error.url = endpoint.toString();
                reject(error);
                return;
            }

            resolve(response.data);
        };

        script.onerror = () => {
            cleanup();
            const error = new Error(
                'GET JSONP gagal dimuat. Browser tidak menyediakan status HTTP untuk elemen script; periksa koneksi, pemblokir/CSP, dan akses Web App.'
            );
            error.code = 'GET_SCRIPT_LOAD_ERROR';
            error.request = 'GET JSONP';
            error.url = script.src;
            reject(error);
        };

        endpoint.searchParams.set('callback', callbackName);
        endpoint.searchParams.set('_', String(Date.now()));
        script.src = endpoint.toString();
        timeoutId = window.setTimeout(() => {
            cleanup();
            const error = new Error(`GET JSONP timeout setelah ${CALLBACK_TIMEOUT} ms.`);
            error.code = 'GET_TIMEOUT';
            error.request = 'GET JSONP';
            error.url = script.src;
            reject(error);
        }, CALLBACK_TIMEOUT);
        document.head.append(script);
    });

    const requestEntriesWithRetry = async (maxAttempts = GET_RETRY_DELAYS.length + 1) => {
        let lastError = null;

        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            try {
                return await requestEntries();
            } catch (error) {
                lastError = error;
                console.warn('[Guestbook] GET request failed', {
                    attempt: attempt + 1,
                    maxAttempts,
                    request: error.request || 'GET JSONP',
                    url: error.url || CONFIG_SHEET_URL,
                    code: error.code || 'GET_FAILED',
                    error: error.message,
                });

                if (attempt < maxAttempts - 1) {
                    await new Promise((resolve) => window.setTimeout(resolve, GET_RETRY_DELAYS[attempt] || 1200));
                }
            }
        }

        const error = new Error(`GET daftar ucapan gagal setelah ${maxAttempts} percobaan: ${lastError.message}`);
        error.code = lastError.code || 'GET_FAILED';
        error.request = 'GET JSONP';
        error.url = lastError.url || CONFIG_SHEET_URL;
        throw error;
    };

    const renderEntry = (entry) => {
        const card = document.createElement('article');
        card.className = 'bg-theme-auto shadow p-3 mx-0 mt-0 mb-3 rounded-4';

        const heading = document.createElement('div');
        heading.className = 'd-flex justify-content-between align-items-center';

        const name = document.createElement('strong');
        name.textContent = entry.nama;

        const timestamp = document.createElement('small');
        timestamp.className = 'text-secondary';
        timestamp.textContent = entry.timestamp;
        heading.append(name, timestamp);

        const divider = document.createElement('hr');
        divider.className = 'my-1';

        const attendance = document.createElement('p');
        attendance.className = 'text-secondary my-1';
        attendance.textContent = entry.kehadiran;

        const message = document.createElement('p');
        message.className = 'text-theme-auto my-1 mx-0 p-0';
        message.style.whiteSpace = 'pre-wrap';
        message.textContent = entry.pesan;

        card.append(heading, divider, attendance, message);

        return card;
    };

    const createPageButton = (label, page, isActive = false, disabled = false, ariaLabel = `Halaman ${page}`) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `btn btn-outline-primary btn-sm rounded-4${isActive ? ' active' : ''}`;
        button.textContent = label;
        button.dataset.page = String(page);
        button.disabled = disabled;
        button.setAttribute('aria-label', ariaLabel);
        if (isActive) {
            button.setAttribute('aria-current', 'page');
        }
        return button;
    };

    const renderPagination = (totalPages) => {
        pagination.replaceChildren();
        pagination.classList.toggle('d-none', totalPages <= 1);
        pagination.classList.toggle('d-flex', totalPages > 1);
        if (totalPages <= 1) {
            return;
        }

        pagination.append(createPageButton('Sebelumnya', currentPage - 1, false, currentPage === 1, 'Halaman sebelumnya'));

        let pages;
        if (totalPages <= 7) {
            pages = Array.from({ length: totalPages }, (_, index) => index + 1);
        } else {
            let start = Math.max(2, currentPage - 1);
            let end = Math.min(totalPages - 1, currentPage + 1);
            if (currentPage <= 3) {
                start = 2;
                end = 4;
            } else if (currentPage >= totalPages - 2) {
                start = totalPages - 3;
                end = totalPages - 1;
            }

            pages = [1];
            if (start > 2) {
                pages.push('...');
            }
            for (let page = start; page <= end; page++) {
                pages.push(page);
            }
            if (end < totalPages - 1) {
                pages.push('...');
            }
            pages.push(totalPages);
        }

        pages.forEach((page) => {
            if (page === '...') {
                const ellipsis = document.createElement('span');
                ellipsis.className = 'px-1 text-secondary';
                ellipsis.textContent = '...';
                pagination.append(ellipsis);
                return;
            }

            pagination.append(createPageButton(String(page), page, page === currentPage));
        });

        pagination.append(createPageButton('Berikutnya', currentPage + 1, false, currentPage === totalPages, 'Halaman berikutnya'));
    };

    const renderCurrentPage = () => {
        const totalPages = Math.ceil(allEntries.length / PAGE_SIZE);
        const start = (currentPage - 1) * PAGE_SIZE;
        comments.replaceChildren();
        allEntries.slice(start, start + PAGE_SIZE).forEach((entry) => comments.append(renderEntry(entry)));
        renderPagination(totalPages);
    };

    const renderEntries = (entries, page = currentPage) => {
        allEntries = entries;
        const totalPages = Math.ceil(allEntries.length / PAGE_SIZE);
        currentPage = Math.min(Math.max(1, page), Math.max(1, totalPages));
        renderCurrentPage();
    };

    const changePage = (event) => {
        const button = event.target.closest('button[data-page]');
        if (!button || button.disabled) {
            return;
        }

        const page = Number(button.dataset.page);
        if (!Number.isInteger(page) || page < 1 || page === currentPage) {
            return;
        }

        currentPage = page;
        renderCurrentPage();
        comments.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    const normalizeText = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

    const normalizePresence = (value) => {
        const normalized = normalizeText(value);
        if (normalized === '1') {
            return 'datang';
        }
        if (normalized === '2') {
            return 'berhalangan';
        }
        return normalized;
    };

    const compareEntry = (received, submitted) => ({
        nama: normalizeText(received.nama) === normalizeText(submitted.nama),
        kehadiran: normalizePresence(received.kehadiran) === normalizePresence(submitted.kehadiran),
        pesan: normalizeText(received.pesan) === normalizeText(submitted.pesan),
    });

    const matchesEntry = (left, right) => {
        const fields = compareEntry(left, right);
        return fields.nama && fields.kehadiran && fields.pesan;
    };

    const verifySubmittedEntry = async (entry, previousCount) => {
        let lastError = null;

        await new Promise((resolve) => window.setTimeout(resolve, 800));

        for (let attempt = 0; attempt < 3; attempt++) {
            if (attempt > 0) {
                await new Promise((resolve) => window.setTimeout(resolve, 1000));
            }

            try {
                const entries = await requestEntries();
                const comparisons = entries.map((received, index) => ({
                    index,
                    received,
                    fields: compareEntry(received, entry),
                }));
                console.warn('[Guestbook] POST verification comparison', {
                    attempt: attempt + 1,
                    submitted: entry,
                    comparisons,
                });

                if (comparisons.filter(({ fields }) => fields.nama && fields.kehadiran && fields.pesan).length > previousCount) {
                    return entries;
                }
            } catch (error) {
                lastError = error;
            }
        }

        if (lastError) {
            throw new Error(`POST tidak terkonfirmasi dan verifikasi daftar gagal: ${lastError.message}`);
        }

        return null;
    };

    const load = async () => {
        setStatus('Memuat ucapan...');

        try {
            const entries = await requestEntriesWithRetry();
            renderEntries(entries);
            setStatus(entries.length ? '' : 'Belum ada ucapan.');
        } catch (error) {
            console.error('Guestbook load failed:', error);
            setStatus(error.message || 'Daftar ucapan gagal dimuat.', 'error');
        }
    };

    const postRequest = (fields) => new Promise((resolve, reject) => {
        let endpoint;
        try {
            endpoint = getEndpoint();
        } catch (error) {
            reject(error);
            return;
        }

        const requestId = `guestbook${Date.now()}${Math.floor(Math.random() * 1000000000)}`;
        const targetName = `guestbookResponse${requestId}`;
        const frame = document.createElement('iframe');
        frame.name = targetName;
        frame.title = 'Guestbook submission response';
        frame.hidden = true;

        const postForm = document.createElement('form');
        postForm.method = 'POST';
        postForm.action = endpoint.toString();
        postForm.target = targetName;
        postForm.acceptCharset = 'UTF-8';
        postForm.enctype = 'application/x-www-form-urlencoded';
        postForm.hidden = true;

        const requestFields = {
            ...fields,
            requestId,
            transport: 'iframe',
        };

        Object.entries(requestFields).forEach(([key, value]) => {
            const input = document.createElement('input');
            input.type = 'hidden';
            input.name = key;
            input.value = value;
            postForm.append(input);
        });

        let timeoutId = null;
        /** @type {(event: MessageEvent) => void} */
        let onMessage = () => {};

        const cleanup = () => {
            window.clearTimeout(timeoutId);
            window.removeEventListener('message', onMessage);
            postForm.remove();
            frame.remove();
        };

        onMessage = (event) => {
            if (event.source !== frame.contentWindow || event.data?.requestId !== requestId) {
                return;
            }

            cleanup();
            if (event.data.ok !== true || !event.data.data) {
                const error = new Error(`POST Apps Script ditolak: ${event.data.error || 'Ucapan gagal disimpan.'}`);
                error.code = 'POST_REJECTED';
                error.request = 'POST iframe';
                error.url = endpoint.toString();
                reject(error);
                return;
            }

            resolve(event.data.data);
        };

        window.addEventListener('message', onMessage);
        timeoutId = window.setTimeout(() => {
            cleanup();
            const error = new Error(
                `POST iframe tidak memberi konfirmasi setelah ${POST_TIMEOUT} ms; data mungkin sudah tersimpan.`
            );
            error.code = 'POST_CONFIRMATION_TIMEOUT';
            error.request = 'POST iframe';
            error.url = endpoint.toString();
            reject(error);
        }, POST_TIMEOUT);
        document.body.append(frame, postForm);
        postForm.submit();
    });

    const send = async (event) => {
        event.preventDefault();
        if (submitting || !form.reportValidity()) {
            return;
        }

        const name = document.getElementById('form-name');
        const presence = document.getElementById('form-presence');
        const message = document.getElementById('form-comment');
        const honeypot = document.getElementById('form-website');

        if (presence.value !== '1' && presence.value !== '2') {
            setStatus('Silakan pilih kehadiran.', 'error');
            return;
        }

        submitting = true;
        const button = form.querySelector('[type="submit"]');
        button.disabled = true;
        setStatus('Memeriksa daftar ucapan...');

        try {
            const entry = {
                nama: name.value.trim(),
                kehadiran: presence.value,
                pesan: message.value.trim(),
            };
            let previousCount = 0;
            let hasBaseline = false;
            try {
                const beforePost = await requestEntriesWithRetry();
                renderEntries(beforePost);
                previousCount = beforePost.filter((item) => matchesEntry(item, entry)).length;
                hasBaseline = true;
            } catch (error) {
                console.warn('[Guestbook] GET before POST failed; continuing with text submission', error);
            }

            setStatus('Mengirim ucapan...');
            let savedEntry;
            let verifiedEntries = null;

            try {
                savedEntry = await postRequest({ ...entry, website: honeypot.value });
            } catch (error) {
                if (error.code !== 'POST_CONFIRMATION_TIMEOUT') {
                    throw error;
                }

                if (!hasBaseline) {
                    const unconfirmed = new Error(
                        'POST tidak terkonfirmasi dan GET sebelum kirim gagal. Ucapan mungkin tersimpan; muat ulang daftar sebelum mencoba mengirim ulang.'
                    );
                    unconfirmed.code = 'POST_UNCONFIRMED';
                    unconfirmed.request = 'POST iframe + GET JSONP';
                    unconfirmed.url = error.url;
                    throw unconfirmed;
                }

                verifiedEntries = await verifySubmittedEntry(entry, previousCount);
                if (!verifiedEntries) {
                    throw error;
                }
            }

            if (verifiedEntries) {
                renderEntries(verifiedEntries, 1);
            } else {
                renderEntries([savedEntry, ...allEntries], 1);
            }

            form.reset();
            setStatus('Ucapan berhasil dikirim.', 'success');
            if (!verifiedEntries) {
                requestEntriesWithRetry()
                    .then(renderEntries)
                    .catch((error) => {
                        console.warn('[Guestbook] POST confirmed; list refresh failed, preserving success status', error);
                    });
            }
        } catch (error) {
            console.error('Guestbook submit failed:', error);
            setStatus(error.message || 'Ucapan gagal dikirim.', 'error');
        } finally {
            submitting = false;
            button.disabled = false;
        }
    };

    const init = () => {
        comments = document.getElementById('comments');
        status = document.getElementById('comment-status');
        retry = document.getElementById('comment-retry');
        pagination = document.getElementById('comment-pagination');
        form = document.getElementById('guestbook-form');

        form.addEventListener('submit', send);
        retry.addEventListener('click', load);
        pagination.addEventListener('click', changePage);
    };

    return {
        init,
        load,
        send,
    };
})();
