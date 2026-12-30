const MAX_METAINT = 131072;
const MAX_META_BYTES = 4096;
const FETCH_TIMEOUT_MS = 6000;

const CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
};

function jsonResponse(payload, status, cacheSeconds) {
    const headers = Object.assign({
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': cacheSeconds > 0 ? `public, max-age=${cacheSeconds}` : 'no-store'
    }, CORS_HEADERS);
    return new Response(JSON.stringify(payload), { status, headers });
}

function isBlockedHostname(hostname) {
    const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!host) return true;
    if (host === 'localhost' || host === '0.0.0.0' || host === '::1' || host === '::') return true;
    if (host.endsWith('.local') || host.endsWith('.internal')) return true;

    // IPv4 checks
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
        const a = parseInt(ipv4[1], 10);
        const b = parseInt(ipv4[2], 10);
        if (a === 10 || a === 127 || a === 0) return true;
        if (a === 169 && b === 254) return true;
        if (a === 172 && b >= 16 && b <= 31) return true;
        if (a === 192 && b === 168) return true;
        if (a === 100 && b >= 64 && b <= 127) return true;
    }

    // IPv6 private/link-local/loopback checks
    if (host.includes(':')) {
        if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:') || host.startsWith('::ffff:127.')) {
            return true;
        }
    }

    return false;
}

function isJunkStreamTitle(raw) {
    if (!raw) return true;
    const cleaned = raw.trim();
    if (!cleaned || cleaned === '-') return true;
    // Filter pure numeric or ID pairs like "289726 - 408245"
    if (/^[\d\s\-_/.,]+$/.test(cleaned)) return true;
    // Filter internal IDs like "nrjaudio_314015 - nrjaudio_314015"
    if (/^nrjaudio_\d+/i.test(cleaned)) return true;
    return false;
}

function decodeHtmlEntities(str) {
    if (!str || str.indexOf('&') === -1) return str;
    return str
        .replace(/&#(\d+);/g, (_, num) => {
            const code = parseInt(num, 10);
            return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : _;
        })
        .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
            const code = parseInt(hex, 16);
            return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : _;
        })
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&apos;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>');
}

function detectCodec(contentType) {
    const ct = (contentType || '').toLowerCase();
    if (ct.includes('mpeg') || ct.includes('mp3')) return 'MP3';
    if (ct.includes('aacp') || ct.includes('aac') || ct.includes('mp4')) return 'AAC';
    if (ct.includes('ogg') || ct.includes('opus')) return 'OGG';
    if (ct.includes('flac')) return 'FLAC';
    return '';
}

