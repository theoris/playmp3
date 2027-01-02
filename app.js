(function () {
    'use strict';

    var AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|flac|aac|opus)(\?|#|$)/i;
    var HLS_RE = /\.m3u8(\?|#|$)/i;
    var SETTINGS_KEY = 'app33_player_settings_v1';
    var CUSTOM_RADIOS_KEY = 'app33_custom_radios_v1';
    var CUSTOM_PODCASTS_KEY = 'app33_custom_podcasts_v1';
    var FAVORITES_KEY = 'app33_favorites_v1';
    var REMOVED_ITEMS_KEY = 'app33_removed_items_v1';
    var OVERRIDES_KEY = 'app33_item_overrides_v1';
    var HISTORY_KEY = 'app33_radio_history_v1';
    var MAX_EPISODES = 50;
    var MAX_HISTORY = 100;
    var LAMEJS_CDN = 'https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js';
    var lameLoadPromise = null;

    var LANG_NAMES = {
        All: 'All Languages',
        EN: 'English',
        TH: 'Thai',
        JP: 'Japanese',
        ZH: 'Chinese',
        ES: 'Spanish',
        FR: 'French',
        RU: 'Russian',
        AR: 'Arabic',
        KR: 'Korean',
        LA: 'Lao',
        MM: 'Myanmar (Burmese)',
        VN: 'Vietnamese',
        TR: 'Turkish',
        MN: 'Mongolian',
        IN: 'Indian',
        Other: 'Other'
    };

    var GENRE_MATCHERS = {
        Pop: /pop|hits|bollywood|chanson|tarab|bolero/i,
        Rock: /rock|alternative/i,
        Country: /country|americana/i,
        Rap: /rap|hip-hop|hiphop|g-funk|r&b/i,
        Reggae: /reggae|dub|dancehall/i,
        Instrumental: /instrumental|piano|guitar|classical|acoustic/i,
        Jazz: /jazz|blues/i,
        Chill: /chill|lounge|mellow|ambient|lo-fi|synthwave|focus|easy/i,
        Electronic: /electronic|dance|house|eurodance|dj|beats/i,
        Indie: /indie|folk|culture|eclectic/i,
        Oldies: /oldies|\bclassic\b|classics|retro|70s|80s|90s/i,
        News: /news|talk|knowledge|docs|analysis|public radio|dhamma|philosophy/i
    };

    var SKINS = [
        { id: 'midnight', name: 'Midnight Studio', type: 'Dark Glass', colors: ['#0b0e14', '#151b28', '#38bdf8', '#818cf8'] },
        { id: 'winamp', name: 'Retro Winamp', type: 'Classic Retro', colors: ['#15171c', '#252830', '#39ff14', '#facc15'] },
        { id: 'vinyl-warm', name: 'Warm Vinyl', type: 'Analog Wood', colors: ['#18110c', '#291c14', '#e0a960', '#c96f43'] },
        { id: 'cyberpunk', name: 'Neon Cyberpunk', type: 'Neon Glow', colors: ['#080412', '#130a24', '#00f0ff', '#ff2ebd'] },
        { id: 'nordic-light', name: 'Nordic Light', type: 'Clean Light', colors: ['#eef2f7', '#ffffff', '#0284c7', '#4f46e5'] },
        { id: 'sakura', name: 'Sakura Blossom', type: 'Pastel Light', colors: ['#fdf2f6', '#fffafd', '#db2777', '#a855f7'] },
        { id: 'matcha', name: 'Matcha Zen', type: 'Botanical Light', colors: ['#f1f5ed', '#fcfdf9', '#15803d', '#65a30d'] },
        { id: 'sunset', name: 'Synthwave Sunset', type: 'Twilight', colors: ['#170e22', '#2a162e', '#fb923c', '#f43f5e'] },
        { id: 'ocean', name: 'Deep Ocean', type: 'Aqua Dark', colors: ['#04121d', '#081e2e', '#2dd4bf', '#0ea5e9'] },
        { id: 'monochrome', name: 'Studio Mono', type: 'Minimal', colors: ['#0a0a0a', '#141414', '#f5f5f5', '#ef4444'] },
        { id: 'amber-crt', name: 'Amber CRT', type: 'Phosphor CRT', colors: ['#0c0904', '#161006', '#fbbf24', '#ea580c'] },
        { id: 'royal-gold', name: 'Obsidian Gold', type: 'Luxury Dark', colors: ['#08080a', '#121116', '#d4af37', '#f3e09f'] }
    ];

    var state = {
        mp3Tracks: [],
        localTracks: [],
        catalogRadios: [],
        customRadios: [],
        catalogPodcasts: [],
        customPodcasts: [],
        favorites: [],              // persisted non-local favorite records
        sessionLocalFavKeys: {},    // favKey -> true (in-memory only)
        removedItems: { radios: [], podcasts: [], mp3: [] },
        itemOverrides: {},          // key -> partial edited fields
        editContext: null,
        podcastCache: {},           // showId -> episodes[]
        drawerOpen: false,
        activeTab: 'mp3',           // 'mp3' | 'radio' | 'podcast' | 'love'
        mp3Subtab: 'github',        // 'github' | 'local'
        activePodcastShow: null,
        activePodcastEpisodes: [],
        loadingEpisodes: false,
        playingSource: null,        // 'mp3' | 'local' | 'radio' | 'podcast'
        playingId: null,
        playingQueue: [],
        currentIndex: -1,
        isPlaying: false,
        isLive: false,
        liveNowPlaying: '',
        liveArtist: '',
        liveTitle: '',
        liveAlbum: '',
        liveYear: '',
        liveArtwork: '',
        liveQuality: '',
        nowPlayingTimer: null,
        nowPlayingToken: 0,
        nowPlayingCooldownUntil: 0,
        lyricsOpen: false,
        lyricsCache: {},
        lyricsOverrideQuery: null,
        metaCache: {},
        radioHistory: [],
        loopMode: 'off',            // 'off' | 'all' | 'one'
        shuffle: false,
        shuffleOrder: [],
        shufflePos: -1,
        volume: 0.85,
        muted: false,
        skin: 'midnight',
        categoryFilter: 'All',      // 'All' | 'Music' | 'Knowledge' | 'Custom'
        langFilter: 'All',          // 'All' | 'EN' | 'TH' | 'JP' | 'ZH' | 'ES' | 'FR' | 'RU' | 'AR'
        genreFilter: 'All',
        filtersExpanded: window.innerWidth > 640,
        loveTypeFilter: 'All',      // 'All' | 'mp3' | 'radio' | 'podcast' | 'local'
        searchQuery: '',
        isSeeking: false,
        dragDepth: 0,
        hls: null,
        recording: {
            active: false,
            busy: false,
            stream: null,
            ownsTracks: false,
            audioCtx: null,
            sourceNode: null,
            processorNode: null,
            gainNode: null,
            encoder: null,
            mp3Chunks: [],
            sampleRate: 44100,
            samplesEncoded: 0,
            timer: null,
            meta: null,
            pendingChunks: null,
            pendingDuration: 0,
            pendingArtworkUrl: ''
        }
    };

    var el = {
        audio: document.getElementById('audio'),
        playerCard: document.getElementById('player-card'),
        btnOpenSkins: document.getElementById('btn-open-skins'),
        currentSkinLabel: document.getElementById('current-skin-label'),
        skinModal: document.getElementById('skin-modal'),
        skinModalBackdrop: document.getElementById('skin-modal-backdrop'),
        btnCloseSkins: document.getElementById('btn-close-skins'),
        skinGrid: document.getElementById('skin-grid'),
        alertBanner: document.getElementById('alert-banner'),
        alertText: document.getElementById('alert-text'),
        alertClose: document.getElementById('alert-close'),
        trackSourcePill: document.getElementById('track-source-pill'),
        discWrap: document.getElementById('disc-wrap'),
        discLabelArt: document.getElementById('disc-label-art'),
        btnArtworkThumb: document.getElementById('btn-artwork-thumb'),
        liveArtworkImg: document.getElementById('live-artwork-img'),
        trackTitle: document.getElementById('track-title'),
        btnFavCurrent: document.getElementById('btn-fav-current'),
        trackArtist: document.getElementById('track-artist'),
        liveTrackBox: document.getElementById('live-track-box'),
        liveTrackTitle: document.getElementById('live-track-title'),
        liveTrackArtist: document.getElementById('live-track-artist'),
        liveAlbumMeta: document.getElementById('live-album-meta'),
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
        chipQuality: document.getElementById('chip-quality'),
        btnLyrics: document.getElementById('btn-lyrics'),
        btnRecord: document.getElementById('btn-record'),
        btnRecordLabel: document.getElementById('btn-record-label'),
        lyricsPanel: document.getElementById('lyrics-panel'),
        lyricsHeading: document.getElementById('lyrics-heading'),
        lyricsTrackLabel: document.getElementById('lyrics-track-label'),
        btnCloseLyrics: document.getElementById('btn-close-lyrics'),
        lyricsBody: document.getElementById('lyrics-body'),
        lyricsLinks: document.getElementById('lyrics-links'),
        launchMp3: document.getElementById('launch-mp3'),
        launchRadio: document.getElementById('launch-radio'),
        launchPodcast: document.getElementById('launch-podcast'),
        launchLove: document.getElementById('launch-love'),
        launchHistory: document.getElementById('launch-history'),
        launchCountMp3: document.getElementById('launch-count-mp3'),
        launchCountRadio: document.getElementById('launch-count-radio'),
        launchCountPodcast: document.getElementById('launch-count-podcast'),
        launchCountLove: document.getElementById('launch-count-love'),
        launchCountHistory: document.getElementById('launch-count-history'),
        drawerBackdrop: document.getElementById('drawer-backdrop'),
        libraryDrawer: document.getElementById('library-drawer'),
        btnRestoreDefaults: document.getElementById('btn-restore-defaults'),
        btnCloseDrawer: document.getElementById('btn-close-drawer'),
        tabMp3: document.getElementById('tab-mp3'),
        tabRadio: document.getElementById('tab-radio'),
        tabPodcast: document.getElementById('tab-podcast'),
        tabLove: document.getElementById('tab-love'),
        tabHistory: document.getElementById('tab-history'),
        countMp3: document.getElementById('count-mp3'),
        countRadio: document.getElementById('count-radio'),
        countPodcast: document.getElementById('count-podcast'),
        countLove: document.getElementById('count-love'),
        countHistory: document.getElementById('count-history'),
        mp3Subtabs: document.getElementById('mp3-subtabs'),
        subtabGithub: document.getElementById('subtab-github'),
        subtabLocal: document.getElementById('subtab-local'),
        countGithub: document.getElementById('count-github'),
        countLocal: document.getElementById('count-local'),
        btnBackShows: document.getElementById('btn-back-shows'),
        playlistHeading: document.getElementById('playlist-heading'),
        playlistCount: document.getElementById('playlist-count'),
        actionsLocal: document.getElementById('actions-local'),
        actionsRadio: document.getElementById('actions-radio'),
        actionsPodcast: document.getElementById('actions-podcast'),
        actionsHistory: document.getElementById('actions-history'),
        btnClearHistory: document.getElementById('btn-clear-history'),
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
        btnToggleFilters: document.getElementById('btn-toggle-filters'),
        filterActiveCount: document.getElementById('filter-active-count'),
        activeFilterSummary: document.getElementById('active-filter-summary'),
        filterCategories: document.getElementById('filter-categories'),
        filterLangs: document.getElementById('filter-langs'),
        filterGenres: document.getElementById('filter-genres'),
        loveFilterBar: document.getElementById('love-filter-bar'),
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
        dropOverlay: document.getElementById('drop-overlay'),
        editModal: document.getElementById('edit-modal'),
        editModalBackdrop: document.getElementById('edit-modal-backdrop'),
        btnCloseEdit: document.getElementById('btn-close-edit'),
        btnCancelEdit: document.getElementById('btn-cancel-edit'),
        formEditItem: document.getElementById('form-edit-item'),
        editNameInput: document.getElementById('edit-name-input'),
        editSubInput: document.getElementById('edit-sub-input'),
        editUrlInput: document.getElementById('edit-url-input'),
        btnCopyEditUrl: document.getElementById('btn-copy-edit-url'),
        editMetaRow: document.getElementById('edit-meta-row'),
        editCatInput: document.getElementById('edit-cat-input'),
        editLangInput: document.getElementById('edit-lang-input'),
        artworkModal: document.getElementById('artwork-modal'),
        artworkModalBackdrop: document.getElementById('artwork-modal-backdrop'),
        btnCloseArtwork: document.getElementById('btn-close-artwork'),
        artworkModalTitle: document.getElementById('artwork-modal-title'),
        artworkModalSub: document.getElementById('artwork-modal-sub'),
        artworkModalImg: document.getElementById('artwork-modal-img'),
        recordModal: document.getElementById('record-modal'),
        recordModalBackdrop: document.getElementById('record-modal-backdrop'),
        btnCloseRecord: document.getElementById('btn-close-record'),
        recordModalMeta: document.getElementById('record-modal-meta'),
        formSaveRecord: document.getElementById('form-save-record'),
        recTitleInput: document.getElementById('rec-title-input'),
        recArtistInput: document.getElementById('rec-artist-input'),
        recAlbumInput: document.getElementById('rec-album-input'),
        recYearInput: document.getElementById('rec-year-input'),
        recFilenameInput: document.getElementById('rec-filename-input'),
        btnDiscardRecord: document.getElementById('btn-discard-record'),
        btnSaveRecord: document.getElementById('btn-save-record')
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
        if (typeof parsed.skin === 'string' && SKINS.some(function (s) { return s.id === parsed.skin; })) {
            state.skin = parsed.skin;
        }
    }

    function saveSettings() {
        writeJsonStorage(SETTINGS_KEY, {
            volume: state.volume,
            muted: state.muted,
            loopMode: state.loopMode,
            shuffle: state.shuffle,
            skin: state.skin
        });
    }

    function loadCustomItems() {
        var radios = readJsonStorage(CUSTOM_RADIOS_KEY, []);
        var podcasts = readJsonStorage(CUSTOM_PODCASTS_KEY, []);
        var favs = readJsonStorage(FAVORITES_KEY, []);
        var removed = readJsonStorage(REMOVED_ITEMS_KEY, {});
        var overrides = readJsonStorage(OVERRIDES_KEY, {});
        state.customRadios = Array.isArray(radios) ? radios.map(function (r) {
            return Object.assign({}, r, { isCustom: true });
        }) : [];
        state.customPodcasts = Array.isArray(podcasts) ? podcasts.map(function (p) {
            return Object.assign({}, p, { isCustom: true });
        }) : [];
        state.favorites = Array.isArray(favs) ? favs.filter(function (f) {
            return f && typeof f.favKey === 'string' && f.type !== 'local';
        }) : [];
        state.removedItems = {
            radios: Array.isArray(removed && removed.radios) ? removed.radios : [],
            podcasts: Array.isArray(removed && removed.podcasts) ? removed.podcasts : [],
            mp3: Array.isArray(removed && removed.mp3) ? removed.mp3 : []
        };
        state.itemOverrides = (overrides && typeof overrides === 'object' && !Array.isArray(overrides)) ? overrides : {};
        var history = readJsonStorage(HISTORY_KEY, []);
        state.radioHistory = Array.isArray(history) ? history : [];
    }

    function saveCustomRadios() { writeJsonStorage(CUSTOM_RADIOS_KEY, state.customRadios); }
    function saveCustomPodcasts() { writeJsonStorage(CUSTOM_PODCASTS_KEY, state.customPodcasts); }
    function saveFavorites() { writeJsonStorage(FAVORITES_KEY, state.favorites); }
    function saveRemovedItems() { writeJsonStorage(REMOVED_ITEMS_KEY, state.removedItems); }
    function saveItemOverrides() { writeJsonStorage(OVERRIDES_KEY, state.itemOverrides); }
    function saveRadioHistory() { writeJsonStorage(HISTORY_KEY, state.radioHistory); }

    function hasCatalogChanges() {
        return state.removedItems.radios.length > 0 ||
            state.removedItems.podcasts.length > 0 ||
            state.removedItems.mp3.length > 0 ||
            Object.keys(state.itemOverrides).length > 0;
    }

    function restoreDefaults() {
        state.removedItems = { radios: [], podcasts: [], mp3: [] };
        state.itemOverrides = {};
        saveRemovedItems();
        saveItemOverrides();
        if (state.playingSource === 'mp3') {
            state.playingQueue = getVisibleMp3Tracks();
        }
        showBanner('Catalog defaults restored.', 'info');
        renderAll();
    }

    /* ---------------- Skins ---------------- */

    function applySkin(skinId, persist) {
        var found = SKINS.find(function (s) { return s.id === skinId; }) || SKINS[0];
        state.skin = found.id;
        document.documentElement.setAttribute('data-skin', found.id);
        el.currentSkinLabel.textContent = found.name;
        if (persist) saveSettings();
        var cards = el.skinGrid.querySelectorAll('.skin-card');
        cards.forEach(function (card) {
            card.classList.toggle('active', card.getAttribute('data-skin-id') === found.id);
        });
    }

    function renderSkinGrid() {
        el.skinGrid.innerHTML = '';
        var frag = document.createDocumentFragment();
        SKINS.forEach(function (skin) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'skin-card' + (skin.id === state.skin ? ' active' : '');
            btn.setAttribute('data-skin-id', skin.id);

            var swatch = document.createElement('div');
            swatch.className = 'skin-swatch';
            skin.colors.forEach(function (hex) {
                var s = document.createElement('span');
                s.style.background = hex;
                swatch.appendChild(s);
            });

            var name = document.createElement('span');
            name.className = 'skin-name';
            name.textContent = skin.name;

            var type = document.createElement('span');
            type.className = 'skin-type';
            type.textContent = skin.type;

            btn.appendChild(swatch);
            btn.appendChild(name);
            btn.appendChild(type);

            btn.addEventListener('click', function () {
                applySkin(skin.id, true);
            });
            frag.appendChild(btn);
        });
        el.skinGrid.appendChild(frag);
    }

    function openSkinModal() {
        renderSkinGrid();
        el.skinModal.classList.remove('hidden');
    }

    function closeSkinModal() {
        el.skinModal.classList.add('hidden');
    }

    /* ---------------- Favorites (Love) ---------------- */

    function getAllFavoriteEntries() {
        var localEntries = [];
        state.localTracks.forEach(function (t) {
            var key = 'local:' + t.id;
            if (state.sessionLocalFavKeys[key]) {
                localEntries.push({
                    favKey: key,
                    type: 'local',
                    id: t.id,
                    title: t.title,
                    subtitle: t.artist || t.folder || 'Local Audio',
                    url: t.url,
                    lang: '',
                    category: 'Local'
                });
            }
        });
        return localEntries.concat(state.favorites);
    }

    function isFavorited(favKey) {
        if (!favKey) return false;
        if (favKey.indexOf('local:') === 0) {
            return Boolean(state.sessionLocalFavKeys[favKey]);
        }
        return state.favorites.some(function (f) { return f.favKey === favKey; });
    }

    function toggleFavorite(entry) {
        if (!entry || !entry.favKey) return;
        if (entry.type === 'local') {
            if (state.sessionLocalFavKeys[entry.favKey]) {
                delete state.sessionLocalFavKeys[entry.favKey];
            } else {
                state.sessionLocalFavKeys[entry.favKey] = true;
            }
        } else {
            var idx = state.favorites.findIndex(function (f) { return f.favKey === entry.favKey; });
            if (idx >= 0) {
                state.favorites.splice(idx, 1);
            } else {
                state.favorites.unshift(Object.assign({}, entry, { addedAt: Date.now() }));
            }
            saveFavorites();
        }
        updateFavCurrentButton();
        renderCounts();
        if (state.drawerOpen) renderList();
    }

    function getFavEntryForTrack(track) {
        if (!track) return null;
        if (track.source === 'mp3') {
            return {
                favKey: 'mp3:' + track.url,
                type: 'mp3',
                id: track.id,
                title: track.title,
                subtitle: track.artist || track.folder || 'MP3',
                url: track.url,
                category: track.folder || 'MP3',
                lang: ''
            };
        }
        if (track.source === 'local') {
            return {
                favKey: 'local:' + track.id,
                type: 'local',
                id: track.id,
                title: track.title,
                subtitle: track.artist || track.folder || 'Local Audio',
                url: track.url,
                category: 'Local',
                lang: ''
            };
        }
        if (track.source === 'radio') {
            return {
                favKey: 'radio:' + track.url,
                type: 'radio',
                id: track.id,
                title: track.title,
                subtitle: track.artist || 'Radio',
                url: track.url,
                streamType: track.streamType || 'audio',
                category: track.category || 'Music',
                lang: track.lang || ''
            };
        }
        if (track.source === 'podcast') {
            return {
                favKey: 'episode:' + track.url,
                type: 'podcast',
                subtype: 'episode',
                id: track.id,
                title: track.title,
                subtitle: track.artist || 'Podcast Episode',
                url: track.url,
                streamType: track.streamType || 'audio',
                duration: track.duration || '',
                pubDate: track.pubDate || '',
                category: 'Podcast',
                lang: ''
            };
        }
        return null;
    }

    function updateFavCurrentButton() {
        var track = state.playingQueue[state.currentIndex];
        var entry = getFavEntryForTrack(track);
        var active = entry ? isFavorited(entry.favKey) : false;
        el.btnFavCurrent.disabled = !entry;
        el.btnFavCurrent.classList.toggle('is-fav', active);
        el.btnFavCurrent.innerHTML = active ? '&#9829;' : '&#9825;';
        el.btnFavCurrent.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    function createFavButton(entry) {
        var fav = isFavorited(entry.favKey);
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fav-btn' + (fav ? ' is-fav' : '');
        btn.innerHTML = fav ? '&#9829;' : '&#9825;';
        btn.title = fav ? 'Remove from Love' : 'Add to Love';
        btn.setAttribute('aria-label', fav ? 'Unfavorite' : 'Favorite');
        btn.setAttribute('aria-pressed', fav ? 'true' : 'false');
        btn.addEventListener('click', function (ev) {
            ev.stopPropagation();
            toggleFavorite(entry);
        });
        return btn;
    }

    function playFavoriteEntry(entry) {
        if (entry.type === 'mp3') {
            var visibleMp3 = getVisibleMp3Tracks();
            var mp3Idx = visibleMp3.findIndex(function (t) { return t.url === entry.url; });
            if (mp3Idx >= 0) {
                state.playingSource = 'mp3';
                state.playingQueue = visibleMp3;
                loadTrackAt(mp3Idx, true);
            } else {
                var singleMp3 = {
                    id: entry.id || ('fav-mp3-' + Date.now()),
                    title: entry.title,
                    artist: entry.subtitle || 'MP3',
                    album: 'MP3',
                    url: entry.url,
                    streamType: 'audio',
                    isLive: false,
                    source: 'mp3',
                    sourceLabel: 'MP3'
                };
                state.playingSource = 'mp3';
                state.playingQueue = [singleMp3];
                loadTrackAt(0, true);
            }
            return;
        }
        if (entry.type === 'local') {
            var locIdx = state.localTracks.findIndex(function (t) { return t.id === entry.id; });
            if (locIdx >= 0) {
                state.playingSource = 'local';
                state.playingQueue = state.localTracks;
                loadTrackAt(locIdx, true);
            } else {
                showBanner('Local file is no longer loaded.');
            }
            return;
        }
        if (entry.type === 'radio') {
            var existingRadio = getAllRadios().find(function (r) { return r.url === entry.url; });
            if (existingRadio) {
                playRadioStation(existingRadio.id);
            } else {
                var singleRadio = {
                    id: entry.id || ('fav-radio-' + Date.now()),
                    title: entry.title,
                    artist: entry.subtitle || 'Radio',
                    album: 'Radio',
                    url: entry.url,
                    streamType: entry.streamType || (HLS_RE.test(entry.url) ? 'hls' : 'audio'),
                    isLive: true,
                    source: 'radio',
                    sourceLabel: 'LIVE RADIO',
                    category: entry.category || 'Music',
                    lang: entry.lang || ''
                };
                state.playingSource = 'radio';
                state.playingQueue = [singleRadio];
                loadTrackAt(0, true);
            }
            return;
        }
        if (entry.type === 'podcast') {
            if (entry.subtype === 'episode') {
                var singleEp = {
                    id: entry.id || ('fav-ep-' + Date.now()),
                    title: entry.title,
                    artist: entry.subtitle || 'Podcast',
                    album: 'Podcast',
                    url: entry.url,
                    streamType: entry.streamType || (HLS_RE.test(entry.url) ? 'hls' : 'audio'),
                    duration: entry.duration || '',
                    pubDate: entry.pubDate || '',
                    isLive: false,
                    source: 'podcast',
                    sourceLabel: 'PODCAST'
                };
                state.playingSource = 'podcast';
                state.playingQueue = [singleEp];
                loadTrackAt(0, true);
            } else {
                var existingShow = getAllPodcasts().find(function (p) { return p.url === entry.url; });
                if (existingShow) {
                    openPodcastShow(existingShow.id, false);
                } else {
                    var tempShow = {
                        id: entry.id || ('fav-pod-' + Date.now()),
                        name: entry.title,
                        author: entry.subtitle || 'Podcast',
                        category: entry.category || 'Knowledge',
                        lang: entry.lang || 'EN',
                        url: entry.url,
                        kind: entry.kind || (AUDIO_EXT_RE.test(entry.url) ? 'audio' : 'rss')
                    };
                    openPodcastShowObject(tempShow, false);
                }
            }
        }
    }

    /* ---------------- Sidebar Drawer ---------------- */

    function openDrawer(tab) {
        if (tab) {
            state.activeTab = tab;
            state.searchQuery = '';
            el.searchInput.value = '';
            el.formAddRadio.classList.add('hidden');
            el.formAddPodcast.classList.add('hidden');
            hideBanner();
        }
        state.drawerOpen = true;
        el.libraryDrawer.classList.add('open');
        el.libraryDrawer.setAttribute('aria-hidden', 'false');
        el.drawerBackdrop.classList.remove('hidden');
        el.drawerBackdrop.setAttribute('aria-hidden', 'false');
        renderAll();
    }

    function closeDrawer() {
        state.drawerOpen = false;
        el.libraryDrawer.classList.remove('open');
        el.libraryDrawer.setAttribute('aria-hidden', 'true');
        el.drawerBackdrop.classList.add('hidden');
        el.drawerBackdrop.setAttribute('aria-hidden', 'true');
        renderLauncherState();
    }

    function toggleDrawerFromLauncher(tab) {
        if (state.drawerOpen && state.activeTab === tab) {
            closeDrawer();
        } else {
            openDrawer(tab);
        }
    }

    /* ---------------- UI Utilities ---------------- */

    function showBanner(message, type) {
        el.alertText.textContent = message;
        el.alertBanner.classList.remove('hidden', 'info');
        if (type === 'info') el.alertBanner.classList.add('info');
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
            return { artist: base.slice(0, sepIdx).trim(), title: base.slice(sepIdx + 3).trim() || base };
        }
        return { artist: folderName || '', title: base };
    }

    function createTag(text, extraClass) {
        var span = document.createElement('span');
        span.className = 'tag' + (extraClass ? ' ' + extraClass : '');
        span.textContent = text;
        return span;
    }

    function createLangTag(code) {
        var fullName = LANG_NAMES[code] || code;
        var span = createTag(code, 'tag-lang');
        span.setAttribute('data-tooltip', fullName);
        span.setAttribute('title', fullName);
        return span;
    }

    function createEditButton(onClick) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'track-edit';
        btn.innerHTML = '&#9998;';
        btn.title = 'Edit / View URL';
        btn.setAttribute('aria-label', 'Edit item');
        btn.addEventListener('click', function (ev) {
            ev.stopPropagation();
            onClick();
        });
        return btn;
    }

    function createRemoveButton(label, onClick) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'track-remove';
        btn.title = label || 'Remove';
        btn.setAttribute('aria-label', label || 'Remove');
        btn.textContent = '×';
        btn.addEventListener('click', function (ev) {
            ev.stopPropagation();
            onClick();
        });
        return btn;
    }

    function openEditModal(ctx) {
        state.editContext = ctx;
        el.editNameInput.value = ctx.name || '';
        el.editSubInput.value = ctx.subtitle || '';
        el.editUrlInput.value = ctx.url || '';
        el.editUrlInput.readOnly = Boolean(ctx.urlReadOnly);
        el.btnCopyEditUrl.textContent = 'Copy';
        el.editMetaRow.classList.toggle('hidden', !ctx.showMeta);
        if (ctx.showMeta) {
            el.editCatInput.value = ctx.category || 'Music';
            el.editLangInput.value = ctx.lang || 'EN';
        }
        el.editModal.classList.remove('hidden');
        el.editNameInput.focus();
    }

    function closeEditModal() {
        state.editContext = null;
        el.editModal.classList.add('hidden');
    }

    function syncPlayingTrackIfEdited(matchSource, matchId, fields, reloadStream) {
        if (state.playingSource !== matchSource || state.playingId !== matchId) return;
        var current = state.playingQueue[state.currentIndex];
        if (!current) return;
        if (typeof fields.title === 'string') current.title = fields.title;
        if (typeof fields.artist === 'string') current.artist = fields.artist;
        if (typeof fields.category === 'string') current.category = fields.category;
        if (typeof fields.lang === 'string') current.lang = fields.lang;
        if (reloadStream && typeof fields.url === 'string' && fields.url !== current.url) {
            current.url = fields.url;
            current.streamType = HLS_RE.test(fields.url) ? 'hls' : 'audio';
            loadTrackAt(state.currentIndex, state.isPlaying);
        } else {
            updateNowPlayingUI();
            updateMediaSession(current);
        }
    }

    function saveEditModal(e) {
        e.preventDefault();
        var ctx = state.editContext;
        if (!ctx) return;

        var newName = el.editNameInput.value.trim();
        var newSub = el.editSubInput.value.trim();
        var newUrl = el.editUrlInput.value.trim();
        var newCat = el.editCatInput.value;
        var newLang = el.editLangInput.value;

        if (!newName) {
            showBanner('Name / Title cannot be empty.');
            return;
        }
        if (!ctx.urlReadOnly && (ctx.kind === 'radio' || ctx.kind === 'podcast' || ctx.kind === 'episode') && !isValidHttpUrl(newUrl)) {
            showBanner('Enter a valid http:// or https:// URL.');
            return;
        }

        if (ctx.kind === 'radio') {
            var rStreamType = HLS_RE.test(newUrl) ? 'hls' : 'audio';
            if (ctx.isCustom) {
                var rIdx = state.customRadios.findIndex(function (r) { return r.id === ctx.id; });
                if (rIdx >= 0) {
                    state.customRadios[rIdx] = Object.assign({}, state.customRadios[rIdx], {
                        name: newName, genre: newSub, url: newUrl, category: newCat, lang: newLang, streamType: rStreamType
                    });
                    saveCustomRadios();
                }
            } else {
                state.itemOverrides['radio:' + ctx.id] = {
                    name: newName, genre: newSub, url: newUrl, category: newCat, lang: newLang, streamType: rStreamType
                };
                saveItemOverrides();
            }
            syncPlayingTrackIfEdited('radio', ctx.id, {
                title: newName, artist: newSub, url: newUrl, category: newCat, lang: newLang
            }, true);
        } else if (ctx.kind === 'podcast') {
            var pKind = AUDIO_EXT_RE.test(newUrl) ? 'audio' : 'rss';
            if (ctx.isCustom) {
                var pIdx = state.customPodcasts.findIndex(function (p) { return p.id === ctx.id; });
                if (pIdx >= 0) {
                    state.customPodcasts[pIdx] = Object.assign({}, state.customPodcasts[pIdx], {
                        name: newName, author: newSub, url: newUrl, category: newCat, lang: newLang, kind: pKind, autoNamed: false
                    });
                    saveCustomPodcasts();
                }
            } else {
                state.itemOverrides['podcast:' + ctx.id] = {
                    name: newName, author: newSub, url: newUrl, category: newCat, lang: newLang, kind: pKind
                };
                saveItemOverrides();
            }
            if (ctx.url !== newUrl) delete state.podcastCache[ctx.id];
            if (state.activePodcastShow && state.activePodcastShow.id === ctx.id) {
                state.activePodcastShow = Object.assign({}, state.activePodcastShow, {
                    name: newName, author: newSub, url: newUrl, category: newCat, lang: newLang, kind: pKind
                });
            }
        } else if (ctx.kind === 'mp3') {
            state.itemOverrides['mp3:' + ctx.origKey] = {
                title: newName, artist: newSub, url: newUrl
            };
            saveItemOverrides();
            syncPlayingTrackIfEdited('mp3', ctx.id, {
                title: newName, artist: newSub, url: newUrl
            }, true);
        } else if (ctx.kind === 'local') {
            var lIdx = state.localTracks.findIndex(function (t) { return t.id === ctx.id; });
            if (lIdx >= 0) {
                state.localTracks[lIdx].title = newName;
                state.localTracks[lIdx].artist = newSub;
                syncPlayingTrackIfEdited('local', ctx.id, { title: newName, artist: newSub }, false);
            }
        } else if (ctx.kind === 'episode') {
            var epIdx = state.activePodcastEpisodes.findIndex(function (ep) { return ep.id === ctx.id; });
            if (epIdx >= 0) {
                state.activePodcastEpisodes[epIdx].title = newName;
                state.activePodcastEpisodes[epIdx].artist = newSub;
                state.activePodcastEpisodes[epIdx].url = newUrl;
                syncPlayingTrackIfEdited('podcast', ctx.id, { title: newName, artist: newSub, url: newUrl }, true);
            }
        } else if (ctx.kind === 'love') {
            var fIdx = state.favorites.findIndex(function (f) { return f.favKey === ctx.favKey; });
            if (fIdx >= 0) {
                state.favorites[fIdx] = Object.assign({}, state.favorites[fIdx], {
                    title: newName,
                    subtitle: newSub,
                    url: ctx.urlReadOnly ? state.favorites[fIdx].url : newUrl,
                    category: ctx.showMeta ? newCat : state.favorites[fIdx].category,
                    lang: ctx.showMeta ? newLang : state.favorites[fIdx].lang
                });
                saveFavorites();
            }
        }

        closeEditModal();
        renderAll();
    }

    function categoryTagClass(cat) {
        if (cat === 'Music') return 'tag-music';
        if (cat === 'Knowledge') return 'tag-knowledge';
        return 'tag-custom';
    }

    /* ---------------- Collections ---------------- */

    function getVisibleMp3Tracks() {
        return state.mp3Tracks
            .filter(function (t) { return state.removedItems.mp3.indexOf(t.origUrl || t.url) === -1; })
            .map(function (t) {
                var key = 'mp3:' + (t.origUrl || t.url);
                var ov = state.itemOverrides[key];
                return ov ? Object.assign({}, t, ov) : t;
            });
    }

    function getAllRadios() {
        var catalog = state.catalogRadios
            .filter(function (r) { return state.removedItems.radios.indexOf(r.id) === -1; })
            .map(function (r) {
                var ov = state.itemOverrides['radio:' + r.id];
                return ov ? Object.assign({}, r, ov, { isEdited: true }) : r;
            });
        return state.customRadios.concat(catalog);
    }

    function getAllPodcasts() {
        var catalog = state.catalogPodcasts
            .filter(function (p) { return state.removedItems.podcasts.indexOf(p.id) === -1; })
            .map(function (p) {
                var ov = state.itemOverrides['podcast:' + p.id];
                return ov ? Object.assign({}, p, ov, { isEdited: true }) : p;
            });
        return state.customPodcasts.concat(catalog);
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

    function matchesGenreFilter(item) {
        if (state.genreFilter === 'All') return true;
        var rx = GENRE_MATCHERS[state.genreFilter];
        if (!rx) return true;
        return rx.test((item.genre || '') + ' ' + (item.name || ''));
    }

    function getFilteredRadios() {
        var query = state.searchQuery.trim().toLowerCase();
        return getAllRadios().filter(function (r) {
            if (!matchesFilters(r)) return false;
            if (!matchesGenreFilter(r)) return false;
            if (!query) return true;
            return (r.name + ' ' + (r.genre || '') + ' ' + (r.category || '') + ' ' + (r.lang || '')).toLowerCase().indexOf(query) !== -1;
        });
    }

    function getFilteredPodcasts() {
        var query = state.searchQuery.trim().toLowerCase();
        return getAllPodcasts().filter(function (p) {
            if (!matchesFilters(p)) return false;
            if (!query) return true;
            return (p.name + ' ' + (p.author || '') + ' ' + (p.category || '') + ' ' + (p.lang || '')).toLowerCase().indexOf(query) !== -1;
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
            sourceLabel: 'LIVE RADIO',
            category: r.category,
            lang: r.lang
        };
    }

    /* ---------------- Manifest Hydration ---------------- */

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
                    origUrl: t.file,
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
            var visible = getVisibleMp3Tracks();
            if (allowAutoSelect && state.playingSource === null && visible.length > 0) {
                state.playingSource = 'mp3';
                state.playingQueue = visible;
                loadTrackAt(0, false);
            } else if (state.playingSource === 'mp3' && !state.isPlaying) {
                state.playingQueue = visible;
                if (state.currentIndex >= visible.length) {
                    state.currentIndex = visible.length > 0 ? 0 : -1;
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
                if (!window.DEFAULT_PLAYLIST) apply([], false);
            });
    }

    function applyCatalog(data) {
        if (!data || typeof data !== 'object') return;
        state.catalogRadios = Array.isArray(data.radios) ? data.radios : [];
        state.catalogPodcasts = Array.isArray(data.podcasts) ? data.podcasts : [];
        renderAll();
    }

    function loadCatalog() {
        if (window.MEDIA_CATALOG) applyCatalog(window.MEDIA_CATALOG);
        var isHttp = location.protocol === 'http:' || location.protocol === 'https:';
        if (!isHttp) return;

        fetch('data/catalog.json?t=' + Date.now(), { cache: 'no-store' })
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.json();
            })
            .then(applyCatalog)
            .catch(function () {
                // keep hydrated window.MEDIA_CATALOG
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

    /* ---------------- HLS & Audio ---------------- */

    function destroyHls() {
        if (state.hls) {
            try { state.hls.destroy(); } catch (err) { /* ignore */ }
            state.hls = null;
        }
    }

    function decodeHtmlEntities(str) {
        if (!str || str.indexOf('&') === -1) return str || '';
        return str
            .replace(/&#(\d+);/g, function (_, num) {
                var code = parseInt(num, 10);
                return (isFinite(code) && code > 0 && code <= 0x10ffff) ? String.fromCodePoint(code) : _;
            })
            .replace(/&#x([0-9a-f]+);/gi, function (_, hex) {
                var code = parseInt(hex, 16);
                return (isFinite(code) && code > 0 && code <= 0x10ffff) ? String.fromCodePoint(code) : _;
            })
            .replace(/&amp;/gi, '&')
            .replace(/&quot;/gi, '"')
            .replace(/&apos;/gi, "'")
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>');
    }

    function openArtworkModal() {
        if (!state.liveArtwork) return;
        var track = state.playingQueue[state.currentIndex];
        var titleText = '';
        if (state.liveTitle && state.liveArtist) {
            titleText = state.liveTitle + ' — ' + state.liveArtist;
        } else {
            titleText = state.liveTitle || state.liveNowPlaying || (track && track.title) || 'Album Cover';
        }
        var subText = formatAlbumMeta(state.liveAlbum, state.liveYear) || (track && track.title && track.title !== titleText ? track.title : '');
        el.artworkModalImg.src = state.liveArtwork;
        el.artworkModalTitle.textContent = titleText;
        el.artworkModalSub.textContent = subText;
        el.artworkModalSub.classList.toggle('hidden', !subText);
        el.artworkModal.classList.remove('hidden');
    }

    function closeArtworkModal() {
        el.artworkModal.classList.add('hidden');
    }

    function setCoverArtwork(url) {
        state.liveArtwork = url || '';
        if (url) {
            el.liveArtworkImg.src = url;
            el.btnArtworkThumb.classList.remove('hidden');
            el.discLabelArt.src = url;
            el.discLabelArt.classList.remove('hidden');
            el.discWrap.classList.add('has-label-art');
            if (!el.artworkModal.classList.contains('hidden')) {
                el.artworkModalImg.src = url;
            }
        } else {
            el.liveArtworkImg.removeAttribute('src');
            el.artworkModalImg.removeAttribute('src');
            el.discLabelArt.removeAttribute('src');
            el.discLabelArt.classList.add('hidden');
            el.discWrap.classList.remove('has-label-art');
            el.btnArtworkThumb.classList.add('hidden');
            closeArtworkModal();
        }
    }

    function formatAlbumMeta(album, year) {
        var parts = [];
        if (album) parts.push(album);
        if (year) parts.push(year);
        return parts.join(' • ');
    }

    function updateMediaSession(track) {
        if (!('mediaSession' in navigator)) return;
        try {
            if (!track) {
                navigator.mediaSession.metadata = null;
                return;
            }
            var artList = state.liveArtwork ? [{ src: state.liveArtwork, sizes: '600x600', type: 'image/jpeg' }] : [];
            if (track.isLive && (state.liveTitle || state.liveNowPlaying)) {
                navigator.mediaSession.metadata = new MediaMetadata({
                    title: state.liveTitle || state.liveNowPlaying,
                    artist: state.liveArtist || track.title || 'Live Radio',
                    album: state.liveAlbum || track.title || 'Live Radio',
                    artwork: artList
                });
                return;
            }
            navigator.mediaSession.metadata = new MediaMetadata({
                title: track.title || 'Unknown',
                artist: track.artist || track.sourceLabel || '',
                album: state.liveAlbum || track.album || '',
                artwork: artList
            });
        } catch (err) { /* ignore */ }
    }

    function updateLiveQualityChip(codec, bitrate) {
        var q = [codec || '', bitrate ? (bitrate + 'k') : ''].filter(Boolean).join(' ');
        state.liveQuality = q;
        if (q && state.isLive) {
            el.chipQuality.textContent = q;
            el.chipQuality.classList.remove('hidden');
        } else {
            el.chipQuality.textContent = '';
            el.chipQuality.classList.add('hidden');
        }
    }

    function recordRadioHistory(track, artist, title, raw, album, year) {
        if (!track || !track.isLive || !raw) return;
        var top = state.radioHistory[0];
        if (top && top.stationId === track.id && top.raw === raw) return;
        var entry = {
            id: 'hist-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
            time: Date.now(),
            stationId: track.id,
            stationName: track.title,
            artist: artist || '',
            title: title || raw,
            raw: raw,
            album: album || '',
            year: year || ''
        };
        state.radioHistory.unshift(entry);
        if (state.radioHistory.length > MAX_HISTORY) {
            state.radioHistory.length = MAX_HISTORY;
        }
        saveRadioHistory();
        renderCounts();
        if (state.drawerOpen && state.activeTab === 'history') renderHistoryList();
    }

    function backfillHistoryMeta(stationId, raw, album, year) {
        if (!album && !year) return;
        var changed = false;
        for (var i = 0; i < Math.min(state.radioHistory.length, 5); i++) {
            var h = state.radioHistory[i];
            if (h.stationId === stationId && h.raw === raw) {
                if (album && !h.album) { h.album = album; changed = true; }
                if (year && !h.year) { h.year = year; changed = true; }
                break;
            }
        }
        if (changed) {
            saveRadioHistory();
            if (state.drawerOpen && state.activeTab === 'history') renderHistoryList();
        }
    }

    function formatHistoryTime(ts) {
        var d = new Date(ts);
        if (isNaN(d.getTime())) return '';
        var now = new Date();
        var hh = String(d.getHours()).padStart(2, '0');
        var mm = String(d.getMinutes()).padStart(2, '0');
        if (d.toDateString() === now.toDateString()) {
            return hh + ':' + mm;
        }
        var mon = d.toLocaleString('en-US', { month: 'short' });
        return mon + ' ' + d.getDate() + ' · ' + hh + ':' + mm;
    }

    function buildSearchLinks(title, artist, album) {
        var q = [title, artist, album].filter(Boolean).join(' ').trim();
        var qLyrics = (q ? q + ' lyrics' : '').trim();
        el.lyricsLinks.innerHTML = '';
        if (!q) return;

        var label = document.createElement('span');
        label.textContent = 'Search:';
        el.lyricsLinks.appendChild(label);

        var items = [
            ['Google', 'https://www.google.com/search?q=' + encodeURIComponent(qLyrics), 'ext-link'],
            ['Genius', 'https://genius.com/search?q=' + encodeURIComponent(q), 'ext-link'],
            ['YouTube', 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q), 'ext-link yt-link']
        ];
        items.forEach(function (pair) {
            var a = document.createElement('a');
            a.className = pair[2];
            a.href = pair[1];
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.textContent = pair[0];
            el.lyricsLinks.appendChild(a);
        });
    }

    function stripLrcTimestamps(lrcText) {
        return lrcText
            .split(/\r?\n/)
            .map(function (line) { return line.replace(/^\[\d+:\d+(?:\.\d+)?\]\s*/g, ''); })
            .join('\n')
            .trim();
    }

    function getCurrentLyricsQuery() {
        if (state.lyricsOverrideQuery) {
            return state.lyricsOverrideQuery;
        }
        var track = state.playingQueue[state.currentIndex];
        if (state.isLive && (state.liveTitle || state.liveNowPlaying)) {
            return {
                title: state.liveTitle || state.liveNowPlaying,
                artist: state.liveArtist || '',
                album: state.liveAlbum || ''
            };
        }
        if (track && (track.source === 'mp3' || track.source === 'local')) {
            return {
                title: track.title || '',
                artist: track.artist || '',
                album: state.liveAlbum || track.album || ''
            };
        }
        return { title: '', artist: '', album: '' };
    }

    function loadLyricsForQuery(q) {
        var title = (q && q.title) ? q.title.trim() : '';
        var artist = (q && q.artist) ? q.artist.trim() : '';
        var album = (q && q.album) ? q.album.trim() : '';

        el.lyricsTrackLabel.textContent = (artist && title) ? (title + ' · ' + artist) : (title || artist || '');
        buildSearchLinks(title, artist, album);

        if (!title) {
            el.lyricsBody.textContent = 'No active song to look up lyrics.';
            return;
        }

        var cacheKey = (artist + '|' + title).toLowerCase();
        if (Object.prototype.hasOwnProperty.call(state.lyricsCache, cacheKey)) {
            el.lyricsBody.textContent = state.lyricsCache[cacheKey] || 'Lyrics not found. Use the search links below.';
            return;
        }

        el.lyricsBody.textContent = 'Searching lyrics...';

        var finish = function (text) {
            if (el.lyricsTrackLabel.textContent !== ((artist && title) ? (title + ' · ' + artist) : (title || artist || ''))) {
                return;
            }
            var clean = (text || '').trim();
            state.lyricsCache[cacheKey] = clean;
            el.lyricsBody.textContent = clean || 'Lyrics not found. Use the search links below.';
        };

        var getUrl = artist
            ? ('https://lrclib.net/api/get?artist_name=' + encodeURIComponent(artist) + '&track_name=' + encodeURIComponent(title) + (album ? '&album_name=' + encodeURIComponent(album) : ''))
            : null;

        var trySearch = function () {
            var qStr = [artist, title].filter(Boolean).join(' ');
            return fetch('https://lrclib.net/api/search?q=' + encodeURIComponent(qStr))
                .then(function (r) { return r.ok ? r.json() : []; })
                .then(function (list) {
                    if (!Array.isArray(list) || list.length === 0) return '';
                    var best = list.find(function (item) { return item.plainLyrics || item.syncedLyrics; });
                    if (!best) return '';
                    return best.plainLyrics || stripLrcTimestamps(best.syncedLyrics || '');
                })
                .catch(function () { return ''; });
        };

        var promise = getUrl
            ? fetch(getUrl)
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (data) {
                    if (data && (data.plainLyrics || data.syncedLyrics)) {
                        return data.plainLyrics || stripLrcTimestamps(data.syncedLyrics || '');
                    }
                    return trySearch();
                })
                .catch(trySearch)
            : trySearch();

        promise.then(finish);
    }

    function toggleLyricsPanel(forceOpen) {
        var next = typeof forceOpen === 'boolean' ? forceOpen : !state.lyricsOpen;
        state.lyricsOpen = next;
        el.lyricsPanel.classList.toggle('hidden', !next);
        el.btnLyrics.classList.toggle('active', next);
        el.btnLyrics.setAttribute('aria-expanded', next ? 'true' : 'false');
        if (next) {
            loadLyricsForQuery(getCurrentLyricsQuery());
        } else {
            state.lyricsOverrideQuery = null;
        }
    }

    function enrichTrackMetadata(artist, title, streamArtwork, streamAlbum, token, stationId, raw) {
        var query = [artist, title].filter(Boolean).join(' ').trim();
        if (streamArtwork) setCoverArtwork(streamArtwork);
        if (streamAlbum) {
            state.liveAlbum = streamAlbum;
            var initMeta = formatAlbumMeta(state.liveAlbum, state.liveYear);
            el.liveAlbumMeta.textContent = initMeta;
            el.liveAlbumMeta.classList.toggle('hidden', !initMeta);
        }
        if (!query || query.length < 3) return;

        var cacheKey = query.toLowerCase();
        var applyMeta = function (meta) {
            if (token !== state.nowPlayingToken) return;
            if (!meta) return;
            if (meta.album) state.liveAlbum = meta.album;
            if (meta.year) state.liveYear = meta.year;
            if (meta.artwork && !streamArtwork) setCoverArtwork(meta.artwork);
            var line = formatAlbumMeta(state.liveAlbum, state.liveYear);
            el.liveAlbumMeta.textContent = line;
            el.liveAlbumMeta.classList.toggle('hidden', !line);
            var currentTrack = state.playingQueue[state.currentIndex];
            if (currentTrack) updateMediaSession(currentTrack);
            if (state.isLive && stationId && raw) {
                backfillHistoryMeta(stationId, raw, state.liveAlbum, state.liveYear);
            }
            syncActiveRecordingMeta();
            if (state.lyricsOpen && !state.lyricsOverrideQuery) {
                buildSearchLinks(state.liveTitle || title, state.liveArtist || artist, state.liveAlbum || '');
            }
        };

        if (Object.prototype.hasOwnProperty.call(state.metaCache, cacheKey)) {
            applyMeta(state.metaCache[cacheKey]);
            return;
        }

        fetch('https://itunes.apple.com/search?term=' + encodeURIComponent(query) + '&entity=song&limit=1')
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (data) {
                var item = data && Array.isArray(data.results) && data.results[0];
                if (!item) {
                    state.metaCache[cacheKey] = null;
                    return;
                }
                var art = item.artworkUrl100 ? item.artworkUrl100.replace('100x100bb', '600x600bb') : '';
                var meta = {
                    album: item.collectionName || '',
                    year: item.releaseDate ? String(item.releaseDate).slice(0, 4) : '',
                    artwork: art
                };
                state.metaCache[cacheKey] = meta;
                applyMeta(meta);
            })
            .catch(function () {
                // ignore metadata lookup failures
            });
    }

    function setLiveNowPlaying(artist, title, raw, extra) {
        var cleanArtist = (artist || '').trim();
        var cleanTitle = (title || '').trim();
        var display = '';
        if (cleanArtist && cleanTitle) display = cleanArtist + ' - ' + cleanTitle;
        else display = (cleanTitle || raw || '').trim();

        var isSameSong = display === state.liveNowPlaying;
        state.liveNowPlaying = display;
        state.liveArtist = cleanArtist;
        state.liveTitle = cleanTitle || display;

        if (extra && (extra.codec || extra.bitrate)) {
            updateLiveQualityChip(extra.codec, extra.bitrate);
        }

        if (display && state.isLive) {
            el.liveTrackTitle.textContent = cleanTitle || display;
            el.liveTrackArtist.textContent = cleanArtist ? ('— ' + cleanArtist) : '';
            el.liveTrackBox.title = display;
            el.liveTrackBox.classList.remove('hidden');

            var track = state.playingQueue[state.currentIndex];
            if (!isSameSong) {
                state.liveAlbum = (extra && extra.album) || '';
                state.liveYear = '';
                state.lyricsOverrideQuery = null;
                setCoverArtwork((extra && extra.artwork) || '');
                var initLine = formatAlbumMeta(state.liveAlbum, state.liveYear);
                el.liveAlbumMeta.textContent = initLine;
                el.liveAlbumMeta.classList.toggle('hidden', !initLine);

                if (track) {
                    recordRadioHistory(track, cleanArtist, cleanTitle || display, display, state.liveAlbum, '');
                    enrichTrackMetadata(
                        cleanArtist,
                        cleanTitle || display,
                        (extra && extra.artwork) || '',
                        (extra && extra.album) || '',
                        state.nowPlayingToken,
                        track.id,
                        display
                    );
                }
                if (state.lyricsOpen) {
                    loadLyricsForQuery({ title: cleanTitle || display, artist: cleanArtist, album: state.liveAlbum });
                }
            }
            if (track) {
                document.title = display + ' - ' + track.title;
                updateMediaSession(track);
            }
        } else {
            state.liveAlbum = '';
            state.liveYear = '';
            el.liveTrackTitle.textContent = '';
            el.liveTrackArtist.textContent = '';
            el.liveAlbumMeta.textContent = '';
            el.liveAlbumMeta.classList.add('hidden');
            el.liveTrackBox.title = '';
            el.liveTrackBox.classList.add('hidden');
            setCoverArtwork('');
            updateLiveQualityChip('', '');
        }
    }

    function stopNowPlayingPolling(clearText) {
        state.nowPlayingToken++;
        if (state.nowPlayingTimer) {
            clearInterval(state.nowPlayingTimer);
            state.nowPlayingTimer = null;
        }
        if (clearText) {
            setLiveNowPlaying('', '', '', null);
        }
    }

    function parseIcyTitleString(metaStr) {
        if (!metaStr) return { artist: '', title: '', raw: '', artwork: '', album: '' };
        var m = metaStr.match(/StreamTitle='([\s\S]*?)';/i) || metaStr.match(/StreamTitle='([\s\S]*?)'/i);
        var raw = m && m[1] ? decodeHtmlEntities(m[1]).replace(/\s+/g, ' ').trim() : '';
        var artwork = '';
        var album = '';
        var um = metaStr.match(/StreamUrl='([\s\S]*?)';/i) || metaStr.match(/StreamUrl='([\s\S]*?)'/i);
        if (um && um[1]) {
            var uval = um[1].trim();
            if (/^https?:\/\/.+\.(jpe?g|png|webp)(\?.*)?$/i.test(uval)) {
                artwork = uval.replace(/^http:\/\//i, 'https://');
            } else if (uval.indexOf('album=') !== -1) {
                try {
                    var params = new URLSearchParams(uval.replace(/^[?&]/, ''));
                    album = decodeHtmlEntities((params.get('album') || '').trim());
                } catch (err) { /* ignore */ }
            }
        }
        if (!raw || raw === '-' || /^[\d\s\-_/.,]+$/.test(raw) || /^nrjaudio_\d+/i.test(raw)) {
            return { artist: '', title: '', raw: '', artwork: artwork, album: album };
        }
        var sep = raw.indexOf(' - ');
        if (sep > 0) {
            var artist = raw.slice(0, sep).trim();
            var title = raw.slice(sep + 3).trim();
            if (artist && title) return { artist: artist, title: title, raw: artist + ' - ' + title, artwork: artwork, album: album };
        }
        return { artist: '', title: raw, raw: raw, artwork: artwork, album: album };
    }

    function fetchDirectIcy(url) {
        if (!window.AbortController || !window.TextDecoder) return Promise.resolve(null);
        var controller = new AbortController();
        var timer = setTimeout(function () { controller.abort(); }, 5000);
        var reader = null;
        return fetch(url, {
            method: 'GET',
            headers: { 'Icy-MetaData': '1' },
            signal: controller.signal
        }).then(function (resp) {
            var miRaw = resp.headers.get('icy-metaint');
            var metaint = miRaw ? parseInt(miRaw, 10) : 0;
            if (!resp.ok || !resp.body || !metaint || metaint <= 0 || metaint > 131072) {
                if (resp.body) resp.body.cancel().catch(function () {});
                return null;
            }
            reader = resp.body.getReader();
            var chunks = [];
            var collected = 0;
            var needed = metaint + 1;

            function concat(list, total) {
                var out = new Uint8Array(total);
                var off = 0;
                for (var i = 0; i < list.length; i++) {
                    out.set(list[i], off);
                    off += list[i].length;
                }
                return out;
            }

            function pump() {
                return reader.read().then(function (step) {
                    if (step.done || !step.value) return null;
                    chunks.push(step.value);
                    collected += step.value.length;
                    if (collected >= metaint + 1 && needed === metaint + 1) {
                        var hdr = concat(chunks, collected);
                        var mlen = hdr[metaint] * 16;
                        if (mlen <= 0) return null;
                        needed = metaint + 1 + Math.min(mlen, 4096);
                        if (collected >= needed) {
                            var slice = hdr.subarray(metaint + 1, needed);
                            var end = slice.length;
                            while (end > 0 && slice[end - 1] === 0) end--;
                            var text = new TextDecoder('utf-8').decode(slice.subarray(0, end));
                            return parseIcyTitleString(text);
                        }
                    }
                    if (collected >= needed) {
                        var buf = concat(chunks, collected);
                        var s = buf.subarray(metaint + 1, needed);
                        var e = s.length;
                        while (e > 0 && s[e - 1] === 0) e--;
                        var txt = new TextDecoder('utf-8').decode(s.subarray(0, e));
                        return parseIcyTitleString(txt);
                    }
                    if (collected >= metaint + 4097) return null;
                    return pump();
                });
            }
            return pump();
        }).catch(function () {
            return null;
        }).finally(function () {
            clearTimeout(timer);
            if (reader) reader.cancel().catch(function () {});
            controller.abort();
        });
    }

    function fetchNowPlaying(track, token) {
        if (!track || !track.isLive || !track.url) return;
        var isHttp = location.protocol === 'http:' || location.protocol === 'https:';
        var applyResult = function (data) {
            if (token !== state.nowPlayingToken) return;
            if (!data) return;
            if (data.codec || data.bitrate) {
                updateLiveQualityChip(data.codec || '', data.bitrate || '');
            }
            if (data.raw || data.title) {
                setLiveNowPlaying(data.artist || '', data.title || '', data.raw || '', {
                    codec: data.codec || '',
                    bitrate: data.bitrate || '',
                    artwork: data.artwork || '',
                    album: data.album || ''
                });
            }
        };

        if (!isHttp || Date.now() < state.nowPlayingCooldownUntil) {
            fetchDirectIcy(track.url).then(applyResult);
            return;
        }

        fetch('/api/nowplaying?url=' + encodeURIComponent(track.url), { cache: 'no-store' })
            .then(function (res) {
                if (res.status === 429) {
                    state.nowPlayingCooldownUntil = Date.now() + 5 * 60 * 1000;
                    throw new Error('Rate limited');
                }
                if (!res.ok) throw new Error('HTTP ' + res.status);
                var ct = res.headers.get('content-type') || '';
                if (ct.indexOf('application/json') === -1) throw new Error('Not JSON');
                return res.json();
            })
            .then(function (data) {
                if (data && data.ok) {
                    applyResult(data);
                } else {
                    throw new Error('Unsupported');
                }
            })
            .catch(function () {
                if (token !== state.nowPlayingToken) return;
                fetchDirectIcy(track.url).then(applyResult);
            });
    }

    function startNowPlayingPolling(track) {
        stopNowPlayingPolling(false);
        if (!track || !track.isLive) {
            setLiveNowPlaying('', '', '');
            return;
        }
        var token = state.nowPlayingToken;
        fetchNowPlaying(track, token);
        state.nowPlayingTimer = setInterval(function () {
            if (state.isPlaying && state.isLive && !document.hidden && token === state.nowPlayingToken) {
                fetchNowPlaying(track, token);
            }
        }, 18000);
    }

    function parseId3TextFrames(samples) {
        if (!samples || !samples.length || !window.TextDecoder) return null;
        var decUtf8 = new TextDecoder('utf-8');
        var decLatin = new TextDecoder('iso-8859-1');
        var title = '';
        var artist = '';
        for (var i = 0; i < samples.length; i++) {
            var data = samples[i] && samples[i].data;
            if (!data || data.length < 16) continue;
            if (data[0] !== 0x49 || data[1] !== 0x44 || data[2] !== 0x33) continue; // 'ID3'
            var pos = 10;
            while (pos + 10 < data.length) {
                var fid = String.fromCharCode(data[pos], data[pos + 1], data[pos + 2], data[pos + 3]);
                var fsize = (data[pos + 4] << 24) | (data[pos + 5] << 16) | (data[pos + 6] << 8) | data[pos + 7];
                if (fsize <= 0 || pos + 10 + fsize > data.length) break;
                if (fid === 'TIT2' || fid === 'TPE1') {
                    var payload = data.subarray(pos + 10, pos + 10 + fsize);
                    var enc = payload[0];
                    var txtBytes = payload.subarray(1);
                    var txt = '';
                    try {
                        if (enc === 1 || enc === 2) txt = new TextDecoder('utf-16').decode(txtBytes);
                        else if (enc === 3) txt = decUtf8.decode(txtBytes);
                        else txt = decLatin.decode(txtBytes);
                    } catch (err) { txt = ''; }
                    txt = txt.replace(/\u0000/g, '').trim();
                    if (fid === 'TIT2' && txt) title = txt;
                    if (fid === 'TPE1' && txt) artist = txt;
                }
                pos += 10 + fsize;
            }
        }
        return (title || artist) ? { artist: artist, title: title, raw: (artist && title) ? (artist + ' - ' + title) : (title || artist) } : null;
    }

    function setPlayingUI(playing) {
        state.isPlaying = playing;
        el.playerCard.classList.toggle('is-playing', playing);
        el.iconPlay.classList.toggle('hidden', playing);
        el.iconPause.classList.toggle('hidden', !playing);
        el.btnPlay.setAttribute('aria-label', playing ? 'Pause' : 'Play');
        if ('mediaSession' in navigator) {
            try { navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'; } catch (err) { /* ignore */ }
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
                hls.on(window.Hls.Events.FRAG_PARSING_METADATA, function (event, data) {
                    if (!state.isLive || !data || !data.samples) return;
                    var parsed = parseId3TextFrames(data.samples);
                    if (parsed) setLiveNowPlaying(parsed.artist, parsed.title, parsed.raw);
                });
                hls.on(window.Hls.Events.ERROR, function (event, data) {
                    if (data && data.fatal) {
                        if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) {
                            hls.recoverMediaError();
                        } else {
                            showBanner('Stream unavailable: ' + track.title);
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
            stopNowPlayingPolling(true);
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
            if (pos === -1) rebuildShuffleOrder(true);
            else state.shufflePos = pos;
        }

        hideBanner();
        stopNowPlayingPolling(true);
        attachStreamSource(track);

        el.seekBar.value = '0';
        el.seekBar.disabled = state.isLive;
        updateRangeFill(el.seekBar, state.isLive ? 1 : 0);
        el.currentTime.textContent = state.isLive ? 'LIVE' : '00:00';
        el.totalTime.textContent = state.isLive ? 'STREAM' : (track.duration || '00:00');

        updateNowPlayingUI();
        updateMediaSession(track);
        renderList();

        if (track.isLive) {
            startNowPlayingPolling(track);
        } else if ((track.source === 'mp3' || track.source === 'local') && track.artist && track.title) {
            enrichTrackMetadata(track.artist, track.title, '', '', state.nowPlayingToken, track.id, '');
            if (state.lyricsOpen) {
                state.lyricsOverrideQuery = null;
                loadLyricsForQuery({ title: track.title, artist: track.artist, album: track.album || '' });
            }
        }
        if (autoPlay) playAudio();
    }

    function playAudio() {
        if (state.playingQueue.length === 0) {
            var visibleMp3 = getVisibleMp3Tracks();
            if (visibleMp3.length > 0) {
                state.playingSource = 'mp3';
                state.playingQueue = visibleMp3;
                loadTrackAt(0, true);
                return;
            }
            showBanner('No track selected.', 'info');
            return;
        }
        if (state.currentIndex < 0 || state.currentIndex >= state.playingQueue.length) {
            loadTrackAt(0, true);
            return;
        }
        if (!el.audio.src && !state.hls) {
            attachStreamSource(state.playingQueue[state.currentIndex]);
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

    function pauseAudio() { el.audio.pause(); }

    function togglePlay() {
        if (state.isPlaying && !el.audio.paused) pauseAudio();
        else playAudio();
    }

    function stopAudio() {
        stopNowPlayingPolling(true);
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
        if (n === 0 || (fromEnded && state.isLive)) return;
        if (fromEnded && state.loopMode === 'one') {
            el.audio.currentTime = 0;
            playAudio();
            return;
        }
        if (state.shuffle && n > 1) {
            if (state.shuffleOrder.length !== n) rebuildShuffleOrder(true);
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
            if (state.loopMode === 'all' || !fromEnded) nextIdx = 0;
            else { stopAudio(); return; }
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
            if (state.shuffleOrder.length !== n) rebuildShuffleOrder(true);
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
            if (state.loopMode === 'all' || state.isLive) prevIdx = n - 1;
            else { el.audio.currentTime = 0; return; }
        }
        loadTrackAt(prevIdx, true);
    }

    function cycleLoopMode() {
        state.loopMode = state.loopMode === 'off' ? 'all' : (state.loopMode === 'all' ? 'one' : 'off');
        saveSettings();
        renderControlsState();
    }

    function toggleShuffle() {
        state.shuffle = !state.shuffle;
        if (state.shuffle) rebuildShuffleOrder(true);
        else { state.shuffleOrder = []; state.shufflePos = -1; }
        saveSettings();
        renderControlsState();
    }

    function applyVolume() {
        el.audio.volume = state.muted ? 0 : state.volume;
        el.audio.muted = state.muted;
        el.volumeBar.value = String(state.muted ? 0 : state.volume);
        updateRangeFill(el.volumeBar, state.muted ? 0 : state.volume);
        el.volumeValue.textContent = (state.muted ? 0 : Math.round(state.volume * 100)) + '%';
        var silent = state.muted || state.volume === 0;
        el.iconVolOn.classList.toggle('hidden', silent);
        el.iconVolOff.classList.toggle('hidden', !silent);
    }

    function toggleMute() {
        state.muted = !state.muted;
        if (!state.muted && state.volume === 0) state.volume = 0.5;
        applyVolume();
        saveSettings();
    }

    /* ---------------- Radio ---------------- */

    function playRadioStation(radioId) {
        var queue = getFilteredRadios().map(radioToTrack);
        var idx = queue.findIndex(function (t) { return t.id === radioId; });
        if (idx === -1) {
            queue = getAllRadios().map(radioToTrack);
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
            try { name = new URL(url).hostname; } catch (err) { name = 'Custom Radio'; }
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
        state.genreFilter = 'All';
        state.searchQuery = '';
        el.searchInput.value = '';
        state.activeTab = 'radio';
        renderAll();
        playRadioStation(item.id);
    }

    function removeRadioItem(radio) {
        var wasPlayingThis = state.playingSource === 'radio' && state.playingId === radio.id;
        if (radio.isCustom) {
            state.customRadios = state.customRadios.filter(function (r) { return r.id !== radio.id; });
            saveCustomRadios();
        } else {
            if (state.removedItems.radios.indexOf(radio.id) === -1) {
                state.removedItems.radios.push(radio.id);
                saveRemovedItems();
            }
        }
        if (wasPlayingThis) {
            stopAudio();
            state.playingQueue = [];
            state.currentIndex = -1;
            state.playingId = null;
            updateNowPlayingUI();
        }
        renderAll();
    }

    function removeMp3Item(track) {
        var origKey = track.origUrl || track.url;
        var wasPlayingThis = state.playingSource === 'mp3' && state.playingId === track.id;
        if (state.removedItems.mp3.indexOf(origKey) === -1) {
            state.removedItems.mp3.push(origKey);
            saveRemovedItems();
        }
        if (wasPlayingThis) {
            stopAudio();
            state.playingQueue = getVisibleMp3Tracks();
            state.currentIndex = -1;
            state.playingId = null;
            updateNowPlayingUI();
        }
        renderAll();
    }

    function removePodcastEpisode(index) {
        if (index < 0 || index >= state.activePodcastEpisodes.length) return;
        var ep = state.activePodcastEpisodes[index];
        var wasPlayingThis = state.playingSource === 'podcast' && state.playingId === ep.id;
        state.activePodcastEpisodes.splice(index, 1);
        if (wasPlayingThis) {
            stopAudio();
            state.playingQueue = state.activePodcastEpisodes;
            state.currentIndex = -1;
            state.playingId = null;
            updateNowPlayingUI();
        }
        renderAll();
    }

    function removePodcastShow(show) {
        if (show.isCustom) {
            state.customPodcasts = state.customPodcasts.filter(function (p) { return p.id !== show.id; });
            delete state.podcastCache[show.id];
            saveCustomPodcasts();
        } else {
            if (state.removedItems.podcasts.indexOf(show.id) === -1) {
                state.removedItems.podcasts.push(show.id);
                saveRemovedItems();
            }
        }
        if (state.activePodcastShow && state.activePodcastShow.id === show.id) {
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

    /* ---------------- Podcast ---------------- */

    function getXmlText(parent, tagName) {
        var nodes = parent.getElementsByTagName(tagName);
        return (nodes && nodes.length > 0 && nodes[0].textContent) ? nodes[0].textContent.trim() : '';
    }

    function parseRssXml(xmlText, show) {
        var doc = new DOMParser().parseFromString(xmlText, 'application/xml');
        if (doc.querySelector('parsererror')) throw new Error('Invalid RSS XML');
        var channel = doc.getElementsByTagName('channel')[0];
        var channelTitle = channel ? getXmlText(channel, 'title') : '';
        var items = doc.getElementsByTagName('item');
        var episodes = [];
        for (var i = 0; i < items.length && episodes.length < MAX_EPISODES; i++) {
            var item = items[i];
            var enc = item.getElementsByTagName('enclosure')[0];
            if (!enc) continue;
            var audioUrl = enc.getAttribute('url');
            if (!audioUrl) continue;
            episodes.push({
                id: show.id + '-ep-' + i,
                title: getXmlText(item, 'title') || ('Episode ' + (episodes.length + 1)),
                artist: show.name || channelTitle || show.author || 'Podcast',
                album: show.name || channelTitle || 'Podcast',
                pubDate: formatDateShort(getXmlText(item, 'pubDate')),
                duration: getXmlText(item, 'itunes:duration'),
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
                        if (episodes.length === 0) throw new Error('No audio episodes found');
                        return { channelTitle: channelTitle, episodes: episodes };
                    });
            });
    }

    function openPodcastShowObject(show, forceRefresh) {
        state.activeTab = 'podcast';
        state.activePodcastShow = show;
        state.activePodcastEpisodes = [];
        state.loadingEpisodes = true;
        state.searchQuery = '';
        el.searchInput.value = '';
        hideBanner();
        if (!state.drawerOpen) openDrawer('podcast');
        else renderAll();

        fetchPodcastEpisodes(show, forceRefresh)
            .then(function (result) {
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

    function openPodcastShow(showId, forceRefresh) {
        var show = getAllPodcasts().find(function (p) { return p.id === showId; });
        if (show) openPodcastShowObject(show, forceRefresh);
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
        state.genreFilter = 'All';
        state.searchQuery = '';
        el.searchInput.value = '';
        openPodcastShow(item.id, true);
    }

    function deleteCustomPodcast(showId) {
        var show = getAllPodcasts().find(function (p) { return p.id === showId; });
        if (show) removePodcastShow(show);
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
                var parts = relPath.replace(/\\/g, '/').replace(/^\/+/, '').split('/');
                if (parts.length > 1) folder = parts.slice(0, -1).join('/');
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
        added.sort(function (a, b) { return a.sortKey.localeCompare(b.sortKey); });
        var prevCount = state.localTracks.length;
        var wasPlaying = state.isPlaying;
        state.localTracks = state.localTracks.concat(added);
        state.mp3Subtab = 'local';
        if (state.playingSource === 'local') {
            state.playingQueue = state.localTracks;
            if (state.shuffle) rebuildShuffleOrder(true);
        } else if (prevCount === 0 || !wasPlaying) {
            state.playingSource = 'local';
            state.playingQueue = state.localTracks;
            loadTrackAt(prevCount === 0 ? 0 : state.currentIndex, !wasPlaying);
        }
        openDrawer('mp3');
    }

    function removeLocalTrack(index) {
        if (index < 0 || index >= state.localTracks.length) return;
        var removed = state.localTracks[index];
        if (removed) {
            delete state.sessionLocalFavKeys['local:' + removed.id];
            if (removed.url) URL.revokeObjectURL(removed.url);
        }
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
        state.localTracks.forEach(function (t) {
            if (t && t.url) URL.revokeObjectURL(t.url);
        });
        state.localTracks = [];
        state.sessionLocalFavKeys = {};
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
                    if (!entries || entries.length === 0) resolve(collected);
                    else {
                        for (var i = 0; i < entries.length; i++) collected.push(entries[i]);
                        readBatch();
                    }
                }, function () { resolve(collected); });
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
                }, function () { resolve([]); });
            } else if (entry.isDirectory) {
                var reader = entry.createReader();
                var nextPrefix = prefix ? prefix + '/' + entry.name : entry.name;
                readAllEntries(reader).then(function (entries) {
                    Promise.all(entries.map(function (c) { return traverseEntry(c, nextPrefix); }))
                        .then(function (nested) {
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
                if (dt.items[i].kind === 'file') {
                    var en = dt.items[i].webkitGetAsEntry();
                    if (en) entries.push(en);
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
        if (tab === 'podcast') {
            if (!['All', 'EN', 'TH'].includes(state.langFilter)) state.langFilter = 'All';
        }
        if (tab !== 'radio') {
            state.genreFilter = 'All';
        }
        renderAll();
    }

    /* ---------------- Rendering ---------------- */

    function renderCounts() {
        var visibleMp3 = getVisibleMp3Tracks();
        var mp3Total = visibleMp3.length + state.localTracks.length;
        var radioTotal = getAllRadios().length;
        var podcastTotal = getAllPodcasts().length;
        var loveTotal = getAllFavoriteEntries().length;

        el.launchCountMp3.textContent = String(mp3Total);
        el.launchCountRadio.textContent = String(radioTotal);
        el.launchCountPodcast.textContent = String(podcastTotal);
        el.launchCountLove.textContent = String(loveTotal);
        el.launchCountHistory.textContent = String(state.radioHistory.length);

        el.countMp3.textContent = String(mp3Total);
        el.countRadio.textContent = String(radioTotal);
        el.countPodcast.textContent = String(podcastTotal);
        el.countLove.textContent = String(loveTotal);
        el.countHistory.textContent = String(state.radioHistory.length);
        el.countGithub.textContent = String(visibleMp3.length);
        el.countLocal.textContent = String(state.localTracks.length);
        el.btnRestoreDefaults.classList.toggle('hidden', !hasCatalogChanges());
    }

    function renderLauncherState() {
        var launchers = [
            [el.launchMp3, 'mp3'],
            [el.launchRadio, 'radio'],
            [el.launchPodcast, 'podcast'],
            [el.launchLove, 'love'],
            [el.launchHistory, 'history']
        ];
        launchers.forEach(function (pair) {
            pair[0].classList.toggle('active', state.drawerOpen && state.activeTab === pair[1]);
        });
    }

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
            el.trackSourcePill.textContent = 'AUDIO';
            el.trackSourcePill.classList.remove('live');
            el.trackTitle.textContent = 'No track selected';
            el.trackArtist.innerHTML = '&nbsp;';
            document.title = 'Audio Web Player';
        }
        updateFavCurrentButton();
    }

    function renderControlsState() {
        var loopLabels = { off: 'Loop: Off', all: 'Loop: All', one: 'Loop: One' };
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
        renderCounts();
        renderLauncherState();

        var tabs = [
            [el.tabMp3, 'mp3'],
            [el.tabRadio, 'radio'],
            [el.tabPodcast, 'podcast'],
            [el.tabLove, 'love'],
            [el.tabHistory, 'history']
        ];
        tabs.forEach(function (pair) {
            var active = state.activeTab === pair[1];
            pair[0].classList.toggle('active', active);
            pair[0].setAttribute('aria-selected', active ? 'true' : 'false');
        });

        var inMp3 = state.activeTab === 'mp3';
        var inLocal = inMp3 && state.mp3Subtab === 'local';
        var inEpisodeView = state.activeTab === 'podcast' && Boolean(state.activePodcastShow);

        el.mp3Subtabs.classList.toggle('hidden', !inMp3);
        el.subtabGithub.classList.toggle('active', state.mp3Subtab === 'github');
        el.subtabLocal.classList.toggle('active', state.mp3Subtab === 'local');
        el.subtabGithub.setAttribute('aria-selected', state.mp3Subtab === 'github' ? 'true' : 'false');
        el.subtabLocal.setAttribute('aria-selected', state.mp3Subtab === 'local' ? 'true' : 'false');

        el.actionsLocal.classList.toggle('hidden', !inLocal);
        el.btnClearLocal.classList.toggle('hidden', state.localTracks.length === 0);
        el.actionsRadio.classList.toggle('hidden', state.activeTab !== 'radio');
        el.actionsPodcast.classList.toggle('hidden', state.activeTab !== 'podcast');
        el.actionsHistory.classList.toggle('hidden', state.activeTab !== 'history');
        el.btnClearHistory.classList.toggle('hidden', state.radioHistory.length === 0);
        el.btnRefreshEpisodes.classList.toggle('hidden', !inEpisodeView);
        el.btnBackShows.classList.toggle('hidden', !inEpisodeView);

        var showFilters = state.activeTab === 'radio' || (state.activeTab === 'podcast' && !inEpisodeView);
        renderActiveFilterSummary(showFilters);
        el.loveFilterBar.classList.toggle('hidden', state.activeTab !== 'love');

        el.filterLangs.querySelectorAll('.lang-radio-only').forEach(function (btn) {
            btn.classList.toggle('hidden', state.activeTab !== 'radio');
        });
        el.filterCategories.querySelectorAll('.pill').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-cat') === state.categoryFilter);
        });
        el.filterLangs.querySelectorAll('.pill').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-lang') === state.langFilter);
        });
        el.filterGenres.classList.toggle('hidden', state.activeTab !== 'radio');
        el.filterGenres.querySelectorAll('.pill').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-genre') === state.genreFilter);
        });
        el.loveFilterBar.querySelectorAll('.pill').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-love-type') === state.loveTypeFilter);
        });
    }

    function getActiveFilterChips() {
        var chips = [];
        if (state.categoryFilter !== 'All') {
            chips.push({ type: 'cat', label: state.categoryFilter });
        }
        if (state.langFilter !== 'All') {
            chips.push({ type: 'lang', label: state.langFilter });
        }
        if (state.activeTab === 'radio' && state.genreFilter !== 'All') {
            chips.push({ type: 'genre', label: state.genreFilter });
        }
        return chips;
    }

    function renderActiveFilterSummary(showFilters) {
        var chips = showFilters ? getActiveFilterChips() : [];
        el.btnToggleFilters.classList.toggle('hidden', !showFilters);
        el.btnToggleFilters.classList.toggle('expanded', showFilters && state.filtersExpanded);
        el.btnToggleFilters.classList.toggle('has-active', chips.length > 0);
        el.btnToggleFilters.setAttribute('aria-expanded', (showFilters && state.filtersExpanded) ? 'true' : 'false');

        el.filterActiveCount.textContent = String(chips.length);
        el.filterActiveCount.classList.toggle('hidden', chips.length === 0);

        el.filterBar.classList.toggle('hidden', !(showFilters && state.filtersExpanded));

        var showSummary = showFilters && !state.filtersExpanded && chips.length > 0;
        el.activeFilterSummary.classList.toggle('hidden', !showSummary);
        el.activeFilterSummary.innerHTML = '';
        if (!showSummary) return;

        chips.forEach(function (chip) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'active-filter-chip';
            btn.setAttribute('data-clear-filter', chip.type);
            btn.setAttribute('aria-label', 'Remove filter ' + chip.label);
            btn.textContent = chip.label + ' ×';
            el.activeFilterSummary.appendChild(btn);
        });
        if (chips.length > 1) {
            var clearBtn = document.createElement('button');
            clearBtn.type = 'button';
            clearBtn.className = 'active-filter-clear';
            clearBtn.setAttribute('data-clear-filter', 'all');
            clearBtn.textContent = 'Clear';
            el.activeFilterSummary.appendChild(clearBtn);
        }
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
            if (!query || ((t.title || '') + ' ' + (t.artist || '') + ' ' + (t.folder || '')).toLowerCase().indexOf(query) !== -1) {
                filtered.push({ track: t, index: i });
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
            var favEntry = getFavEntryForTrack(t);
            if (favEntry) actions.appendChild(createFavButton(favEntry));

            actions.appendChild(createEditButton(function () {
                openEditModal({
                    kind: sourceKey === 'podcast' ? 'episode' : sourceKey,
                    id: t.id,
                    origKey: t.origUrl || t.url,
                    name: t.title,
                    subtitle: t.artist || '',
                    url: t.url,
                    urlReadOnly: isLocal,
                    showMeta: false
                });
            }));

            actions.appendChild(createRemoveButton('Remove', function () {
                if (isLocal) removeLocalTrack(idx);
                else if (sourceKey === 'mp3') removeMp3Item(t);
                else if (sourceKey === 'podcast') removePodcastEpisode(idx);
            }));

            li.appendChild(num);
            li.appendChild(info);
            li.appendChild(actions);
            li.addEventListener('click', function () {
                if (isCurrent) togglePlay();
                else {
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
            sub.appendChild(createLangTag(r.lang));
            if (r.streamType === 'hls' || HLS_RE.test(r.url)) sub.appendChild(createTag('HLS', 'tag-hls'));
            if (r.isCustom) sub.appendChild(createTag('Custom', 'tag-custom'));
            info.appendChild(title);
            info.appendChild(sub);

            var actions = document.createElement('div');
            actions.className = 'track-actions';
            if (isCurrent && state.isPlaying) actions.appendChild(createTag('LIVE', 'tag-live'));
            actions.appendChild(createFavButton({
                favKey: 'radio:' + r.url,
                type: 'radio',
                id: r.id,
                title: r.name,
                subtitle: r.genre || r.category,
                url: r.url,
                streamType: r.streamType || (HLS_RE.test(r.url) ? 'hls' : 'audio'),
                category: r.category,
                lang: r.lang
            }));
            actions.appendChild(createEditButton(function () {
                openEditModal({
                    kind: 'radio',
                    id: r.id,
                    isCustom: Boolean(r.isCustom),
                    name: r.name,
                    subtitle: r.genre || '',
                    url: r.url,
                    category: r.category || 'Music',
                    lang: r.lang || 'EN',
                    urlReadOnly: false,
                    showMeta: true
                });
            }));
            actions.appendChild(createRemoveButton('Remove station', function () {
                removeRadioItem(r);
            }));

            li.appendChild(num);
            li.appendChild(info);
            li.appendChild(actions);
            li.addEventListener('click', function () {
                if (isCurrent) togglePlay();
                else playRadioStation(r.id);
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
            sub.appendChild(createLangTag(p.lang));
            sub.appendChild(createTag(p.kind === 'audio' ? 'AUDIO' : 'RSS', ''));
            if (p.isCustom) sub.appendChild(createTag('Custom', 'tag-custom'));
            info.appendChild(title);
            info.appendChild(sub);

            var actions = document.createElement('div');
            actions.className = 'track-actions';
            actions.appendChild(createFavButton({
                favKey: 'podcast:' + p.url,
                type: 'podcast',
                subtype: 'show',
                id: p.id,
                title: p.name,
                subtitle: p.author || p.category,
                url: p.url,
                kind: p.kind || 'rss',
                category: p.category,
                lang: p.lang
            }));
            actions.appendChild(createEditButton(function () {
                openEditModal({
                    kind: 'podcast',
                    id: p.id,
                    isCustom: Boolean(p.isCustom),
                    name: p.name,
                    subtitle: p.author || '',
                    url: p.url,
                    category: p.category || 'Knowledge',
                    lang: p.lang || 'EN',
                    urlReadOnly: false,
                    showMeta: true
                });
            }));
            actions.appendChild(createRemoveButton('Remove podcast', function () {
                removePodcastShow(p);
            }));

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

    function renderLoveList() {
        var allFavs = getAllFavoriteEntries();
        var query = state.searchQuery.trim().toLowerCase();
        var filtered = allFavs.filter(function (item) {
            if (state.loveTypeFilter !== 'All' && item.type !== state.loveTypeFilter) return false;
            if (!query) return true;
            return ((item.title || '') + ' ' + (item.subtitle || '') + ' ' + (item.lang || '') + ' ' + (item.type || '')).toLowerCase().indexOf(query) !== -1;
        });

        el.playlistHeading.textContent = 'Love';
        el.playlistCount.textContent = String(filtered.length);
        el.playlistMeta.classList.toggle('hidden', filtered.length === allFavs.length);
        el.playlistSubinfo.textContent = '';
        el.playlistFilteredInfo.textContent = filtered.length !== allFavs.length ? (filtered.length + ' / ' + allFavs.length) : '';

        el.trackList.innerHTML = '';
        if (filtered.length === 0) {
            showEmpty(allFavs.length === 0 ? 'No favorites yet' : 'No matches', allFavs.length === 0 ? 'Tap the heart on any item to save it here.' : '');
            return;
        }
        el.trackList.classList.remove('hidden');
        el.emptyState.classList.add('hidden');

        var frag = document.createDocumentFragment();
        filtered.forEach(function (item, idx) {
            var li = document.createElement('li');
            li.className = 'track-item';

            var num = document.createElement('span');
            num.className = 'track-num';
            num.textContent = String(idx + 1);

            var info = document.createElement('div');
            info.className = 'track-info';
            var title = document.createElement('div');
            title.className = 'track-item-title';
            title.textContent = item.title;
            title.title = item.title;

            var sub = document.createElement('div');
            sub.className = 'track-item-sub';
            if (item.subtitle) {
                var subTxt = document.createElement('span');
                subTxt.className = 'track-item-artist';
                subTxt.textContent = item.subtitle;
                sub.appendChild(subTxt);
            }
            sub.appendChild(createTag(item.type.toUpperCase(), item.type === 'radio' ? 'tag-music' : 'tag-knowledge'));
            if (item.lang) sub.appendChild(createLangTag(item.lang));
            info.appendChild(title);
            info.appendChild(sub);

            var actions = document.createElement('div');
            actions.className = 'track-actions';
            actions.appendChild(createFavButton(item));
            actions.appendChild(createEditButton(function () {
                openEditModal({
                    kind: 'love',
                    favKey: item.favKey,
                    name: item.title,
                    subtitle: item.subtitle || '',
                    url: item.url || '',
                    category: item.category || 'Music',
                    lang: item.lang || 'EN',
                    urlReadOnly: item.type === 'local',
                    showMeta: item.type === 'radio' || item.type === 'podcast'
                });
            }));
            actions.appendChild(createRemoveButton('Remove from Love', function () {
                toggleFavorite(item);
            }));

            li.appendChild(num);
            li.appendChild(info);
            li.appendChild(actions);
            li.addEventListener('click', function () {
                playFavoriteEntry(item);
            });
            frag.appendChild(li);
        });
        el.trackList.appendChild(frag);
    }

    function removeHistoryItem(id) {
        state.radioHistory = state.radioHistory.filter(function (h) { return h.id !== id; });
        saveRadioHistory();
        renderCounts();
        renderHistoryList();
    }

    function clearRadioHistory() {
        if (state.radioHistory.length === 0) return;
        state.radioHistory = [];
        saveRadioHistory();
        renderCounts();
        renderHistoryList();
    }

    function renderHistoryList() {
        var query = state.searchQuery.trim().toLowerCase();
        var filtered = state.radioHistory.filter(function (h) {
            if (!query) return true;
            return ((h.title || '') + ' ' + (h.artist || '') + ' ' + (h.stationName || '') + ' ' + (h.album || '')).toLowerCase().indexOf(query) !== -1;
        });

        el.playlistHeading.textContent = 'History';
        el.playlistCount.textContent = String(filtered.length);
        el.playlistMeta.classList.toggle('hidden', filtered.length === state.radioHistory.length);
        el.playlistSubinfo.textContent = '';
        el.playlistFilteredInfo.textContent = filtered.length !== state.radioHistory.length ? (filtered.length + ' / ' + state.radioHistory.length) : '';
        el.btnClearHistory.classList.toggle('hidden', state.radioHistory.length === 0);

        el.trackList.innerHTML = '';
        if (filtered.length === 0) {
            showEmpty(state.radioHistory.length === 0 ? 'No radio history yet' : 'No matches', state.radioHistory.length === 0 ? 'Songs heard on live radio will appear here.' : '');
            return;
        }
        el.trackList.classList.remove('hidden');
        el.emptyState.classList.add('hidden');

        var frag = document.createDocumentFragment();
        filtered.forEach(function (h, idx) {
            var li = document.createElement('li');
            li.className = 'track-item';

            var num = document.createElement('span');
            num.className = 'track-num';
            num.textContent = String(idx + 1);

            var info = document.createElement('div');
            info.className = 'track-info';
            var title = document.createElement('div');
            title.className = 'track-item-title';
            title.textContent = h.title || h.raw;
            title.title = h.raw;

            var sub = document.createElement('div');
            sub.className = 'track-item-sub';
            var timeTag = createTag(formatHistoryTime(h.time), '');
            sub.appendChild(timeTag);
            if (h.stationName) {
                sub.appendChild(createTag(h.stationName, 'tag-music'));
            }
            if (h.artist) {
                var artistEl = document.createElement('span');
                artistEl.className = 'track-item-artist';
                artistEl.textContent = h.artist;
                sub.appendChild(artistEl);
            }
            var albumLine = formatAlbumMeta(h.album, h.year);
            if (albumLine) {
                sub.appendChild(createTag(albumLine, 'tag-knowledge'));
            }
            info.appendChild(title);
            info.appendChild(sub);

            var actions = document.createElement('div');
            actions.className = 'track-actions';

            var ytQuery = [h.artist, h.title || h.raw, h.album].filter(Boolean).join(' ');
            var yt = document.createElement('a');
            yt.className = 'ext-link yt-link';
            yt.href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(ytQuery);
            yt.target = '_blank';
            yt.rel = 'noopener noreferrer';
            yt.title = 'Search on YouTube';
            yt.textContent = 'YT';
            yt.addEventListener('click', function (ev) { ev.stopPropagation(); });
            actions.appendChild(yt);

            var lyrBtn = document.createElement('button');
            lyrBtn.type = 'button';
            lyrBtn.className = 'track-edit';
            lyrBtn.title = 'View Lyrics';
            lyrBtn.setAttribute('aria-label', 'View lyrics');
            lyrBtn.textContent = '♪';
            lyrBtn.addEventListener('click', function (ev) {
                ev.stopPropagation();
                state.lyricsOverrideQuery = { title: h.title || h.raw, artist: h.artist || '', album: h.album || '' };
                toggleLyricsPanel(true);
            });
            actions.appendChild(lyrBtn);

            actions.appendChild(createRemoveButton('Remove history item', function () {
                removeHistoryItem(h.id);
            }));

            li.appendChild(num);
            li.appendChild(info);
            li.appendChild(actions);
            li.addEventListener('click', function () {
                if (h.stationId) playRadioStation(h.stationId);
            });
            frag.appendChild(li);
        });
        el.trackList.appendChild(frag);
    }

    function renderList() {
        if (state.activeTab === 'mp3') {
            if (state.mp3Subtab === 'local') {
                el.playlistHeading.textContent = 'Local';
                renderTrackItems(state.localTracks, 'local', true);
            } else {
                el.playlistHeading.textContent = 'GitHub MP3';
                renderTrackItems(getVisibleMp3Tracks(), 'mp3', false);
            }
        } else if (state.activeTab === 'radio') {
            renderRadioList();
        } else if (state.activeTab === 'podcast') {
            renderPodcastList();
        } else if (state.activeTab === 'history') {
            renderHistoryList();
        } else {
            renderLoveList();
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
        // Skin modal
        el.btnOpenSkins.addEventListener('click', openSkinModal);
        el.btnCloseSkins.addEventListener('click', closeSkinModal);
        el.skinModalBackdrop.addEventListener('click', closeSkinModal);

        // Edit modal
        el.btnCloseEdit.addEventListener('click', closeEditModal);
        el.btnCancelEdit.addEventListener('click', closeEditModal);
        el.editModalBackdrop.addEventListener('click', closeEditModal);
        el.formEditItem.addEventListener('submit', saveEditModal);
        el.btnCopyEditUrl.addEventListener('click', function () {
            var val = el.editUrlInput.value;
            if (!val) return;
            var markCopied = function () {
                el.btnCopyEditUrl.textContent = 'Copied';
                setTimeout(function () { el.btnCopyEditUrl.textContent = 'Copy'; }, 1200);
            };
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(val).then(markCopied).catch(function () {
                    el.editUrlInput.select();
                    try { document.execCommand('copy'); markCopied(); } catch (err) { /* ignore */ }
                });
            } else {
                el.editUrlInput.select();
                try { document.execCommand('copy'); markCopied(); } catch (err) { /* ignore */ }
            }
        });

        // Restore defaults
        el.btnRestoreDefaults.addEventListener('click', restoreDefaults);

        // Cover artwork thumbnail & lightbox modal
        el.btnArtworkThumb.addEventListener('click', openArtworkModal);
        el.btnCloseArtwork.addEventListener('click', closeArtworkModal);
        el.artworkModalBackdrop.addEventListener('click', closeArtworkModal);
        el.liveArtworkImg.addEventListener('error', function () {
            setCoverArtwork('');
        });
        el.discLabelArt.addEventListener('error', function () {
            el.discLabelArt.removeAttribute('src');
            el.discLabelArt.classList.add('hidden');
            el.discWrap.classList.remove('has-label-art');
        });

        // Lyrics toggle & close
        el.btnLyrics.addEventListener('click', function () {
            state.lyricsOverrideQuery = null;
            toggleLyricsPanel();
        });
        el.btnCloseLyrics.addEventListener('click', function () {
            toggleLyricsPanel(false);
        });

        // History clear
        el.btnClearHistory.addEventListener('click', clearRadioHistory);

        // Local MP3 recording & save modal
        el.btnRecord.addEventListener('click', function () {
            if (state.recording.busy) return;
            if (state.recording.active) stopMp3Recording();
            else startMp3Recording();
        });
        el.btnCloseRecord.addEventListener('click', function () { closeRecordModal(true); });
        el.btnDiscardRecord.addEventListener('click', function () { closeRecordModal(true); });
        el.recordModalBackdrop.addEventListener('click', function () { closeRecordModal(true); });
        el.formSaveRecord.addEventListener('submit', saveRecordedMp3);
        var autoSyncRecFilename = function () {
            if (!el.recFilenameInput.dataset.manual) {
                el.recFilenameInput.value = buildSuggestedFilename(el.recArtistInput.value, el.recTitleInput.value);
            }
        };
        el.recTitleInput.addEventListener('input', autoSyncRecFilename);
        el.recArtistInput.addEventListener('input', autoSyncRecFilename);
        el.recFilenameInput.addEventListener('input', function () {
            el.recFilenameInput.dataset.manual = '1';
        });

        // Launcher buttons on main player
        el.launchMp3.addEventListener('click', function () { toggleDrawerFromLauncher('mp3'); });
        el.launchRadio.addEventListener('click', function () { toggleDrawerFromLauncher('radio'); });
        el.launchPodcast.addEventListener('click', function () { toggleDrawerFromLauncher('podcast'); });
        el.launchLove.addEventListener('click', function () { toggleDrawerFromLauncher('love'); });
        el.launchHistory.addEventListener('click', function () { toggleDrawerFromLauncher('history'); });

        // Drawer close & tabs
        el.btnCloseDrawer.addEventListener('click', closeDrawer);
        el.drawerBackdrop.addEventListener('click', closeDrawer);
        el.tabMp3.addEventListener('click', function () { switchTab('mp3'); });
        el.tabRadio.addEventListener('click', function () { switchTab('radio'); });
        el.tabPodcast.addEventListener('click', function () { switchTab('podcast'); });
        el.tabLove.addEventListener('click', function () { switchTab('love'); });
        el.tabHistory.addEventListener('click', function () { switchTab('history'); });

        // MP3 sub-tabs
        el.subtabGithub.addEventListener('click', function () {
            state.mp3Subtab = 'github';
            state.searchQuery = '';
            el.searchInput.value = '';
            renderAll();
        });
        el.subtabLocal.addEventListener('click', function () {
            state.mp3Subtab = 'local';
            state.searchQuery = '';
            el.searchInput.value = '';
            renderAll();
        });

        el.alertClose.addEventListener('click', hideBanner);

        // Favorite current playing
        el.btnFavCurrent.addEventListener('click', function () {
            var track = state.playingQueue[state.currentIndex];
            var entry = getFavEntryForTrack(track);
            if (entry) toggleFavorite(entry);
        });

        // Player transport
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

        // Local pickers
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

        // Podcast form & navigation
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

        // Filter toggle, active chips & pills
        el.btnToggleFilters.addEventListener('click', function () {
            state.filtersExpanded = !state.filtersExpanded;
            renderTabsAndHeader();
        });
        el.activeFilterSummary.addEventListener('click', function (e) {
            var btn = e.target.closest('[data-clear-filter]');
            if (!btn) return;
            var which = btn.getAttribute('data-clear-filter');
            if (which === 'cat' || which === 'all') state.categoryFilter = 'All';
            if (which === 'lang' || which === 'all') state.langFilter = 'All';
            if (which === 'genre' || which === 'all') state.genreFilter = 'All';
            renderAll();
        });
        el.trackList.addEventListener('scroll', function () {
            if (window.innerWidth <= 640 && state.filtersExpanded && el.trackList.scrollTop > 36) {
                state.filtersExpanded = false;
                renderTabsAndHeader();
            }
        }, { passive: true });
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
        el.filterGenres.addEventListener('click', function (e) {
            var btn = e.target.closest('[data-genre]');
            if (!btn) return;
            var next = btn.getAttribute('data-genre');
            state.genreFilter = (state.genreFilter === next && next !== 'All') ? 'All' : next;
            renderAll();
        });
        el.loveFilterBar.addEventListener('click', function (e) {
            var btn = e.target.closest('.pill');
            if (!btn) return;
            state.loveTypeFilter = btn.getAttribute('data-love-type');
            renderAll();
        });

        el.searchInput.addEventListener('input', function () {
            state.searchQuery = el.searchInput.value;
            renderList();
        });

        // Audio events
        el.audio.addEventListener('play', function () {
            setPlayingUI(true);
            var track = state.playingQueue[state.currentIndex];
            if (track && track.isLive) startNowPlayingPolling(track);
            renderList();
        });
        el.audio.addEventListener('pause', function () {
            setPlayingUI(false);
            stopNowPlayingPolling(false);
            renderList();
        });
        document.addEventListener('visibilitychange', function () {
            if (!document.hidden && state.isPlaying && state.isLive) {
                var track = state.playingQueue[state.currentIndex];
                if (track && track.isLive) fetchNowPlaying(track, state.nowPlayingToken);
            }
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
        el.audio.addEventListener('ended', function () { playNext(true); });
        el.audio.addEventListener('error', function () {
            if (!el.audio.src && !state.hls) return;
            var track = state.playingQueue[state.currentIndex];
            setPlayingUI(false);
            showBanner('Unable to play: ' + (track ? track.title : 'audio'));
        });

        // Drag & Drop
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
            if (e.key === 'Escape') {
                if (!el.recordModal.classList.contains('hidden')) closeRecordModal(true);
                else if (!el.artworkModal.classList.contains('hidden')) closeArtworkModal();
                else if (!el.editModal.classList.contains('hidden')) closeEditModal();
                else if (!el.skinModal.classList.contains('hidden')) closeSkinModal();
                else if (state.drawerOpen) closeDrawer();
                return;
            }
            var tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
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

        // Media Session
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
            } catch (err) { /* ignore */ }
        }
    }

    /* ---------------- Local Client-Side MP3 Recorder & ID3v2.3 ---------------- */

    function ensureLameJs() {
        if (window.lamejs && window.lamejs.Mp3Encoder) {
            return Promise.resolve(window.lamejs);
        }
        if (lameLoadPromise) return lameLoadPromise;
        lameLoadPromise = new Promise(function (resolve, reject) {
            var script = document.createElement('script');
            script.src = LAMEJS_CDN;
            script.async = true;
            script.crossOrigin = 'anonymous';
            script.onload = function () {
                if (window.lamejs && window.lamejs.Mp3Encoder) {
                    resolve(window.lamejs);
                } else {
                    lameLoadPromise = null;
                    reject(new Error('MP3 encoder failed to initialize.'));
                }
            };
            script.onerror = function () {
                lameLoadPromise = null;
                reject(new Error('Could not load MP3 encoder library. Check internet connection.'));
            };
            document.head.appendChild(script);
        });
        return lameLoadPromise;
    }

    function pad2(n) {
        return n < 10 ? ('0' + n) : String(n);
    }

    function timestampSlug() {
        var d = new Date();
        return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' +
            pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
    }

    function sanitizeFilename(name) {
        var base = String(name || '')
            .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        base = base.replace(/\.mp3$/i, '').replace(/[. ]+$/, '').trim();
        if (!base) base = 'recording-' + timestampSlug();
        if (base.length > 140) base = base.slice(0, 140).trim();
        return base + '.mp3';
    }

    function buildSuggestedFilename(artist, title) {
        var a = String(artist || '').trim();
        var t = String(title || '').trim();
        if (a && t) return sanitizeFilename(a + ' - ' + t);
        if (t || a) return sanitizeFilename(t || a);
        return sanitizeFilename('recording-' + timestampSlug());
    }

    function formatBytes(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
    }

    function encodeUtf16LeWithBom(str) {
        var s = String(str || '');
        var out = new Uint8Array(3 + s.length * 2);
        out[0] = 0x01; // UTF-16 with BOM
        out[1] = 0xFF;
        out[2] = 0xFE;
        for (var i = 0; i < s.length; i++) {
            var code = s.charCodeAt(i);
            out[3 + i * 2] = code & 0xff;
            out[3 + i * 2 + 1] = (code >>> 8) & 0xff;
        }
        return out;
    }

    function writeUint32BE(arr, offset, val) {
        arr[offset] = (val >>> 24) & 0xff;
        arr[offset + 1] = (val >>> 16) & 0xff;
        arr[offset + 2] = (val >>> 8) & 0xff;
        arr[offset + 3] = val & 0xff;
    }

    function writeSynchsafe32(arr, offset, val) {
        arr[offset] = (val >>> 21) & 0x7f;
        arr[offset + 1] = (val >>> 14) & 0x7f;
        arr[offset + 2] = (val >>> 7) & 0x7f;
        arr[offset + 3] = val & 0x7f;
    }

    function buildId3Frame(id, payload) {
        var frame = new Uint8Array(10 + payload.length);
        for (var i = 0; i < 4; i++) {
            frame[i] = id.charCodeAt(i) & 0x7f;
        }
        writeUint32BE(frame, 4, payload.length);
        frame[8] = 0;
        frame[9] = 0;
        frame.set(payload, 10);
        return frame;
    }

    function buildId3TextFrame(id, text) {
        var clean = String(text || '').trim();
        if (!clean) return null;
        return buildId3Frame(id, encodeUtf16LeWithBom(clean));
    }

    function buildId3CommFrame(text) {
        var clean = String(text || '').trim();
        if (!clean) return null;
        var payload = new Uint8Array(1 + 3 + 4 + 2 + clean.length * 2);
        payload[0] = 0x01; // UTF-16 with BOM
        payload[1] = 0x65; // 'e'
        payload[2] = 0x6e; // 'n'
        payload[3] = 0x67; // 'g'
        payload[4] = 0xFF; // empty UTF-16LE description + null terminator
        payload[5] = 0xFE;
        payload[6] = 0x00;
        payload[7] = 0x00;
        payload[8] = 0xFF; // text BOM
        payload[9] = 0xFE;
        for (var i = 0; i < clean.length; i++) {
            var code = clean.charCodeAt(i);
            payload[10 + i * 2] = code & 0xff;
            payload[10 + i * 2 + 1] = (code >>> 8) & 0xff;
        }
        return buildId3Frame('COMM', payload);
    }

    function buildId3ApicFrame(mime, imageBytes) {
        if (!mime || !imageBytes || !imageBytes.length) return null;
        var mimeStr = String(mime).toLowerCase().split(';')[0].trim();
        var payload = new Uint8Array(1 + mimeStr.length + 1 + 1 + 1 + imageBytes.length);
        var off = 0;
        payload[off++] = 0x00; // ISO-8859-1 for mime & empty desc
        for (var i = 0; i < mimeStr.length; i++) {
            payload[off++] = mimeStr.charCodeAt(i) & 0x7f;
        }
        payload[off++] = 0x00; // mime null terminator
        payload[off++] = 0x03; // Cover (front)
        payload[off++] = 0x00; // empty desc null terminator
        payload.set(imageBytes, off);
        return buildId3Frame('APIC', payload);
    }

    function buildId3v23Tag(meta) {
        var frames = [];
        var fTitle = buildId3TextFrame('TIT2', meta && meta.title);
        var fArtist = buildId3TextFrame('TPE1', meta && meta.artist);
        var fAlbum = buildId3TextFrame('TALB', meta && meta.album);
        var yearDigits = String((meta && meta.year) || '').replace(/\D/g, '').slice(0, 4);
        var fYear = yearDigits.length === 4 ? buildId3TextFrame('TYER', yearDigits) : null;
        var fComm = buildId3CommFrame(meta && meta.comment);
        var fApic = (meta && meta.artworkBytes && meta.artworkMime)
            ? buildId3ApicFrame(meta.artworkMime, meta.artworkBytes)
            : null;

        if (fTitle) frames.push(fTitle);
        if (fArtist) frames.push(fArtist);
        if (fAlbum) frames.push(fAlbum);
        if (fYear) frames.push(fYear);
        if (fComm) frames.push(fComm);
        if (fApic) frames.push(fApic);

        if (!frames.length) return new Uint8Array(0);

        var totalFrameBytes = 0;
        for (var i = 0; i < frames.length; i++) {
            totalFrameBytes += frames[i].length;
        }
        var tag = new Uint8Array(10 + totalFrameBytes);
        tag[0] = 0x49; // 'I'
        tag[1] = 0x44; // 'D'
        tag[2] = 0x33; // '3'
        tag[3] = 0x03; // version 2.3
        tag[4] = 0x00; // revision 0
        tag[5] = 0x00; // flags
        writeSynchsafe32(tag, 6, totalFrameBytes);
        var off = 10;
        for (var j = 0; j < frames.length; j++) {
            tag.set(frames[j], off);
            off += frames[j].length;
        }
        return tag;
    }

    function fetchArtworkBytesForId3(url) {
        if (!url) return Promise.resolve(null);
        return fetch(url, { mode: 'cors' })
            .then(function (res) {
                if (!res || !res.ok) return null;
                var ct = String(res.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
                if (ct !== 'image/jpeg' && ct !== 'image/png') return null;
                return res.arrayBuffer().then(function (buf) {
                    if (!buf || buf.byteLength === 0 || buf.byteLength > 2 * 1024 * 1024) return null;
                    return { mime: ct, bytes: new Uint8Array(buf) };
                });
            })
            .catch(function () {
                return null;
            });
    }

    function floatToInt16(floatArr) {
        var len = floatArr.length;
        var out = new Int16Array(len);
        for (var i = 0; i < len; i++) {
            var s = floatArr[i];
            if (s > 1) s = 1;
            else if (s < -1) s = -1;
            out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7FFF);
        }
        return out;
    }

    function copyMp3Chunk(buf) {
        if (!buf || !buf.length) return null;
        return new Uint8Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    }

    function getCurrentRecordingMeta() {
        var track = state.playingQueue[state.currentIndex];
        if (state.isLive && (state.liveTitle || state.liveNowPlaying)) {
            return {
                title: state.liveTitle || state.liveNowPlaying || '',
                artist: state.liveArtist || '',
                album: state.liveAlbum || '',
                year: state.liveYear || '',
                station: (track && track.title) || '',
                artwork: state.liveArtwork || '',
                rawKey: state.liveNowPlaying || ''
            };
        }
        if (track) {
            return {
                title: track.title || '',
                artist: track.artist || '',
                album: state.liveAlbum || track.album || '',
                year: state.liveYear || '',
                station: track.isLive ? (track.title || '') : '',
                artwork: state.liveArtwork || '',
                rawKey: track.id || track.title || ''
            };
        }
        return { title: '', artist: '', album: '', year: '', station: '', artwork: '', rawKey: '' };
    }

    function syncActiveRecordingMeta() {
        var rec = state.recording;
        if (!rec.active || !rec.meta) return;
        if (rec.meta.rawKey && state.liveNowPlaying && rec.meta.rawKey === state.liveNowPlaying) {
            if (!rec.meta.album && state.liveAlbum) rec.meta.album = state.liveAlbum;
            if (!rec.meta.year && state.liveYear) rec.meta.year = state.liveYear;
            if (!rec.meta.artwork && state.liveArtwork) rec.meta.artwork = state.liveArtwork;
        }
    }

    function capturePlaybackStream() {
        var canDirectCapture = state.playingSource === 'local' ||
            (state.playingSource === 'mp3' && window.location.protocol !== 'file:');

        if (canDirectCapture) {
            var captureFn = el.audio.captureStream || el.audio.mozCaptureStream;
            if (typeof captureFn === 'function') {
                try {
                    var directStream = captureFn.call(el.audio);
                    if (directStream && directStream.getAudioTracks().length > 0) {
                        return Promise.resolve({ stream: directStream, ownsTracks: false });
                    }
                } catch (err) {
                    // Fall through to tab audio capture
                }
            }
        }

        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
            return Promise.reject(new Error('Tab audio capture requires Chrome or Edge over HTTPS or localhost.'));
        }

        return navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: {
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false
            },
            preferCurrentTab: true,
            selfBrowserSurface: 'include',
            systemAudio: 'include'
        }).then(function (displayStream) {
            var audioTracks = displayStream.getAudioTracks();
            if (!audioTracks || audioTracks.length === 0) {
                displayStream.getTracks().forEach(function (t) { t.stop(); });
                throw new Error("No audio track shared. Select this browser tab and enable 'Share tab audio'.");
            }
            displayStream.getVideoTracks().forEach(function (t) {
                t.enabled = false;
            });
            return { stream: displayStream, ownsTracks: true };
        });
    }

    function updateRecordButtonUI() {
        var rec = state.recording;
        el.btnRecord.classList.toggle('recording', rec.active);
        el.btnRecord.setAttribute('aria-pressed', rec.active ? 'true' : 'false');
        el.btnRecord.disabled = rec.busy;
        if (rec.busy) {
            el.btnRecordLabel.textContent = 'Preparing...';
        } else if (rec.active) {
            var secs = rec.sampleRate > 0 ? (rec.samplesEncoded / rec.sampleRate) : 0;
            el.btnRecordLabel.textContent = 'Stop • ' + formatTime(secs);
        } else {
            el.btnRecordLabel.textContent = 'Rec MP3';
        }
    }

    function startMp3Recording() {
        var rec = state.recording;
        if (rec.active || rec.busy) return;
        rec.busy = true;
        updateRecordButtonUI();

        ensureLameJs()
            .then(function (lamejs) {
                return capturePlaybackStream().then(function (cap) {
                    return { lamejs: lamejs, cap: cap };
                });
            })
            .then(function (ctxObj) {
                var lamejs = ctxObj.lamejs;
                var stream = ctxObj.cap.stream;
                var ownsTracks = ctxObj.cap.ownsTracks;
                var AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) {
                    if (ownsTracks) stream.getTracks().forEach(function (t) { t.stop(); });
                    throw new Error('Web Audio API is not supported in this browser.');
                }

                var audioCtx = new AudioCtx();
                if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
                    audioCtx.resume().catch(function () { /* ignore */ });
                }
                var audioTracks = stream.getAudioTracks();
                var audioOnlyStream = new MediaStream(audioTracks);
                var sourceNode = audioCtx.createMediaStreamSource(audioOnlyStream);
                var processorNode = audioCtx.createScriptProcessor(4096, 2, 2);
                var gainNode = audioCtx.createGain();
                gainNode.gain.value = 0;

                var sampleRate = audioCtx.sampleRate || 44100;
                var encoder = new lamejs.Mp3Encoder(2, sampleRate, 192);

                rec.stream = stream;
                rec.ownsTracks = ownsTracks;
                rec.audioCtx = audioCtx;
                rec.sourceNode = sourceNode;
                rec.processorNode = processorNode;
                rec.gainNode = gainNode;
                rec.encoder = encoder;
                rec.mp3Chunks = [];
                rec.sampleRate = sampleRate;
                rec.samplesEncoded = 0;
                rec.meta = getCurrentRecordingMeta();
                rec.active = true;
                rec.busy = false;

                processorNode.onaudioprocess = function (evt) {
                    if (!rec.active || !rec.encoder) return;
                    var input = evt.inputBuffer;
                    var leftFloat = input.getChannelData(0);
                    var rightFloat = input.numberOfChannels > 1 ? input.getChannelData(1) : leftFloat;
                    var leftInt16 = floatToInt16(leftFloat);
                    var rightInt16 = floatToInt16(rightFloat);
                    var encoded = rec.encoder.encodeBuffer(leftInt16, rightInt16);
                    var chunk = copyMp3Chunk(encoded);
                    if (chunk) rec.mp3Chunks.push(chunk);
                    rec.samplesEncoded += leftFloat.length;
                };

                sourceNode.connect(processorNode);
                processorNode.connect(gainNode);
                gainNode.connect(audioCtx.destination);

                if (audioTracks[0]) {
                    audioTracks[0].onended = function () {
                        if (rec.active) stopMp3Recording();
                    };
                }

                rec.timer = setInterval(updateRecordButtonUI, 500);
                updateRecordButtonUI();
            })
            .catch(function (err) {
                rec.busy = false;
                rec.active = false;
                updateRecordButtonUI();
                var errName = err && err.name ? String(err.name) : '';
                if (errName === 'NotAllowedError' || errName === 'AbortError') {
                    return;
                }
                showBanner((err && err.message) ? err.message : 'Unable to start MP3 recording.');
            });
    }

    function stopMp3Recording() {
        var rec = state.recording;
        if (!rec.active) return;
        rec.active = false;

        if (rec.timer) {
            clearInterval(rec.timer);
            rec.timer = null;
        }

        if (rec.processorNode) {
            rec.processorNode.onaudioprocess = null;
            try { rec.processorNode.disconnect(); } catch (err) { /* ignore */ }
        }
        if (rec.sourceNode) {
            try { rec.sourceNode.disconnect(); } catch (err) { /* ignore */ }
        }
        if (rec.gainNode) {
            try { rec.gainNode.disconnect(); } catch (err) { /* ignore */ }
        }

        if (rec.encoder) {
            try {
                var tail = copyMp3Chunk(rec.encoder.flush());
                if (tail) rec.mp3Chunks.push(tail);
            } catch (err) { /* ignore */ }
        }

        if (rec.audioCtx) {
            try { rec.audioCtx.close(); } catch (err) { /* ignore */ }
        }

        if (rec.ownsTracks && rec.stream) {
            rec.stream.getTracks().forEach(function (t) {
                try { t.onended = null; t.stop(); } catch (err) { /* ignore */ }
            });
        }

        var chunks = rec.mp3Chunks;
        var totalBytes = 0;
        for (var i = 0; i < chunks.length; i++) {
            totalBytes += chunks[i].length;
        }
        var duration = rec.sampleRate > 0 ? (rec.samplesEncoded / rec.sampleRate) : 0;
        var meta = rec.meta || {};

        rec.stream = null;
        rec.ownsTracks = false;
        rec.audioCtx = null;
        rec.sourceNode = null;
        rec.processorNode = null;
        rec.gainNode = null;
        rec.encoder = null;
        rec.mp3Chunks = [];
        rec.samplesEncoded = 0;
        updateRecordButtonUI();

        if (totalBytes === 0) {
            showBanner('No audio captured. Make sure audio is playing while recording.');
            return;
        }

        rec.pendingChunks = chunks;
        rec.pendingDuration = duration;
        rec.pendingArtworkUrl = meta.artwork || '';
        openRecordModal(meta, totalBytes, duration);
    }

    function openRecordModal(meta, totalBytes, duration) {
        el.recTitleInput.value = (meta && meta.title) || '';
        el.recArtistInput.value = (meta && meta.artist) || '';
        el.recAlbumInput.value = (meta && meta.album) || '';
        el.recYearInput.value = (meta && meta.year) || '';
        delete el.recFilenameInput.dataset.manual;
        el.recFilenameInput.value = buildSuggestedFilename(el.recArtistInput.value, el.recTitleInput.value);
        el.recordModalMeta.textContent = formatTime(duration) + ' • ' + formatBytes(totalBytes) + ' • 192 kbps MP3';
        el.btnSaveRecord.disabled = false;
        el.btnSaveRecord.textContent = 'Save MP3';
        el.recordModal.classList.remove('hidden');
        setTimeout(function () {
            try { el.recTitleInput.focus(); } catch (err) { /* ignore */ }
        }, 0);
    }

    function closeRecordModal(discard) {
        el.recordModal.classList.add('hidden');
        if (discard) {
            state.recording.pendingChunks = null;
            state.recording.pendingDuration = 0;
            state.recording.pendingArtworkUrl = '';
            state.recording.meta = null;
        }
    }

    function saveRecordedMp3(e) {
        e.preventDefault();
        var rec = state.recording;
        if (!rec.pendingChunks || !rec.pendingChunks.length) {
            closeRecordModal(true);
            return;
        }

        var chunks = rec.pendingChunks;
        var title = el.recTitleInput.value.trim();
        var artist = el.recArtistInput.value.trim();
        var album = el.recAlbumInput.value.trim();
        var year = el.recYearInput.value.trim();
        var station = (rec.meta && rec.meta.station) || '';
        var comment = station ? ('Recorded from ' + station) : '';
        var filename = sanitizeFilename(el.recFilenameInput.value || buildSuggestedFilename(artist, title));
        var artworkUrl = rec.pendingArtworkUrl || '';

        el.btnSaveRecord.disabled = true;
        el.btnSaveRecord.textContent = 'Saving...';

        fetchArtworkBytesForId3(artworkUrl)
            .then(function (art) {
                var id3Bytes = buildId3v23Tag({
                    title: title,
                    artist: artist,
                    album: album,
                    year: year,
                    comment: comment,
                    artworkMime: art ? art.mime : '',
                    artworkBytes: art ? art.bytes : null
                });
                var parts = id3Bytes.length ? [id3Bytes].concat(chunks) : chunks;
                var blob = new Blob(parts, { type: 'audio/mpeg' });
                var url = URL.createObjectURL(blob);
                var link = document.createElement('a');
                link.href = url;
                link.download = filename;
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
                setTimeout(function () {
                    URL.revokeObjectURL(url);
                }, 5000);
                closeRecordModal(true);
                showBanner('Saved ' + filename + ' locally to your device.', 'info');
            })
            .catch(function (err) {
                el.btnSaveRecord.disabled = false;
                el.btnSaveRecord.textContent = 'Save MP3';
                showBanner((err && err.message) ? err.message : 'Failed to save MP3 file.');
            });
    }

    function init() {
        loadSettings();
        loadCustomItems();
        applySkin(state.skin, false);
        renderSkinGrid();
        applyVolume();
        bindEvents();
        renderAll();
        loadMp3Playlist();
        loadCatalog();
    }

    init();
})();
