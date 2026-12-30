import { image } from './image.js';
import { audio } from './audio.js';
import { progress } from './progress.js';
import { util } from '../../common/util.js';
import { bs } from '../../libs/bootstrap.js';
import { loader } from '../../libs/loader.js';
import { theme } from '../../common/theme.js';
import { lang } from '../../common/language.js';
import { storage } from '../../common/storage.js';
import { session } from '../../common/session.js';
import { offline } from '../../common/offline.js';
import { guestbook } from '../components/guestbook.js';
import * as confetti from '../../libs/confetti.js';
import { pool } from '../../connection/request.js';

export const guest = (() => {

    /**
     * @type {ReturnType<typeof storage>|null}
     */
    let information = null;

    /**
     * @type {ReturnType<typeof storage>|null}
     */
    let config = null;

    let booted = false;

    /**
     * @returns {void}
     */
    const countDownDate = () => {
        const time = document.body.getAttribute('data-time');
        if (!time) {
            return;
        }

        const count = (new Date(time.replace(' ', 'T'))).getTime();

        /**
         * @param {number} num 
         * @returns {string}
         */
        const pad = (num) => num < 10 ? `0${num}` : `${num}`;

        const day = document.getElementById('day');
        const hour = document.getElementById('hour');
        const minute = document.getElementById('minute');
        const second = document.getElementById('second');

        const updateCountdown = () => {
            const distance = Math.abs(count - Date.now());

            day.textContent = pad(Math.floor(distance / (1000 * 60 * 60 * 24)));
            hour.textContent = pad(Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)));
            minute.textContent = pad(Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60)));
            second.textContent = pad(Math.floor((distance % (1000 * 60)) / 1000));

            util.timeOut(updateCountdown, 1000 - (Date.now() % 1000));
        };

        util.timeOut(updateCountdown);
    };

    /**
     * @returns {void}
     */
    const showGuestName = () => {
        const params = new URLSearchParams(window.location.search);
        const normalizeName = (value) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 80).trim();
        const queryName = normalizeName(params.get('to')) || normalizeName(params.get('tamu'));
        const name = queryName || 'Tamu Undangan';
        document.querySelectorAll('[data-guest-name]').forEach((el) => {
            el.textContent = name;
        });

        const form = document.getElementById('form-name');
        if (form) {
            const savedName = information.get('name');
            form.value = savedName && String(savedName).trim()
                ? String(savedName)
                : queryName.slice(0, form.maxLength);
        }
    };

    /**
     * @returns {Promise<void>}
     */
    const slide = async () => {
        const interval = 6000;
        const slides = document.querySelectorAll('.slide-desktop');

        if (!slides || slides.length === 0) {
            return;
        }

        const desktopEl = document.getElementById('root')?.querySelector('.d-sm-block');
        if (!desktopEl) {
            return;
        }

        desktopEl.dispatchEvent(new Event('undangan.slide.stop'));

        if (window.getComputedStyle(desktopEl).display === 'none') {
            return;
        }

        if (slides.length === 1) {
            await util.changeOpacity(slides[0], true);
            return;
        }

        let index = 0;
        for (const [i, s] of slides.entries()) {
            if (i === index) {
                s.classList.add('slide-desktop-active');
                await util.changeOpacity(s, true);
                break;
            }
        }

        let run = true;
        const nextSlide = async () => {
            await util.changeOpacity(slides[index], false);
            slides[index].classList.remove('slide-desktop-active');

            index = (index + 1) % slides.length;

            if (run) {
                slides[index].classList.add('slide-desktop-active');
                await util.changeOpacity(slides[index], true);
            }

            return run;
        };

        desktopEl.addEventListener('undangan.slide.stop', () => {
            run = false;
        });

        const loop = async () => {
            if (await nextSlide()) {
                util.timeOut(loop, interval);
            }
        };

        util.timeOut(loop, interval);
    };

    /**
     * @param {HTMLButtonElement} button
     * @returns {void}
     */
    const open = (button) => {
        button.disabled = true;
        document.body.scrollIntoView({ behavior: 'instant' });
        document.getElementById('root').classList.remove('opacity-0');

        if (theme.isAutoMode()) {
            document.getElementById('button-theme').classList.remove('d-none');
        }

        slide();
        theme.spyTop();

        confetti.basicAnimation();
        util.timeOut(confetti.openAnimation, 1500);

        document.dispatchEvent(new Event('undangan.open'));
        util.changeOpacity(document.getElementById('welcome'), false).then((el) => el.remove());
    };

    /**
     * @param {HTMLImageElement} img
     * @returns {void}
     */
    const modal = (img) => {
        document.getElementById('button-modal-click').setAttribute('href', img.src);
        document.getElementById('button-modal-download').setAttribute('data-src', img.src);

        const i = document.getElementById('show-modal-image');
        i.src = img.src;
        i.width = img.width;
        i.height = img.height;
        bs.modal('modal-image').show();
    };

    /**
     * @returns {void}
     */
    const modalImageClick = () => {
        document.getElementById('show-modal-image').addEventListener('click', (e) => {
            const abs = e.currentTarget.parentNode.querySelector('.position-absolute');

            abs.classList.contains('d-none')
                ? abs.classList.replace('d-none', 'd-flex')
                : abs.classList.replace('d-flex', 'd-none');
        });
    };

    /**
     * @returns {void}
     */
    const closeInformation = () => information.set('info', true);

    /**
     * @returns {void}
     */
    const animateSvg = () => {
        document.querySelectorAll('svg').forEach((el) => {
            if (el.hasAttribute('data-class')) {
                util.timeOut(() => el.classList.add(el.getAttribute('data-class')), parseInt(el.getAttribute('data-time')));
            }
        });
    };

    /**
     * @returns {void}
     */
    const buildGoogleCalendar = () => {
        /**
         * @param {string} d 
         * @returns {string}
         */
        const formatDate = (d) => d.replace(/[- :]/g, '');

        const url = new URL('https://calendar.google.com/calendar/render');
        const data = new URLSearchParams({
            action: 'TEMPLATE',
            text: 'Pemberkatan Nikah & Resepsi - Andre dan Merolyn',
            dates: `${formatDate('2027-01-09 09:00')}/${formatDate('2027-01-09 11:00')}`,
            details: 'Pemberkatan Nikah: 09.00 - 11.00 WIB di GKRHI Jemaat Elshaddai, Jl. Mawar No.18, Depok. Resepsi: 15.00 - 20.00 WIB di Kemuning Resto, Jl. Villa Pertiwi, Sukamaju, Cilodong, Depok.',
            location: 'GKRHI Jemaat Elshaddai & Kemuning Resto, Depok',
            ctz: config?.get('tz') ?? 'Asia/Jakarta',
        });

        url.search = data.toString();
        document.getElementById('button-calendar')?.addEventListener('click', () => window.open(url, '_blank'));
    };

    /**
     * @returns {object}
     */
    const loaderLibs = () => {
        progress.add();

        /**
         * @param {{aos: boolean, confetti: boolean}} opt
         * @returns {void}
         */
        const load = (opt) => {
            loader(opt)
                .then(() => progress.complete('libs'))
                .catch(() => progress.invalid('libs'));
        };

        return {
            load,
        };
    };

    /**
     * @returns {Promise<void>}
     */
    const booting = async () => {
        if (booted) {
            return;
        }
        booted = true;

        const loading = document.getElementById('loading');
        const welcome = document.getElementById('welcome');

        try {
            animateSvg();
            countDownDate();
            showGuestName();
            modalImageClick();
            buildGoogleCalendar();

            if (information?.has('presence')) {
                const presence = document.getElementById('form-presence');
                if (presence) {
                    presence.value = information.get('presence') ? '1' : '2';
                }
            }

            if (information?.get('info')) {
                document.getElementById('information')?.remove();
            }

            if (welcome) {
                await util.changeOpacity(welcome, true);
            }
        } catch (err) {
            console.error('Booting fallback:', err);
        } finally {
            if (loading) {
                await util.changeOpacity(loading, false).then((el) => el.remove());
            }

            if (welcome) {
                welcome.style.opacity = '1';
            }
        }
    };

    /**
     * @returns {void}
     */
    const pageLoaded = () => {
        try {
            lang.init();
            offline.init();
            guestbook.init();
            progress.init();

            config = storage('config');
            information = storage('information');

            const img = image.init();
            const aud = audio.init();
            const lib = loaderLibs();
            const token = document.body.getAttribute('data-key');
            const params = new URLSearchParams(window.location.search);

            window.addEventListener('resize', util.debounce(slide));
            document.addEventListener('undangan.progress.done', () => booting());
            document.addEventListener('undangan.progress.invalid', () => booting());
            document.addEventListener('hide.bs.modal', () => document.activeElement?.blur());
            document.getElementById('button-modal-download')?.addEventListener('click', (e) => {
                img.download(e.currentTarget.getAttribute('data-src'));
            });

            if (!token || token.length <= 0) {
                document.getElementById('comment')?.remove();
                document.querySelector('a.nav-link[href="#comment"]')?.closest('li.nav-item')?.remove();

                img.load();
                aud.load();
                lib.load({ confetti: document.body.getAttribute('data-confetti') === 'true' });
            }

            if (token && token.length > 0) {
                progress.add();
                guestbook.load();

                // if don't have data-src.
                if (!img.hasDataSrc()) {
                    img.load();
                }

                session.guest(params.get('k') ?? token).then(({ data }) => {
                    document.dispatchEvent(new Event('undangan.session'));
                    progress.complete('config');

                    if (img.hasDataSrc()) {
                        img.load();
                    }

                    aud.load();
                    lib.load({ confetti: data.is_confetti_animation });

                }).catch(async () => {
                    await aud.load();
                    progress.invalid('config');
                    img.load();
                });
            }
        } catch (err) {
            console.error('Page load failed:', err);
            booting();
        }
    };

    /**
     * @returns {object}
     */
    const init = () => {
        theme.init();
        session.init();

        if (session.isAdmin()) {
            storage('user').clear();
            storage('owns').clear();
            storage('likes').clear();
            storage('session').clear();
            storage('comment').clear();
        }

        let started = false;
        const start = () => {
            if (started) {
                return;
            }
            started = true;

            pool.init(pageLoaded, [
                'image',
                'audio',
                'libs',
            ]);
        };

        document.addEventListener('DOMContentLoaded', start, { once: true });
        window.addEventListener('load', start, { once: true });

        if (document.readyState !== 'loading') {
            start();
        }

        return {
            util,
            theme,
            comment: guestbook,
            guest: {
                open,
                modal,
                closeInformation,
            },
        };
    };

    return {
        init,
    };
})();