function extractStreamUrlMeta(metaString) {
    if (!metaString) return { artwork: '', album: '' };
    const m = metaString.match(/StreamUrl='([\s\S]*?)';/i) || metaString.match(/StreamUrl='([\s\S]*?)'/i);
    if (!m || !m[1]) return { artwork: '', album: '' };
    const val = m[1].trim();
    let artwork = '';
    let album = '';

    if (/^https?:\/\/.+\.(jpe?g|png|webp)(\?.*)?$/i.test(val)) {
        artwork = val.replace(/^http:\/\//i, 'https://');
    } else if (val.includes('album=')) {
        try {
            const params = new URLSearchParams(val.replace(/^[?&]/, ''));
            const a = (params.get('album') || '').trim();
            if (a) album = decodeHtmlEntities(a);
        } catch {
            // ignore malformed StreamUrl query params
        }
    }
    return { artwork, album };
}

function parseStreamTitle(rawTitle) {
    const decoded = decodeHtmlEntities(rawTitle || '');
    const cleaned = decoded.replace(/\s+/g, ' ').replace(/^\s*-\s*/, '').replace(/\s*-\s*$/, '').trim();
    if (isJunkStreamTitle(cleaned)) {
        return { raw: '', artist: '', title: '' };
    }
    const sepIdx = cleaned.indexOf(' - ');
    if (sepIdx > 0) {
        const artist = cleaned.slice(0, sepIdx).trim();
        const title = cleaned.slice(sepIdx + 3).trim();
        if (artist && title) {
            return { raw: `${artist} - ${title}`, artist, title };
        }
    }
    return { raw: cleaned, artist: '', title: cleaned };
}

function decodeMetaBytes(bytes) {
    let end = bytes.length;
    while (end > 0 && bytes[end - 1] === 0) {
        end--;
    }
    const trimmed = bytes.subarray(0, end);
    if (trimmed.length === 0) return '';

    const utf8Text = new TextDecoder('utf-8', { fatal: false }).decode(trimmed);
    if (!utf8Text.includes('\uFFFD')) {
        return utf8Text;
    }
    try {
        return new TextDecoder('windows-1252').decode(trimmed);
    } catch {
        return utf8Text;
    }
}

function extractStreamTitle(metaString) {
    if (!metaString) return '';
    const matchSemi = metaString.match(/StreamTitle='([\s\S]*?)';/i);
    if (matchSemi && typeof matchSemi[1] === 'string') {
        return matchSemi[1];
    }
    const matchPlain = metaString.match(/StreamTitle='([\s\S]*?)'/i);
    if (matchPlain && typeof matchPlain[1] === 'string') {
        return matchPlain[1];
    }
    return '';
}

function concatChunks(chunks, totalLength) {
    const out = new Uint8Array(totalLength);
    let offset = 0;
    for (const chunk of chunks) {
        out.set(chunk, offset);
        offset += chunk.length;
    }
    return out;
}

export function onRequestOptions() {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet(context) {
    const reqUrl = new URL(context.request.url);
    const targetParam = (reqUrl.searchParams.get('url') || '').trim();
    if (!targetParam) {
        return jsonResponse({ ok: false, error: 'Missing url parameter' }, 400, 0);
    }

    let target;
    try {
        target = new URL(targetParam);
    } catch {
        return jsonResponse({ ok: false, error: 'Invalid URL' }, 400, 0);
    }

    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
        return jsonResponse({ ok: false, error: 'Only http and https URLs are allowed' }, 400, 0);
    }
    if (isBlockedHostname(target.hostname)) {
        return jsonResponse({ ok: false, error: 'Blocked hostname' }, 400, 0);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let reader = null;

    try {
        const resp = await fetch(target.toString(), {
            method: 'GET',
            headers: {
                'Icy-MetaData': '1',
                'User-Agent': 'AudioWebPlayer/1.0'
            },
            redirect: 'follow',
            signal: controller.signal
        });

        const station = decodeHtmlEntities((resp.headers.get('icy-name') || '').trim());
        const bitrate = (resp.headers.get('icy-br') || '').trim();
        const codec = detectCodec(resp.headers.get('content-type') || '');
        const metaintRaw = resp.headers.get('icy-metaint');
        const metaint = metaintRaw ? parseInt(metaintRaw, 10) : 0;

        if (!resp.ok || !resp.body || !Number.isFinite(metaint) || metaint <= 0 || metaint > MAX_METAINT) {
            if (resp.body) {
                await resp.body.cancel().catch(() => {});
            }
            return jsonResponse({
                ok: true,
                supported: false,
                raw: '',
                artist: '',
                title: '',
                station,
                bitrate,
                codec,
                artwork: '',
                album: ''
            }, 200, 10);
        }

        const buildMetaResponse = (metaSlice) => {
            const metaStr = decodeMetaBytes(metaSlice);
            const parsed = parseStreamTitle(extractStreamTitle(metaStr));
            const extra = extractStreamUrlMeta(metaStr);
            return jsonResponse(Object.assign({
                ok: true,
                supported: true,
                station,
                bitrate,
                codec,
                artwork: extra.artwork,
                album: extra.album
            }, parsed), 200, 10);
        };

        reader = resp.body.getReader();
        const chunks = [];
        let collected = 0;
        let neededBytes = metaint + 1;

        while (collected < neededBytes) {
            const { done, value } = await reader.read();
            if (done || !value) break;
            chunks.push(value);
            collected += value.length;

            if (collected >= metaint + 1 && neededBytes === metaint + 1) {
                const headerBuf = concatChunks(chunks, collected);
                const metaLen = headerBuf[metaint] * 16;
                if (metaLen <= 0) {
                    return jsonResponse({
                        ok: true,
                        supported: true,
                        raw: '',
                        artist: '',
                        title: '',
                        station,
                        bitrate,
                        codec,
                        artwork: '',
                        album: ''
                    }, 200, 10);
                }
                const cappedLen = Math.min(metaLen, MAX_META_BYTES);
                neededBytes = metaint + 1 + cappedLen;
                if (collected >= neededBytes) {
                    return buildMetaResponse(headerBuf.subarray(metaint + 1, metaint + 1 + cappedLen));
                }
            }

            if (collected >= metaint + 1 + MAX_META_BYTES) {
                break;
            }
        }

        if (collected > metaint + 1) {
            const buffer = concatChunks(chunks, collected);
            const metaLen = Math.min(buffer[metaint] * 16, MAX_META_BYTES, buffer.length - metaint - 1);
            return buildMetaResponse(buffer.subarray(metaint + 1, metaint + 1 + metaLen));
        }

        return jsonResponse({
            ok: true,
            supported: true,
            raw: '',
            artist: '',
            title: '',
            station,
            bitrate,
            codec,
            artwork: '',
            album: ''
        }, 200, 10);
    } catch {
        return jsonResponse({
            ok: true,
            supported: false,
            raw: '',
            artist: '',
            title: '',
            station: '',
            bitrate: '',
            codec: '',
            artwork: '',
            album: ''
        }, 200, 10);
    } finally {
        clearTimeout(timer);
        if (reader) {
            await reader.cancel().catch(() => {});
        }
        controller.abort();
    }
}
