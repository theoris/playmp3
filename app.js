(function () {
    'use strict';

    var AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|flac|aac|opus)(\?|#|$)/i;
    var HLS_RE = /\.m3u8(\?|#|$)/i;
    var SETTINGS_KEY = 'app33_player_settings_v1';
    var CUSTOM_RADIOS_KEY = 'app33_custom_radios_v1';
    var CUSTOM_PODCASTS_KEY = 'app33_custom_podcasts_v1';
    var MAX_EPISODES = 50;

    var state = {
        mp3Tracks: [],
        localTracks: [],
        catalogRadios: [],
        customRadios: [],
        catalogPodcasts: [],
        customPodcasts: [],
        podcastCache: {},          // showId -> episodes[]
        activeTab: 'mp3',          // 'mp3' | 'local' | 'radio' | 'podcast'
        activePodcastShow: null,   // show object when viewing episodes
        activePodcastEpisodes: [], // episodes for activePodcastShow
        loadingEpisodes: false,
        playingSource: null,       // 'mp3' | 'local' | 'radio' | 'podcast'
        playingId: null,           // radio id or podcast show id
        playingQueue: [],          // current navigable track array
        currentIndex: -1,
        isPlaying: false,
        isLive: false,
        loopMode: 'off',           // 'off' | 'all' | 'one'
        shuffle: false,
        shuffleOrder: [],
        shufflePos: -1,
        volume: 0.85,
        muted: false,
        categoryFilter: 'All',     // 'All' | 'Music' | 'Knowledge' | 'Custom'
        langFilter: 'All',         // 'All' | 'EN' | 'TH'
        searchQuery: '',
        isSeeking: false,
        dragDepth: 0,
        hls: null
    };

    var el = {
        audio: document.getElementById('audio'),
        playerCard: document.getElementById('player-card'),
        tabMp3: document.getElementById('tab-mp3'),
        tabLocal: document.getElementById('tab-local'),
        tabRadio: document.getElementById('tab-radio'),
        tabPodcast: document.getElementById('tab-podcast'),
        countMp3: document.getElementById('count-mp3'),
        countLocal: document.getElementById('count-local'),
        countRadio: document.getElementById('count-radio'),
        countPodcast: document.getElementById('count-podcast'),
        alertBanner: document.getElementById('alert-banner'),
        alertText: document.getElementById('alert-text'),
        alertClose: document.getElementById('alert-close'),
        trackSourcePill: document.getElementById('track-source-pill'),
        trackTitle: document.getElementById('track-title'),
        trackArtist: document.getElementById('track-artist'),
        seekBar: document.getElementById('seek-bar'),
        currentTime: document.getElementById('current-time'),
        totalTime: document.getElementById('total-time'),
        btnShuffle: document.getElementById('btn-shuffle'),
        btnPrev: document.getElementById('btn-prev'),
        btnPlay: document.getElementById('btn-play'),
        iconPlay: document.getElementById('icon-play'),
        iconPause: document.getElementById('icon-pause'),
        btnNext: document.getElementById('btn-next'),
        btnStop: document.getElementById('btn-stop'),
        btnLoop: document.getElementById('btn-loop'),
        loopOneDot: document.getElementById('loop-one-dot'),
        btnMute: document.getElementById('btn-mute'),
        iconVolOn: document.getElementById('icon-vol-on'),
        iconVolOff: document.getElementById('icon-vol-off'),
        volumeBar: document.getElementById('volume-bar'),
        volumeValue: document.getElementById('volume-value'),
        chipLoop: document.getElementById('chip-loop'),
        chipShuffle: document.getElementById('chip-shuffle'),
        btnBackShows: document.getElementById('btn-back-shows'),
        playlistHeading: document.getElementById('playlist-heading'),
        playlistCount: document.getElementById('playlist-count'),
        actionsLocal: document.getElementById('actions-local'),
        actionsRadio: document.getElementById('actions-radio'),
        actionsPodcast: document.getElementById('actions-podcast'),
        btnAddFiles: document.getElementById('btn-add-files'),
        btnAddFolder: document.getElementById('btn-add-folder'),
        btnClearLocal: document.getElementById('btn-clear-local'),
        btnToggleRadioForm: document.getElementById('btn-toggle-radio-form'),
        btnTogglePodcastForm: document.getElementById('btn-toggle-podcast-form'),
        btnRefreshEpisodes: document.getElementById('btn-refresh-episodes'),
        formAddRadio: document.getElementById('form-add-radio'),
        radioNameInput: document.getElementById('radio-name-input'),
        radioUrlInput: document.getElementById('radio-url-input'),
        radioCatInput: document.getElementById('radio-cat-input'),
        radioLangInput: document.getElementById('radio-lang-input'),
        btnCancelRadio: document.getElementById('btn-cancel-radio'),
        formAddPodcast: document.getElementById('form-add-podcast'),
        podcastNameInput: document.getElementById('podcast-name-input'),
        podcastUrlInput: document.getElementById('podcast-url-input'),
        podcastCatInput: document.getElementById('podcast-cat-input'),
        podcastLangInput: document.getElementById('podcast-lang-input'),
        btnCancelPodcast: document.getElementById('btn-cancel-podcast'),
        filterBar: document.getElementById('filter-bar'),
        filterCategories: document.getElementById('filter-categories'),
        filterLangs: document.getElementById('filter-langs'),
        searchInput: document.getElementById('search-input'),
        playlistMeta: document.getElementById('playlist-meta'),
        playlistSubinfo: document.getElementById('playlist-subinfo'),
        playlistFilteredInfo: document.getElementById('playlist-filtered-info'),
        trackList: document.getElementById('track-list'),
        emptyState: document.getElementById('empty-state'),
        emptyTitle: document.getElementById('empty-title'),
        emptyDesc: document.getElementById('empty-desc'),
        inputFiles: document.getElementById('input-files'),
        inputFolder: document.getElementById('input-folder'),
        dropOverlay: document.getElementById('drop-overlay')
    };

    /* ---------------- Storage Helpers ---------------- */

    function readJsonStorage(key, fallback) {
        try {
            var raw = localStorage.getItem(key);
            if (!raw) return fallback;
            var parsed = JSON.parse(raw);
            return parsed !== null ? parsed : fallback;
        } catch (err) {
            return fallback;
        }
    }

    function writeJsonStorage(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch (err) {
            // ignore storage errors
        }
    }

    function loadSettings() {
        var parsed = readJsonStorage(SETTINGS_KEY, {});
        if (typeof parsed.volume === 'number' && parsed.volume >= 0 && parsed.volume <= 1) {
            state.volume = parsed.volume;
        }
        if (typeof parsed.muted === 'boolean') {
            state.muted = parsed.muted;
        }
        if (parsed.loopMode === 'off' || parsed.loopMode === 'all' || parsed.loopMode === 'one') {
            state.loopMode = parsed.loopMode;
        }
        if (typeof parsed.shuffle === 'boolean') {
            state.shuffle = parsed.shuffle;
        }
    }

    function saveSettings() {
        writeJsonStorage(SETTINGS_KEY, {
            volume: state.volume,
            muted: state.muted,
            loopMode: state.loopMode,
            shuffle: state.shuffle
        });
    }

    function loadCustomItems() {
        var radios = readJsonStorage(CUSTOM_RADIOS_KEY, []);
        var podcasts = readJsonStorage(CUSTOM_PODCASTS_KEY, []);
        state.customRadios = Array.isArray(radios) ? radios.map(function (r) {
            return Object.assign({}, r, { isCustom: true });
        }) : [];
        state.customPodcasts = Array.isArray(podcasts) ? podcasts.map(function (p) {
            return Object.assign({}, p, { isCustom: true });
        }) : [];
    }

    function saveCustomRadios() {
        writeJsonStorage(CUSTOM_RADIOS_KEY, state.customRadios);
    }

    function saveCustomPodcasts() {
        writeJsonStorage(CUSTOM_PODCASTS_KEY, state.customPodcasts);
    }

    /* ---------------- UI Utilities ---------------- */

    function showBanner(message, type) {
        el.alertText.textContent = message;
        el.alertBanner.classList.remove('hidden', 'info');
        if (type === 'info') {
            el.alertBanner.classList.add('info');
        }
    }

    function hideBanner() {
        el.alertBanner.classList.add('hidden');
    }

    function formatTime(seconds) {
        if (!isFinite(seconds) || seconds < 0) return '00:00';
        var total = Math.floor(seconds);
        var hrs = Math.floor(total / 3600);
        var mins = Math.floor((total % 3600) / 60);
        var secs = total % 60;
        var mm = String(mins).padStart(2, '0');
        var ss = String(secs).padStart(2, '0');
        return hrs > 0 ? hrs + ':' + mm + ':' + ss : mm + ':' + ss;
    }

    function formatDateShort(dateStr) {
        if (!dateStr) return '';
        var d = new Date(dateStr);
        if (isNaN(d.getTime())) return '';
        return d.toISOString().slice(0, 10);
    }

    function updateRangeFill(inputEl, ratio) {
        var clamped = Math.max(0, Math.min(1, isFinite(ratio) ? ratio : 0));
        inputEl.style.backgroundSize = (clamped * 100).toFixed(2) + '% 100%';
    }

    function isValidHttpUrl(str) {
        try {
            var u = new URL(str);
            return u.protocol === 'http:' || u.protocol === 'https:';
        } catch (err) {
            return false;
        }
    }

    function parseArtistAndTitle(filename, folderName) {
        var base = filename.replace(/\.[^.]+$/, '').trim();
        var sepIdx = base.indexOf(' - ');
        if (sepIdx > 0) {
            return {
                artist: base.slice(0, sepIdx).trim(),
                title: base.slice(sepIdx + 3).trim() || base
            };
        }
        return {
            artist: folderName || '',
            title: base
        };
    }

    function createTag(text, extraClass) {
        var span = document.createElement('span');
        span.className = 'tag' + (extraClass ? ' ' + extraClass : '');
        span.textContent = text;
        return span;
    }

    function categoryTagClass(cat) {
        if (cat === 'Music') return 'tag-music';
        if (cat === 'Knowledge') return 'tag-knowledge';
        return 'tag-custom';
    }

    /* ---------------- Data Collections ---------------- */

    function getAllRadios() {
        return state.customRadios.concat(state.catalogRadios);
    }

    function getAllPodcasts() {
        return state.customPodcasts.concat(state.catalogPodcasts);
    }

    function matchesFilters(item) {
        if (state.categoryFilter !== 'All') {
            if (state.categoryFilter === 'Custom') {
                if (!item.isCustom && item.category !== 'Custom') return false;
            } else if (item.category !== state.categoryFilter) {
                return false;
            }
        }
        if (state.langFilter !== 'All' && item.lang !== state.langFilter) {
            return false;
        }
        return true;
    }

    function getFilteredRadios() {
        var query = state.searchQuery.trim().toLowerCase();
        return getAllRadios().filter(function (r) {
            if (!matchesFilters(r)) return false;
            if (!query) return true;
            var hay = (r.name + ' ' + (r.genre || '') + ' ' + (r.category || '') + ' ' + (r.lang || '')).toLowerCase();
            return hay.indexOf(query) !== -1;
        });
    }

    function getFilteredPodcasts() {
        var query = state.searchQuery.trim().toLowerCase();
        return getAllPodcasts().filter(function (p) {
            if (!matchesFilters(p)) return false;
            if (!query) return true;
            var hay = (p.name + ' ' + (p.author || '') + ' ' + (p.category || '') + ' ' + (p.lang || '')).toLowerCase();
            return hay.indexOf(query) !== -1;
        });
    }

    function radioToTrack(r) {
        return {
            id: r.id,
            title: r.name,
            artist: r.genre || r.category || 'Radio',
            album: 'Radio',
            url: r.url,
            streamType: r.streamType || (HLS_RE.test(r.url) ? 'hls' : 'audio'),
            isLive: true,
            source: 'radio',
            sourceLabel: 'LIVE RADIO'
        };
    }

    /* ---------------- Manifest Loading ---------------- */

    function normalizeMp3Manifest(manifest) {
        if (!manifest || !Array.isArray(manifest.tracks)) return [];
        return manifest.tracks
            .filter(function (t) { return t && typeof t.file === 'string' && t.file.length > 0; })
            .map(function (t, i) {
                return {
                    id: 'mp3-' + i,
                    title: t.title || t.file,
                    artist: t.artist || '',
                    folder: t.folder || '',
                    album: t.folder || 'MP3',
                    url: t.file,
                    streamType: 'audio',
                    isLive: false,
                    source: 'mp3',
                    sourceLabel: 'MP3'
                };
            });
    }

    function loadMp3Playlist() {
        var apply = function (tracks, allowAutoSelect) {
            state.mp3Tracks = tracks;
            if (allowAutoSelect && state.activeTab === 'mp3' && state.playingSource === null && tracks.length > 0) {
                state.playingSource = 'mp3';
                state.playingQueue = tracks;
                loadTrackAt(0, false);
            } else if (state.playingSource === 'mp3' && !state.isPlaying) {
                state.playingQueue = tracks;
                if (state.currentIndex >= tracks.length) {
                    state.currentIndex = tracks.length > 0 ? 0 : -1;
                }
            }
            renderAll();
        };

        if (window.DEFAULT_PLAYLIST) {
            apply(normalizeMp3Manifest(window.DEFAULT_PLAYLIST), true);
        }

        var isHttp = location.protocol === 'http:' || location.protocol === 'https:';
        if (!isHttp) return;

        fetch('mp3/playlist.json?t=' + Date.now(), { cache: 'no-store' })
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.json();
            })
            .then(function (json) {
                apply(normalizeMp3Manifest(json), state.playingSource === null);
            })
            .catch(function () {
                if (!window.DEFAULT_PLAYLIST) {
                    apply([], false);
                }
            });
    }

    function applyCatalog(data) {
        if (!data || typeof data !== 'object') return;
        state.catalogRadios = Array.isArray(data.radios) ? data.radios : [];
        state.catalogPodcasts = Array.isArray(data.podcasts) ? data.podcasts : [];
        renderAll();
    }

    function loadCatalog() {
        if (window.MEDIA_CATALOG) {
            applyCatalog(window.MEDIA_CATALOG);
        }

        var isHttp = location.protocol === 'http:' || location.protocol === 'https:';
        if (!isHttp) return;

        fetch('data/catalog.json?t=' + Date.now(), { cache: 'no-store' })
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.json();
            })
            .then(applyCatalog)
            .catch(function () {
                // Keep hydrated window.MEDIA_CATALOG if fetch fails
            });
    }

    /* ---------------- Shuffle ---------------- */

    function fisherYatesShuffle(arr) {
        var copy = arr.slice();
        for (var i = copy.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var tmp = copy[i];
            copy[i] = copy[j];
            copy[j] = tmp;
        }
        return copy;
    }

    function rebuildShuffleOrder(keepCurrentFirst, avoidFirstIndex) {
        var n = state.playingQueue.length;
        if (n === 0) {
            state.shuffleOrder = [];
            state.shufflePos = -1;
            return;
        }
        var indices = [];
        for (var i = 0; i < n; i++) {
            if (keepCurrentFirst && i === state.currentIndex) continue;
            indices.push(i);
        }
        var shuffled = fisherYatesShuffle(indices);
        if (keepCurrentFirst && state.currentIndex >= 0 && state.currentIndex < n) {
            state.shuffleOrder = [state.currentIndex].concat(shuffled);
            state.shufflePos = 0;
        } else {
            if (typeof avoidFirstIndex === 'number' && shuffled.length > 1 && shuffled[0] === avoidFirstIndex) {
                var swapIdx = 1 + Math.floor(Math.random() * (shuffled.length - 1));
                var temp = shuffled[0];
                shuffled[0] = shuffled[swapIdx];
                shuffled[swapIdx] = temp;
            }
            state.shuffleOrder = shuffled;
            state.shufflePos = 0;
        }
    }

    /* ---------------- HLS & Audio Playback ---------------- */

    function destroyHls() {
        if (state.hls) {
            try {
                state.hls.destroy();
            } catch (err) {
                // ignore
            }
            state.hls = null;
        }
    }

    function updateMediaSession(track) {
        if (!('mediaSession' in navigator)) return;
        try {
            if (!track) {
                navigator.mediaSession.metadata = null;
                return;
            }
            navigator.mediaSession.metadata = new MediaMetadata({
                title: track.title || 'Unknown',
                artist: track.artist || track.sourceLabel || '',
                album: track.album || ''
            });
        } catch (err) {
            // ignore
        }
    }

    function setPlayingUI(playing) {
        state.isPlaying = playing;
        el.playerCard.classList.toggle('is-playing', playing);
        el.iconPlay.classList.toggle('hidden', playing);
        el.iconPause.classList.toggle('hidden', !playing);
        el.btnPlay.setAttribute('aria-label', playing ? 'Pause' : 'Play');
        if ('mediaSession' in navigator) {
            try {
                navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
            } catch (err) {
                // ignore
            }
        }
    }

    function attachStreamSource(track) {
        destroyHls();
        var isHls = track.streamType === 'hls' || HLS_RE.test(track.url);
        if (isHls) {
            if (window.Hls && window.Hls.isSupported()) {
                var hls = new window.Hls({ enableWorker: true, lowLatencyMode: false });
                state.hls = hls;
                hls.loadSource(track.url);
                hls.attachMedia(el.audio);
                hls.on(window.Hls.Events.ERROR, function (event, data) {
                    if (data && data.fatal) {
                        if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) {
                            showBanner('Stream unavailable: ' + track.title);
                            destroyHls();
                            setPlayingUI(false);
                        } else if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) {
                            hls.recoverMediaError();
                        } else {
                            showBanner('Unable to play stream: ' + track.title);
                            destroyHls();
                            setPlayingUI(false);
                        }
                    }
                });
                return;
            }
            if (el.audio.canPlayType('application/vnd.apple.mpegurl')) {
                el.audio.src = track.url;
                return;
            }
            showBanner('HLS playback is not supported in this browser.');
            return;
        }
        el.audio.src = track.url;
    }

    function loadTrackAt(index, autoPlay) {
        var queue = state.playingQueue;
        if (index < 0 || index >= queue.length) {
            destroyHls();
            el.audio.pause();
            el.audio.removeAttribute('src');
            el.audio.load();
            state.currentIndex = -1;
            state.isLive = false;
            setPlayingUI(false);
            updateNowPlayingUI();
            renderList();
            return;
        }

        state.currentIndex = index;
        var track = queue[index];
        state.isLive = Boolean(track.isLive);
        state.playingId = track.id || null;

        if (state.shuffle) {
            var pos = state.shuffleOrder.indexOf(index);
            if (pos === -1) {
                rebuildShuffleOrder(true);
            } else {
                state.shufflePos = pos;
            }
        }

        hideBanner();
        attachStreamSource(track);

        el.seekBar.value = '0';
        el.seekBar.disabled = state.isLive;
        updateRangeFill(el.seekBar, state.isLive ? 1 : 0);
        el.currentTime.textContent = state.isLive ? 'LIVE' : '00:00';
        el.totalTime.textContent = state.isLive ? 'STREAM' : (track.duration || '00:00');

        updateNowPlayingUI();
        updateMediaSession(track);
        renderList();

        if (autoPlay) {
            playAudio();
        }
    }

    function playAudio() {
        if (state.playingQueue.length === 0) {
            if (state.activeTab === 'mp3' && state.mp3Tracks.length > 0) {
                state.playingSource = 'mp3';
                state.playingQueue = state.mp3Tracks;
                loadTrackAt(0, true);
                return;
            }
            if (state.activeTab === 'local' && state.localTracks.length > 0) {
                state.playingSource = 'local';
                state.playingQueue = state.localTracks;
                loadTrackAt(0, true);
                return;
            }
            if (state.activeTab === 'radio') {
                var radios = getFilteredRadios();
                if (radios.length > 0) {
                    playRadioStation(radios[0].id);
                }
                return;
            }
            showBanner('No track selected.', 'info');
            return;
        }

        if (state.currentIndex < 0 || state.currentIndex >= state.playingQueue.length) {
            loadTrackAt(0, true);
            return;
        }

        var track = state.playingQueue[state.currentIndex];
        if (!el.audio.src && !state.hls) {
            attachStreamSource(track);
        }

        var promise = el.audio.play();
        if (promise && typeof promise.then === 'function') {
            promise.catch(function (err) {
                if (err && err.name === 'AbortError') return;
                setPlayingUI(false);
                if (err && err.name === 'NotAllowedError') {
                    showBanner('Playback blocked by browser. Press Play again.', 'info');
                }
            });
        }
    }

    function pauseAudio() {
        el.audio.pause();
    }

    function togglePlay() {
        if (state.isPlaying && !el.audio.paused) {
            pauseAudio();
        } else {
            playAudio();
        }
    }

    function stopAudio() {
        destroyHls();
        el.audio.pause();
        if (state.isLive) {
            el.audio.removeAttribute('src');
            el.audio.load();
        } else if (el.audio.readyState > 0) {
            el.audio.currentTime = 0;
            el.currentTime.textContent = '00:00';
            el.seekBar.value = '0';
            updateRangeFill(el.seekBar, 0);
        }
        setPlayingUI(false);
    }

    function playNext(fromEnded) {
        var n = state.playingQueue.length;
        if (n === 0) return;

        if (fromEnded && state.isLive) return;

        if (fromEnded && state.loopMode === 'one') {
            el.audio.currentTime = 0;
            playAudio();
            return;
        }

        if (state.shuffle && n > 1) {
            if (state.shuffleOrder.length !== n) {
                rebuildShuffleOrder(true);
            }
            if (state.shufflePos < state.shuffleOrder.length - 1) {
                state.shufflePos++;
                loadTrackAt(state.shuffleOrder[state.shufflePos], true);
            } else if (state.loopMode === 'all' || !fromEnded) {
                var lastIdx = state.currentIndex;
                rebuildShuffleOrder(false, lastIdx);
                loadTrackAt(state.shuffleOrder[0], true);
            } else {
                stopAudio();
            }
            return;
        }

        var nextIdx = state.currentIndex + 1;
        if (nextIdx >= n) {
            if (state.loopMode === 'all' || !fromEnded) {
                nextIdx = 0;
            } else {
                stopAudio();
                return;
            }
        }
        loadTrackAt(nextIdx, true);
    }

    function playPrev() {
        var n = state.playingQueue.length;
        if (n === 0) return;

        if (!state.isLive && el.audio.currentTime > 3) {
            el.audio.currentTime = 0;
            return;
        }

        if (state.shuffle && n > 1) {
            if (state.shuffleOrder.length !== n) {
                rebuildShuffleOrder(true);
            }
            if (state.shufflePos > 0) {
                state.shufflePos--;
                loadTrackAt(state.shuffleOrder[state.shufflePos], true);
            } else if (state.loopMode === 'all') {
                state.shufflePos = state.shuffleOrder.length - 1;
                loadTrackAt(state.shuffleOrder[state.shufflePos], true);
            } else if (!state.isLive) {
                el.audio.currentTime = 0;
            }
            return;
        }

        var prevIdx = state.currentIndex - 1;
        if (prevIdx < 0) {
            if (state.loopMode === 'all' || state.isLive) {
                prevIdx = n - 1;
            } else {
                el.audio.currentTime = 0;
                return;
            }
        }
        loadTrackAt(prevIdx, true);
    }

    function cycleLoopMode() {
        if (state.loopMode === 'off') {
            state.loopMode = 'all';
        } else if (state.loopMode === 'all') {
            state.loopMode = 'one';
        } else {
            state.loopMode = 'off';
        }
        saveSettings();
        renderControlsState();
    }

    function toggleShuffle() {
        state.shuffle = !state.shuffle;
        if (state.shuffle) {
            rebuildShuffleOrder(true);
        } else {
            state.shuffleOrder = [];
            state.shufflePos = -1;
        }
        saveSettings();
        renderControlsState();
    }

    function applyVolume() {
        el.audio.volume = state.muted ? 0 : state.volume;
        el.audio.muted = state.muted;
        el.volumeBar.value = String(state.muted ? 0 : state.volume);
        updateRangeFill(el.volumeBar, state.muted ? 0 : state.volume);
        el.volumeValue.textContent = (state.muted ? 0 : Math.round(state.volume * 100)) + '%';
        var isSilent = state.muted || state.volume === 0;
        el.iconVolOn.classList.toggle('hidden', isSilent);
        el.iconVolOff.classList.toggle('hidden', !isSilent);
    }

    function toggleMute() {
        state.muted = !state.muted;
        if (!state.muted && state.volume === 0) {
            state.volume = 0.5;
        }
        applyVolume();
        saveSettings();
    }

    /* ---------------- Radio Actions ---------------- */

    function playRadioStation(radioId) {
        var filtered = getFilteredRadios();
        var queue = filtered.map(radioToTrack);
        var idx = queue.findIndex(function (t) { return t.id === radioId; });
        if (idx === -1) {
            var all = getAllRadios();
            queue = all.map(radioToTrack);
            idx = queue.findIndex(function (t) { return t.id === radioId; });
        }
        if (idx === -1) return;

        state.playingSource = 'radio';
        state.playingQueue = queue;
        if (state.shuffle) {
            state.currentIndex = idx;
            rebuildShuffleOrder(true);
        }
        loadTrackAt(idx, true);
    }

    function addCustomRadio(e) {
        e.preventDefault();
        var url = el.radioUrlInput.value.trim();
        var name = el.radioNameInput.value.trim();
        var category = el.radioCatInput.value;
        var lang = el.radioLangInput.value;

        if (!isValidHttpUrl(url)) {
            showBanner('Enter a valid http:// or https:// stream URL.');
            return;
        }

        if (!name) {
            try {
                name = new URL(url).hostname;
            } catch (err) {
                name = 'Custom Radio';
            }
        }

        var item = {
            id: 'custom-radio-' + Date.now(),
            name: name,
            genre: 'Custom Stream',
            category: category,
            lang: lang,
            url: url,
            streamType: HLS_RE.test(url) ? 'hls' : 'audio',
            isCustom: true
        };

        state.customRadios.unshift(item);
        saveCustomRadios();

        el.radioNameInput.value = '';
        el.radioUrlInput.value = '';
        el.formAddRadio.classList.add('hidden');

        state.categoryFilter = 'All';
        state.langFilter = 'All';
        state.searchQuery = '';
        el.searchInput.value = '';
        state.activeTab = 'radio';

        renderAll();
        playRadioStation(item.id);
    }

    function deleteCustomRadio(radioId) {
        var wasPlayingThis = state.playingSource === 'radio' && state.playingId === radioId;
        state.customRadios = state.customRadios.filter(function (r) { return r.id !== radioId; });
        saveCustomRadios();
        if (wasPlayingThis) {
            stopAudio();
            state.playingQueue = [];
            state.currentIndex = -1;
            state.playingId = null;
            updateNowPlayingUI();
        }
        renderAll();
    }

    /* ---------------- Podcast RSS & Actions ---------------- */

    function getXmlText(parent, tagName) {
        var nodes = parent.getElementsByTagName(tagName);
        if (nodes && nodes.length > 0 && nodes[0].textContent) {
            return nodes[0].textContent.trim();
        }
        return '';
    }

    function parseRssXml(xmlText, show) {
        var parser = new DOMParser();
        var doc = parser.parseFromString(xmlText, 'application/xml');
        if (doc.querySelector('parsererror')) {
            throw new Error('Invalid RSS XML');
        }

        var channelTitle = '';
        var channel = doc.getElementsByTagName('channel')[0];
        if (channel) {
            channelTitle = getXmlText(channel, 'title');
        }

        var items = doc.getElementsByTagName('item');
        var episodes = [];
        for (var i = 0; i < items.length && episodes.length < MAX_EPISODES; i++) {
            var item = items[i];
            var enc = item.getElementsByTagName('enclosure')[0];
            if (!enc) continue;
            var audioUrl = enc.getAttribute('url');
            if (!audioUrl) continue;

            var epTitle = getXmlText(item, 'title') || ('Episode ' + (episodes.length + 1));
            var pubDate = formatDateShort(getXmlText(item, 'pubDate'));
            var duration = getXmlText(item, 'itunes:duration');

            episodes.push({
                id: show.id + '-ep-' + i,
                title: epTitle,
                artist: show.name || channelTitle || show.author || 'Podcast',
                album: show.name || channelTitle || 'Podcast',
                pubDate: pubDate,
                duration: duration,
                url: audioUrl,
                streamType: HLS_RE.test(audioUrl) ? 'hls' : 'audio',
                isLive: false,
                source: 'podcast',
                sourceLabel: 'PODCAST'
            });
        }

        return { channelTitle: channelTitle, episodes: episodes };
    }

    function fetchPodcastEpisodes(show, forceRefresh) {
        if (show.kind === 'audio' || AUDIO_EXT_RE.test(show.url)) {
            return Promise.resolve({
                channelTitle: show.name,
                episodes: [{
                    id: show.id + '-ep-0',
                    title: show.name,
                    artist: show.author || 'Podcast Audio',
                    album: show.name,
                    pubDate: '',
                    duration: '',
                    url: show.url,
                    streamType: 'audio',
                    isLive: false,
                    source: 'podcast',
                    sourceLabel: 'PODCAST'
                }]
            });
        }

        if (!forceRefresh && state.podcastCache[show.id]) {
            return Promise.resolve({ channelTitle: show.name, episodes: state.podcastCache[show.id] });
        }

        return fetch(show.url)
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.text();
            })
            .then(function (xmlText) {
                var parsed = parseRssXml(xmlText, show);
                if (parsed.episodes.length === 0) throw new Error('No playable episodes found');
                return parsed;
            })
            .catch(function () {
                var proxyUrl = 'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(show.url);
                return fetch(proxyUrl)
                    .then(function (res) {
                        if (!res.ok) throw new Error('Proxy HTTP ' + res.status);
                        return res.json();
                    })
                    .then(function (data) {
                        if (!data || data.status !== 'ok' || !Array.isArray(data.items)) {
                            throw new Error('Could not parse RSS feed');
                        }
                        var channelTitle = (data.feed && data.feed.title) ? data.feed.title : '';
                        var episodes = data.items
                            .filter(function (it) { return it && it.enclosure && it.enclosure.link; })
                            .slice(0, MAX_EPISODES)
                            .map(function (it, i) {
                                return {
                                    id: show.id + '-ep-' + i,
                                    title: it.title || ('Episode ' + (i + 1)),
                                    artist: show.name || channelTitle || show.author || 'Podcast',
                                    album: show.name || channelTitle || 'Podcast',
                                    pubDate: formatDateShort(it.pubDate),
                                    duration: '',
                                    url: it.enclosure.link,
                                    streamType: 'audio',
                                    isLive: false,
                                    source: 'podcast',
                                    sourceLabel: 'PODCAST'
                                };
                            });
                        if (episodes.length === 0) throw new Error('No audio episodes found in feed');
                        return { channelTitle: channelTitle, episodes: episodes };
                    });
            });
    }

    function openPodcastShow(showId, forceRefresh) {
        var show = getAllPodcasts().find(function (p) { return p.id === showId; });
        if (!show) return;

        state.activeTab = 'podcast';
        state.activePodcastShow = show;
        state.activePodcastEpisodes = [];
        state.loadingEpisodes = true;
        state.searchQuery = '';
        el.searchInput.value = '';
        hideBanner();
        renderAll();

        fetchPodcastEpisodes(show, forceRefresh)
            .then(function (result) {
                // Ignore stale response if user navigated away or picked another show
                if (!state.activePodcastShow || state.activePodcastShow.id !== show.id) return;

                if (show.isCustom && show.autoNamed && result.channelTitle) {
                    show.name = result.channelTitle;
                    show.autoNamed = false;
                    saveCustomPodcasts();
                    result.episodes.forEach(function (ep) {
                        ep.artist = result.channelTitle;
                        ep.album = result.channelTitle;
                    });
                }

                state.podcastCache[show.id] = result.episodes;
                state.activePodcastEpisodes = result.episodes;
                state.loadingEpisodes = false;

                state.playingSource = 'podcast';
                state.playingQueue = result.episodes;
                if (state.shuffle) {
                    state.currentIndex = 0;
                    rebuildShuffleOrder(true);
                }
                loadTrackAt(0, true);
                renderAll();
            })
            .catch(function (err) {
                if (!state.activePodcastShow || state.activePodcastShow.id !== show.id) return;
                state.loadingEpisodes = false;
                state.activePodcastEpisodes = [];
                showBanner('Failed to load podcast: ' + (err && err.message ? err.message : 'Unknown error'));
                renderAll();
            });
    }

    function addCustomPodcast(e) {
        e.preventDefault();
        var url = el.podcastUrlInput.value.trim();
        var rawName = el.podcastNameInput.value.trim();
        var category = el.podcastCatInput.value;
        var lang = el.podcastLangInput.value;

        if (!isValidHttpUrl(url)) {
            showBanner('Enter a valid http:// or https:// RSS feed or audio URL.');
            return;
        }

        var isDirectAudio = AUDIO_EXT_RE.test(url);
        var autoNamed = !rawName;
        var name = rawName;
        if (!name) {
            try {
                var parsedUrl = new URL(url);
                name = isDirectAudio
                    ? decodeURIComponent(parsedUrl.pathname.split('/').pop() || parsedUrl.hostname)
                    : parsedUrl.hostname;
            } catch (err) {
                name = 'Custom Podcast';
            }
        }

        var item = {
            id: 'custom-pod-' + Date.now(),
            name: name,
            author: isDirectAudio ? 'Direct Audio' : 'Custom Feed',
            category: category,
            lang: lang,
            url: url,
            kind: isDirectAudio ? 'audio' : 'rss',
            autoNamed: autoNamed,
            isCustom: true
        };

        state.customPodcasts.unshift(item);
        saveCustomPodcasts();

        el.podcastNameInput.value = '';
        el.podcastUrlInput.value = '';
        el.formAddPodcast.classList.add('hidden');

        state.categoryFilter = 'All';
        state.langFilter = 'All';
        state.searchQuery = '';
        el.searchInput.value = '';

        openPodcastShow(item.id, true);
    }

    function deleteCustomPodcast(showId) {
        state.customPodcasts = state.customPodcasts.filter(function (p) { return p.id !== showId; });
        delete state.podcastCache[showId];
        saveCustomPodcasts();
        if (state.activePodcastShow && state.activePodcastShow.id === showId) {
            state.activePodcastShow = null;
            state.activePodcastEpisodes = [];
            if (state.playingSource === 'podcast') {
                stopAudio();
                state.playingQueue = [];
                state.currentIndex = -1;
                updateNowPlayingUI();
            }
        }
        renderAll();
    }

    /* ---------------- Local Files & Drag/Drop ---------------- */

    function isAudioFile(file) {
        if (!file) return false;
        if (file.type && file.type.indexOf('audio/') === 0) return true;
        return AUDIO_EXT_RE.test(file.name || '');
    }

    function addLocalFiles(fileItems) {
        var added = [];
        for (var i = 0; i < fileItems.length; i++) {
            var item = fileItems[i];
            var file = item.file || item;
            if (!isAudioFile(file)) continue;

            var relPath = item.relativePath || file.webkitRelativePath || '';
            var folder = '';
            if (relPath) {
                var normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
                var parts = normalized.split('/');
                if (parts.length > 1) {
                    folder = parts.slice(0, -1).join('/');
                }
            }
            var meta = parseArtistAndTitle(file.name, folder ? folder.split('/').pop() : '');
            added.push({
                id: 'local-' + Date.now() + '-' + i,
                title: meta.title,
                artist: meta.artist,
                folder: folder,
                album: folder || 'Local',
                sortKey: (relPath || file.name).toLowerCase(),
                url: URL.createObjectURL(file),
                streamType: 'audio',
                isLive: false,
                source: 'local',
                sourceLabel: 'LOCAL'
            });
        }

        if (added.length === 0) {
            showBanner('No supported audio files found.', 'info');
            return;
        }

        added.sort(function (a, b) {
            return a.sortKey.localeCompare(b.sortKey);
        });

        var prevCount = state.localTracks.length;
        var wasPlaying = state.isPlaying;
        state.localTracks = state.localTracks.concat(added);
        state.activeTab = 'local';
        state.searchQuery = '';
        el.searchInput.value = '';

        if (state.playingSource === 'local') {
            state.playingQueue = state.localTracks;
            if (state.shuffle) rebuildShuffleOrder(true);
        } else if (prevCount === 0 || !wasPlaying) {
            state.playingSource = 'local';
            state.playingQueue = state.localTracks;
            loadTrackAt(prevCount === 0 ? 0 : state.currentIndex, !wasPlaying);
        }

        renderAll();
    }

    function removeLocalTrack(index) {
        if (index < 0 || index >= state.localTracks.length) return;
        var removed = state.localTracks[index];
        if (removed && removed.url) URL.revokeObjectURL(removed.url);

        var wasPlayingLocal = state.playingSource === 'local';
        var wasPlaying = state.isPlaying;
        state.localTracks.splice(index, 1);

        if (wasPlayingLocal) {
            state.playingQueue = state.localTracks;
            if (state.localTracks.length === 0) {
                stopAudio();
                state.currentIndex = -1;
                el.audio.removeAttribute('src');
                el.audio.load();
                updateNowPlayingUI();
                updateMediaSession(null);
            } else if (index < state.currentIndex) {
                state.currentIndex--;
            } else if (index === state.currentIndex) {
                loadTrackAt(Math.min(index, state.localTracks.length - 1), wasPlaying);
            }
            if (state.shuffle) rebuildShuffleOrder(true);
        }

        renderAll();
    }

    function clearLocalTracks() {
        if (state.localTracks.length === 0) return;
        if (state.playingSource === 'local') {
            stopAudio();
            el.audio.removeAttribute('src');
            el.audio.load();
            state.playingQueue = [];
            state.currentIndex = -1;
            updateNowPlayingUI();
            updateMediaSession(null);
        }
        state.localTracks.forEach(function (track) {
            if (track && track.url) URL.revokeObjectURL(track.url);
        });
        state.localTracks = [];
        if (state.shuffle && state.playingSource === 'local') {
            state.shuffleOrder = [];
            state.shufflePos = -1;
        }
        renderAll();
    }

    function readAllEntries(dirReader) {
        return new Promise(function (resolve) {
            var collected = [];
            function readBatch() {
                dirReader.readEntries(function (entries) {
                    if (!entries || entries.length === 0) {
                        resolve(collected);
                    } else {
                        for (var i = 0; i < entries.length; i++) collected.push(entries[i]);
                        readBatch();
                    }
                }, function () {
                    resolve(collected);
                });
            }
            readBatch();
        });
    }

    function traverseEntry(entry, prefix) {
        return new Promise(function (resolve) {
            if (!entry) return resolve([]);
            if (entry.isFile) {
                entry.file(function (file) {
                    resolve([{ file: file, relativePath: prefix ? prefix + '/' + file.name : file.name }]);
                }, function () {
                    resolve([]);
                });
            } else if (entry.isDirectory) {
                var reader = entry.createReader();
                var nextPrefix = prefix ? prefix + '/' + entry.name : entry.name;
                readAllEntries(reader).then(function (entries) {
                    Promise.all(entries.map(function (child) {
                        return traverseEntry(child, nextPrefix);
                    })).then(function (nested) {
                        var flat = [];
                        nested.forEach(function (arr) { flat = flat.concat(arr); });
                        resolve(flat);
                    });
                });
            } else {
                resolve([]);
            }
        });
    }

    function handleDrop(e) {
        e.preventDefault();
        state.dragDepth = 0;
        el.dropOverlay.classList.add('hidden');
        el.dropOverlay.setAttribute('aria-hidden', 'true');
        var dt = e.dataTransfer;
        if (!dt) return;

        if (dt.items && dt.items.length > 0 && typeof dt.items[0].webkitGetAsEntry === 'function') {
            var entries = [];
            for (var i = 0; i < dt.items.length; i++) {
                var item = dt.items[i];
                if (item.kind === 'file') {
                    var entry = item.webkitGetAsEntry();
                    if (entry) entries.push(entry);
                }
            }
            if (entries.length > 0) {
                Promise.all(entries.map(function (en) { return traverseEntry(en, ''); }))
                    .then(function (results) {
                        var flat = [];
                        results.forEach(function (arr) { flat = flat.concat(arr); });
                        addLocalFiles(flat);
                    });
                return;
            }
        }
        if (dt.files && dt.files.length > 0) addLocalFiles(dt.files);
    }

    /* ---------------- Tab Switching ---------------- */

    function switchTab(tab) {
        if (tab === state.activeTab) return;
        state.activeTab = tab;
        state.searchQuery = '';
        el.searchInput.value = '';
        el.formAddRadio.classList.add('hidden');
        el.formAddPodcast.classList.add('hidden');
        hideBanner();
        renderAll();
    }

    /* ---------------- Rendering ---------------- */

    function updateNowPlayingUI() {
        var queue = state.playingQueue;
        if (state.currentIndex >= 0 && state.currentIndex < queue.length) {
            var t = queue[state.currentIndex];
            el.trackSourcePill.textContent = t.sourceLabel || 'AUDIO';
            el.trackSourcePill.classList.toggle('live', Boolean(t.isLive));
            el.trackTitle.textContent = t.title;
            el.trackArtist.textContent = t.artist || t.album || '';
            document.title = t.title + ' - Audio Web Player';
        } else {
            el.trackSourcePill.textContent = state.activeTab.toUpperCase();
            el.trackSourcePill.classList.remove('live');
            el.trackTitle.textContent = 'No track selected';
            el.trackArtist.innerHTML = '&nbsp;';
            document.title = 'Audio Web Player';
        }
    }

    function renderControlsState() {
        var loopLabels = {
            off: 'Loop: Off',
            all: 'Loop: All',
            one: 'Loop: One'
        };
        el.btnLoop.classList.toggle('active', state.loopMode !== 'off');
        el.loopOneDot.classList.toggle('hidden', state.loopMode !== 'one');
        el.btnLoop.setAttribute('title', loopLabels[state.loopMode] + ' (L)');
        el.chipLoop.textContent = loopLabels[state.loopMode];
        el.chipLoop.classList.toggle('on', state.loopMode !== 'off');

        el.btnShuffle.classList.toggle('active', state.shuffle);
        el.btnShuffle.setAttribute('aria-pressed', state.shuffle ? 'true' : 'false');
        el.chipShuffle.textContent = state.shuffle ? 'Shuffle: On' : 'Shuffle: Off';
        el.chipShuffle.classList.toggle('on', state.shuffle);
    }

    function renderTabsAndHeader() {
        el.countMp3.textContent = String(state.mp3Tracks.length);
        el.countLocal.textContent = String(state.localTracks.length);
        el.countRadio.textContent = String(getAllRadios().length);
        el.countPodcast.textContent = String(getAllPodcasts().length);

        var tabs = [
            [el.tabMp3, 'mp3'],
            [el.tabLocal, 'local'],
            [el.tabRadio, 'radio'],
            [el.tabPodcast, 'podcast']
        ];
        tabs.forEach(function (pair) {
            var active = state.activeTab === pair[1];
            pair[0].classList.toggle('active', active);
            pair[0].setAttribute('aria-selected', active ? 'true' : 'false');
        });

        var inEpisodeView = state.activeTab === 'podcast' && Boolean(state.activePodcastShow);

        el.actionsLocal.classList.toggle('hidden', state.activeTab !== 'local');
        el.btnClearLocal.classList.toggle('hidden', state.localTracks.length === 0);
        el.actionsRadio.classList.toggle('hidden', state.activeTab !== 'radio');
        el.actionsPodcast.classList.toggle('hidden', state.activeTab !== 'podcast');
        el.btnRefreshEpisodes.classList.toggle('hidden', !inEpisodeView);
        el.btnBackShows.classList.toggle('hidden', !inEpisodeView);

        var showFilters = state.activeTab === 'radio' || (state.activeTab === 'podcast' && !inEpisodeView);
        el.filterBar.classList.toggle('hidden', !showFilters);

        var catButtons = el.filterCategories.querySelectorAll('.pill');
        catButtons.forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-cat') === state.categoryFilter);
        });
        var langButtons = el.filterLangs.querySelectorAll('.pill');
        langButtons.forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-lang') === state.langFilter);
        });
    }

    function showEmpty(title, desc) {
        el.trackList.classList.add('hidden');
        el.emptyState.classList.remove('hidden');
        el.emptyTitle.textContent = title;
        el.emptyDesc.textContent = desc || '';
    }

    function renderTrackItems(tracks, sourceKey, isLocal) {
        var query = state.searchQuery.trim().toLowerCase();
        var filtered = [];
        for (var i = 0; i < tracks.length; i++) {
            var t = tracks[i];
            if (!query) {
                filtered.push({ track: t, index: i });
            } else {
                var hay = ((t.title || '') + ' ' + (t.artist || '') + ' ' + (t.folder || '')).toLowerCase();
                if (hay.indexOf(query) !== -1) filtered.push({ track: t, index: i });
            }
        }

        el.playlistCount.textContent = String(tracks.length);
        el.playlistMeta.classList.toggle('hidden', !query);
        el.playlistFilteredInfo.textContent = query ? (filtered.length + ' / ' + tracks.length) : '';
        el.playlistSubinfo.textContent = '';

        el.trackList.innerHTML = '';
        if (filtered.length === 0) {
            showEmpty(query ? 'No matches' : (isLocal ? 'No local files' : 'No MP3 tracks'), '');
            return;
        }

        el.trackList.classList.remove('hidden');
        el.emptyState.classList.add('hidden');

        var frag = document.createDocumentFragment();
        filtered.forEach(function (entry) {
            var t = entry.track;
            var idx = entry.index;
            var isCurrent = state.playingSource === sourceKey && state.playingId === t.id && state.currentIndex === idx;

            var li = document.createElement('li');
            li.className = 'track-item' + (isCurrent ? ' active' : '');

            var num = document.createElement('span');
            num.className = 'track-num';
            num.textContent = isCurrent && state.isPlaying ? '♪' : String(idx + 1);

            var info = document.createElement('div');
            info.className = 'track-info';

            var title = document.createElement('div');
            title.className = 'track-item-title';
            title.textContent = t.title;
            title.title = t.title;

            var sub = document.createElement('div');
            sub.className = 'track-item-sub';
            if (t.artist) {
                var artist = document.createElement('span');
                artist.className = 'track-item-artist';
                artist.textContent = t.artist;
                sub.appendChild(artist);
            }
            if (t.folder) sub.appendChild(createTag(t.folder, ''));
            if (t.pubDate) sub.appendChild(createTag(t.pubDate, ''));

            info.appendChild(title);
            info.appendChild(sub);

            var actions = document.createElement('div');
            actions.className = 'track-actions';
            if (t.duration) {
                var dur = document.createElement('span');
                dur.className = 'track-duration';
                dur.textContent = t.duration;
                actions.appendChild(dur);
            }
            if (isLocal) {
                var rm = document.createElement('button');
                rm.type = 'button';
                rm.className = 'track-remove';
                rm.setAttribute('aria-label', 'Remove');
                rm.textContent = '×';
                rm.addEventListener('click', function (ev) {
                    ev.stopPropagation();
                    removeLocalTrack(idx);
                });
                actions.appendChild(rm);
            }

            li.appendChild(num);
            li.appendChild(info);
            li.appendChild(actions);

            li.addEventListener('click', function () {
                if (isCurrent) {
                    togglePlay();
                } else {
                    state.playingSource = sourceKey;
                    state.playingQueue = tracks;
                    if (state.shuffle) {
                        state.currentIndex = idx;
                        rebuildShuffleOrder(true);
                    }
                    loadTrackAt(idx, true);
                }
            });
            frag.appendChild(li);
        });
        el.trackList.appendChild(frag);
    }

    function renderRadioList() {
        var radios = getFilteredRadios();
        var total = getAllRadios().length;
        el.playlistHeading.textContent = 'Radio';
        el.playlistCount.textContent = String(radios.length);
        el.playlistMeta.classList.toggle('hidden', radios.length === total);
        el.playlistSubinfo.textContent = '';
        el.playlistFilteredInfo.textContent = radios.length !== total ? (radios.length + ' / ' + total) : '';

        el.trackList.innerHTML = '';
        if (radios.length === 0) {
            showEmpty('No stations found', '');
            return;
        }

        el.trackList.classList.remove('hidden');
        el.emptyState.classList.add('hidden');

        var frag = document.createDocumentFragment();
        radios.forEach(function (r, idx) {
            var isCurrent = state.playingSource === 'radio' && state.playingId === r.id;
            var li = document.createElement('li');
            li.className = 'track-item' + (isCurrent ? ' active' : '');

            var num = document.createElement('span');
            num.className = 'track-num';
            num.textContent = isCurrent && state.isPlaying ? '♪' : String(idx + 1);

            var info = document.createElement('div');
            info.className = 'track-info';

            var title = document.createElement('div');
            title.className = 'track-item-title';
            title.textContent = r.name;
            title.title = r.name;

            var sub = document.createElement('div');
            sub.className = 'track-item-sub';
            if (r.genre) {
                var genre = document.createElement('span');
                genre.className = 'track-item-artist';
                genre.textContent = r.genre;
                sub.appendChild(genre);
            }
            sub.appendChild(createTag(r.category, categoryTagClass(r.category)));
            sub.appendChild(createTag(r.lang, ''));
            if (r.streamType === 'hls' || HLS_RE.test(r.url)) {
                sub.appendChild(createTag('HLS', 'tag-hls'));
            }
            if (r.isCustom) {
                sub.appendChild(createTag('Custom', 'tag-custom'));
            }
            info.appendChild(title);
            info.appendChild(sub);

            var actions = document.createElement('div');
            actions.className = 'track-actions';
            if (isCurrent && state.isPlaying) {
                actions.appendChild(createTag('LIVE', 'tag-live'));
            }
            if (r.isCustom) {
                var rm = document.createElement('button');
                rm.type = 'button';
                rm.className = 'track-remove';
                rm.setAttribute('aria-label', 'Delete station');
                rm.textContent = '×';
                rm.addEventListener('click', function (ev) {
                    ev.stopPropagation();
                    deleteCustomRadio(r.id);
                });
                actions.appendChild(rm);
            }

            li.appendChild(num);
            li.appendChild(info);
            li.appendChild(actions);

            li.addEventListener('click', function () {
                if (isCurrent) {
                    togglePlay();
                } else {
                    playRadioStation(r.id);
                }
            });
            frag.appendChild(li);
        });
        el.trackList.appendChild(frag);
    }

    function renderPodcastList() {
        if (state.activePodcastShow) {
            var show = state.activePodcastShow;
            el.playlistHeading.textContent = show.name;
            el.playlistMeta.classList.remove('hidden');
            el.playlistSubinfo.textContent = show.author || show.category;

            if (state.loadingEpisodes) {
                el.playlistCount.textContent = '...';
                el.playlistFilteredInfo.textContent = '';
                el.trackList.innerHTML = '';
                showEmpty('Loading episodes...', '');
                return;
            }
            renderTrackItems(state.activePodcastEpisodes, 'podcast', false);
            return;
        }

        var shows = getFilteredPodcasts();
        var total = getAllPodcasts().length;
        el.playlistHeading.textContent = 'Podcasts';
        el.playlistCount.textContent = String(shows.length);
        el.playlistMeta.classList.toggle('hidden', shows.length === total);
        el.playlistSubinfo.textContent = '';
        el.playlistFilteredInfo.textContent = shows.length !== total ? (shows.length + ' / ' + total) : '';

        el.trackList.innerHTML = '';
        if (shows.length === 0) {
            showEmpty('No podcasts found', '');
            return;
        }

        el.trackList.classList.remove('hidden');
        el.emptyState.classList.add('hidden');

        var frag = document.createDocumentFragment();
        shows.forEach(function (p, idx) {
            var isCurrentShow = state.playingSource === 'podcast' &&
                state.activePodcastShow && state.activePodcastShow.id === p.id;
            var li = document.createElement('li');
            li.className = 'track-item' + (isCurrentShow ? ' active' : '');

            var num = document.createElement('span');
            num.className = 'track-num';
            num.textContent = String(idx + 1);

            var info = document.createElement('div');
            info.className = 'track-info';

            var title = document.createElement('div');
            title.className = 'track-item-title';
            title.textContent = p.name;
            title.title = p.name;

            var sub = document.createElement('div');
            sub.className = 'track-item-sub';
            if (p.author) {
                var author = document.createElement('span');
                author.className = 'track-item-artist';
                author.textContent = p.author;
                sub.appendChild(author);
            }
            sub.appendChild(createTag(p.category, categoryTagClass(p.category)));
            sub.appendChild(createTag(p.lang, ''));
            sub.appendChild(createTag(p.kind === 'audio' ? 'AUDIO' : 'RSS', ''));
            if (p.isCustom) sub.appendChild(createTag('Custom', 'tag-custom'));

            info.appendChild(title);
            info.appendChild(sub);

            var actions = document.createElement('div');
            actions.className = 'track-actions';
            if (p.isCustom) {
                var rm = document.createElement('button');
                rm.type = 'button';
                rm.className = 'track-remove';
                rm.setAttribute('aria-label', 'Delete podcast');
                rm.textContent = '×';
                rm.addEventListener('click', function (ev) {
                    ev.stopPropagation();
                    deleteCustomPodcast(p.id);
                });
                actions.appendChild(rm);
            } else {
                var openIcon = document.createElement('span');
                openIcon.className = 'track-duration';
                openIcon.textContent = '›';
                actions.appendChild(openIcon);
            }

            li.appendChild(num);
            li.appendChild(info);
            li.appendChild(actions);

            li.addEventListener('click', function () {
                openPodcastShow(p.id, false);
            });
            frag.appendChild(li);
        });
        el.trackList.appendChild(frag);
    }

    function renderList() {
        if (state.activeTab === 'mp3') {
            el.playlistHeading.textContent = 'MP3';
            renderTrackItems(state.mp3Tracks, 'mp3', false);
        } else if (state.activeTab === 'local') {
            el.playlistHeading.textContent = 'Local';
            renderTrackItems(state.localTracks, 'local', true);
        } else if (state.activeTab === 'radio') {
            renderRadioList();
        } else {
            renderPodcastList();
        }
    }

    function renderAll() {
        renderTabsAndHeader();
        updateNowPlayingUI();
        renderControlsState();
        renderList();
    }

    /* ---------------- Event Bindings ---------------- */

    function bindEvents() {
        el.tabMp3.addEventListener('click', function () { switchTab('mp3'); });
        el.tabLocal.addEventListener('click', function () { switchTab('local'); });
        el.tabRadio.addEventListener('click', function () { switchTab('radio'); });
        el.tabPodcast.addEventListener('click', function () { switchTab('podcast'); });

        el.alertClose.addEventListener('click', hideBanner);

        el.btnPlay.addEventListener('click', togglePlay);
        el.btnPrev.addEventListener('click', playPrev);
        el.btnNext.addEventListener('click', function () { playNext(false); });
        el.btnStop.addEventListener('click', stopAudio);
        el.btnLoop.addEventListener('click', cycleLoopMode);
        el.btnShuffle.addEventListener('click', toggleShuffle);
        el.btnMute.addEventListener('click', toggleMute);

        el.seekBar.addEventListener('input', function () {
            if (state.isLive) return;
            state.isSeeking = true;
            var dur = el.audio.duration;
            if (isFinite(dur) && dur > 0) {
                var val = parseFloat(el.seekBar.value);
                el.currentTime.textContent = formatTime((val / 100) * dur);
                updateRangeFill(el.seekBar, val / 100);
            }
        });
        el.seekBar.addEventListener('change', function () {
            if (state.isLive) return;
            var dur = el.audio.duration;
            if (isFinite(dur) && dur > 0) {
                el.audio.currentTime = (parseFloat(el.seekBar.value) / 100) * dur;
            }
            state.isSeeking = false;
        });

        el.volumeBar.addEventListener('input', function () {
            state.volume = parseFloat(el.volumeBar.value);
            if (state.volume > 0 && state.muted) state.muted = false;
            applyVolume();
            saveSettings();
        });

        // Local controls
        el.btnAddFiles.addEventListener('click', function () { el.inputFiles.value = ''; el.inputFiles.click(); });
        el.btnAddFolder.addEventListener('click', function () { el.inputFolder.value = ''; el.inputFolder.click(); });
        el.btnClearLocal.addEventListener('click', clearLocalTracks);
        el.inputFiles.addEventListener('change', function () {
            if (el.inputFiles.files && el.inputFiles.files.length > 0) addLocalFiles(el.inputFiles.files);
        });
        el.inputFolder.addEventListener('change', function () {
            if (el.inputFolder.files && el.inputFolder.files.length > 0) addLocalFiles(el.inputFolder.files);
        });

        // Radio form
        el.btnToggleRadioForm.addEventListener('click', function () {
            el.formAddRadio.classList.toggle('hidden');
            if (!el.formAddRadio.classList.contains('hidden')) el.radioUrlInput.focus();
        });
        el.btnCancelRadio.addEventListener('click', function () { el.formAddRadio.classList.add('hidden'); });
        el.formAddRadio.addEventListener('submit', addCustomRadio);

        // Podcast form & episode navigation
        el.btnTogglePodcastForm.addEventListener('click', function () {
            el.formAddPodcast.classList.toggle('hidden');
            if (!el.formAddPodcast.classList.contains('hidden')) el.podcastUrlInput.focus();
        });
        el.btnCancelPodcast.addEventListener('click', function () { el.formAddPodcast.classList.add('hidden'); });
        el.formAddPodcast.addEventListener('submit', addCustomPodcast);
        el.btnBackShows.addEventListener('click', function () {
            state.activePodcastShow = null;
            state.searchQuery = '';
            el.searchInput.value = '';
            renderAll();
        });
        el.btnRefreshEpisodes.addEventListener('click', function () {
            if (state.activePodcastShow) openPodcastShow(state.activePodcastShow.id, true);
        });

        // Filter pills
        el.filterCategories.addEventListener('click', function (e) {
            var btn = e.target.closest('.pill');
            if (!btn) return;
            state.categoryFilter = btn.getAttribute('data-cat');
            renderAll();
        });
        el.filterLangs.addEventListener('click', function (e) {
            var btn = e.target.closest('.pill');
            if (!btn) return;
            state.langFilter = btn.getAttribute('data-lang');
            renderAll();
        });

        // Search
        el.searchInput.addEventListener('input', function () {
            state.searchQuery = el.searchInput.value;
            renderList();
        });

        // Audio element events
        el.audio.addEventListener('play', function () {
            setPlayingUI(true);
            renderList();
        });
        el.audio.addEventListener('pause', function () {
            setPlayingUI(false);
            renderList();
        });
        el.audio.addEventListener('loadedmetadata', function () {
            if (state.isLive || !isFinite(el.audio.duration)) {
                el.seekBar.disabled = true;
                el.currentTime.textContent = 'LIVE';
                el.totalTime.textContent = 'STREAM';
                updateRangeFill(el.seekBar, 1);
            } else {
                el.seekBar.disabled = false;
                el.totalTime.textContent = formatTime(el.audio.duration);
            }
        });
        el.audio.addEventListener('timeupdate', function () {
            if (state.isSeeking || state.isLive) return;
            var dur = el.audio.duration;
            var cur = el.audio.currentTime;
            if (!isFinite(dur) || dur <= 0) {
                el.currentTime.textContent = formatTime(cur);
                return;
            }
            el.currentTime.textContent = formatTime(cur);
            el.seekBar.value = String((cur / dur) * 100);
            updateRangeFill(el.seekBar, cur / dur);
            el.totalTime.textContent = formatTime(dur);
        });
        el.audio.addEventListener('ended', function () {
            playNext(true);
        });
        el.audio.addEventListener('error', function () {
            if (!el.audio.src && !state.hls) return;
            var track = state.playingQueue[state.currentIndex];
            var name = track ? track.title : 'audio';
            setPlayingUI(false);
            showBanner('Unable to play: ' + name);
        });

        // Full-page Drag & Drop
        document.addEventListener('dragenter', function (e) {
            if (e.dataTransfer && e.dataTransfer.types && e.dataTransfer.types.indexOf('Files') !== -1) {
                e.preventDefault();
                state.dragDepth++;
                el.dropOverlay.classList.remove('hidden');
                el.dropOverlay.setAttribute('aria-hidden', 'false');
            }
        });
        document.addEventListener('dragover', function (e) {
            if (e.dataTransfer && e.dataTransfer.types && e.dataTransfer.types.indexOf('Files') !== -1) {
                e.preventDefault();
            }
        });
        document.addEventListener('dragleave', function () {
            if (state.dragDepth > 0) {
                state.dragDepth--;
                if (state.dragDepth === 0) {
                    el.dropOverlay.classList.add('hidden');
                    el.dropOverlay.setAttribute('aria-hidden', 'true');
                }
            }
        });
        document.addEventListener('drop', handleDrop);

        // Keyboard shortcuts
        document.addEventListener('keydown', function (e) {
            var target = e.target;
            var tag = target && target.tagName ? target.tagName.toLowerCase() : '';
            if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
            if (e.ctrlKey || e.metaKey || e.altKey) return;

            var key = e.key;
            if (key === ' ') {
                if (tag === 'button') return;
                e.preventDefault();
                togglePlay();
            } else if (key === 'ArrowLeft' && !state.isLive) {
                e.preventDefault();
                if (isFinite(el.audio.duration)) el.audio.currentTime = Math.max(0, el.audio.currentTime - 5);
            } else if (key === 'ArrowRight' && !state.isLive) {
                e.preventDefault();
                if (isFinite(el.audio.duration)) el.audio.currentTime = Math.min(el.audio.duration, el.audio.currentTime + 5);
            } else if (key === 'ArrowUp') {
                e.preventDefault();
                state.muted = false;
                state.volume = Math.min(1, Math.round((state.volume + 0.05) * 100) / 100);
                applyVolume();
                saveSettings();
            } else if (key === 'ArrowDown') {
                e.preventDefault();
                state.volume = Math.max(0, Math.round((state.volume - 0.05) * 100) / 100);
                applyVolume();
                saveSettings();
            } else if (key === 'n' || key === 'N') {
                playNext(false);
            } else if (key === 'p' || key === 'P') {
                playPrev();
            } else if (key === 'l' || key === 'L') {
                cycleLoopMode();
            } else if (key === 's' || key === 'S' || key === 'r' || key === 'R') {
                toggleShuffle();
            } else if (key === 'm' || key === 'M') {
                toggleMute();
            }
        });

        // Media Session API
        if ('mediaSession' in navigator) {
            try {
                navigator.mediaSession.setActionHandler('play', playAudio);
                navigator.mediaSession.setActionHandler('pause', pauseAudio);
                navigator.mediaSession.setActionHandler('stop', stopAudio);
                navigator.mediaSession.setActionHandler('previoustrack', playPrev);
                navigator.mediaSession.setActionHandler('nexttrack', function () { playNext(false); });
                navigator.mediaSession.setActionHandler('seekto', function (details) {
                    if (!state.isLive && details && typeof details.seekTime === 'number' && isFinite(el.audio.duration)) {
                        el.audio.currentTime = Math.max(0, Math.min(el.audio.duration, details.seekTime));
                    }
                });
            } catch (err) {
                // ignore
            }
        }
    }

    function init() {
        loadSettings();
        loadCustomItems();
        applyVolume();
        bindEvents();
        renderAll();
        loadMp3Playlist();
        loadCatalog();
    }

    init();
})();
