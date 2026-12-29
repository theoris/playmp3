(function () {
    'use strict';

    var AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|flac|aac|opus)$/i;
    var STORAGE_KEY = 'app33_player_settings_v1';

    var state = {
        defaultTracks: [],
        defaultUpdatedAt: '',
        localTracks: [],
        activeSource: 'default', // 'default' | 'local'
        currentIndex: -1,
        isPlaying: false,
        loopMode: 'off', // 'off' | 'all' | 'one'
        shuffle: false,
        shuffleOrder: [],
        shufflePos: -1,
        volume: 0.85,
        muted: false,
        searchQuery: '',
        isSeeking: false,
        dragDepth: 0
    };

    var el = {
        audio: document.getElementById('audio'),
        playerCard: document.getElementById('player-card'),
        tabDefault: document.getElementById('tab-default'),
        tabLocal: document.getElementById('tab-local'),
        defaultCount: document.getElementById('default-count'),
        localCount: document.getElementById('local-count'),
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
        playlistHeading: document.getElementById('playlist-heading'),
        playlistCount: document.getElementById('playlist-count'),
        playlistUpdated: document.getElementById('playlist-updated'),
        playlistFilteredInfo: document.getElementById('playlist-filtered-info'),
        btnAddFiles: document.getElementById('btn-add-files'),
        btnAddFolder: document.getElementById('btn-add-folder'),
        btnClearLocal: document.getElementById('btn-clear-local'),
        searchInput: document.getElementById('search-input'),
        trackList: document.getElementById('track-list'),
        emptyState: document.getElementById('empty-state'),
        emptyTitle: document.getElementById('empty-title'),
        emptyDesc: document.getElementById('empty-desc'),
        inputFiles: document.getElementById('input-files'),
        inputFolder: document.getElementById('input-folder'),
        dropOverlay: document.getElementById('drop-overlay')
    };

    function getActiveTracks() {
        return state.activeSource === 'local' ? state.localTracks : state.defaultTracks;
    }

    function saveSettings() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                volume: state.volume,
                muted: state.muted,
                loopMode: state.loopMode,
                shuffle: state.shuffle
            }));
        } catch (err) {
            // Ignore storage errors (e.g., private browsing)
        }
    }

    function loadSettings() {
        try {
            var raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return;
            var parsed = JSON.parse(raw);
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
        } catch (err) {
            // Ignore invalid stored settings
        }
    }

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

    function updateRangeFill(inputEl, ratio) {
        var clamped = Math.max(0, Math.min(1, isFinite(ratio) ? ratio : 0));
        inputEl.style.backgroundSize = (clamped * 100).toFixed(2) + '% 100%';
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
        var tracks = getActiveTracks();
        var n = tracks.length;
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
            if (
                typeof avoidFirstIndex === 'number' &&
                shuffled.length > 1 &&
                shuffled[0] === avoidFirstIndex
            ) {
                var swapIdx = 1 + Math.floor(Math.random() * (shuffled.length - 1));
                var temp = shuffled[0];
                shuffled[0] = shuffled[swapIdx];
                shuffled[swapIdx] = temp;
            }
            state.shuffleOrder = shuffled;
            state.shufflePos = 0;
        }
    }

    function normalizeDefaultManifest(manifest) {
        if (!manifest || !Array.isArray(manifest.tracks)) {
            return { tracks: [], updatedAt: '' };
        }
        var tracks = manifest.tracks
            .filter(function (t) { return t && typeof t.file === 'string' && t.file.length > 0; })
            .map(function (t) {
                return {
                    title: t.title || t.file,
                    artist: t.artist || '',
                    folder: t.folder || '',
                    url: t.file,
                    isLocal: false
                };
            });
        return {
            tracks: tracks,
            updatedAt: typeof manifest.updatedAt === 'string' ? manifest.updatedAt : ''
        };
    }

    function formatUpdatedAt(isoString) {
        if (!isoString) return '';
        var d = new Date(isoString);
        if (isNaN(d.getTime())) return '';
        return d.toLocaleString('th-TH', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    function loadDefaultPlaylist() {
        var fallbackData = normalizeDefaultManifest(window.DEFAULT_PLAYLIST);
        var applyData = function (data) {
            state.defaultTracks = data.tracks;
            state.defaultUpdatedAt = data.updatedAt;
            if (state.activeSource === 'default') {
                if (state.defaultTracks.length > 0 && state.currentIndex === -1) {
                    loadTrack(0, false);
                }
                if (state.shuffle) {
                    rebuildShuffleOrder(true);
                }
            }
            renderAll();
        };

        var isHttp = location.protocol === 'http:' || location.protocol === 'https:';
        if (!isHttp) {
            applyData(fallbackData);
            return;
        }

        fetch('mp3/playlist.json?t=' + Date.now(), { cache: 'no-store' })
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.json();
            })
            .then(function (json) {
                applyData(normalizeDefaultManifest(json));
            })
            .catch(function () {
                applyData(fallbackData);
            });
    }

    function updateMediaSession(track) {
        if (!('mediaSession' in navigator)) return;
        try {
            if (!track) {
                navigator.mediaSession.metadata = null;
                return;
            }
            navigator.mediaSession.metadata = new MediaMetadata({
                title: track.title || 'Unknown Title',
                artist: track.artist || (track.isLocal ? 'Local File' : 'Default MP3'),
                album: track.folder || (track.isLocal ? 'ไฟล์ในเครื่อง' : 'mp3/')
            });
        } catch (err) {
            // Ignore unsupported MediaSession metadata
        }
    }

    function setPlayingUI(playing) {
        state.isPlaying = playing;
        el.playerCard.classList.toggle('is-playing', playing);
        el.iconPlay.classList.toggle('hidden', playing);
        el.iconPause.classList.toggle('hidden', !playing);
        el.btnPlay.setAttribute('aria-label', playing ? 'หยุดชั่วคราว' : 'เล่นเพลง');
        if ('mediaSession' in navigator) {
            try {
                navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
            } catch (err) {
                // ignore
            }
        }
    }

    function loadTrack(index, autoPlay) {
        var tracks = getActiveTracks();
        if (index < 0 || index >= tracks.length) {
            el.audio.pause();
            el.audio.removeAttribute('src');
            el.audio.load();
            state.currentIndex = -1;
            setPlayingUI(false);
            updateNowPlayingUI();
            renderPlaylist();
            return;
        }

        state.currentIndex = index;
        var track = tracks[index];

        if (state.shuffle) {
            var posInOrder = state.shuffleOrder.indexOf(index);
            if (posInOrder === -1) {
                rebuildShuffleOrder(true);
            } else {
                state.shufflePos = posInOrder;
            }
        }

        hideBanner();
        el.audio.src = track.url;
        el.audio.currentTime = 0;
        el.currentTime.textContent = '00:00';
        el.totalTime.textContent = '00:00';
        el.seekBar.value = '0';
        updateRangeFill(el.seekBar, 0);

        updateNowPlayingUI();
        updateMediaSession(track);
        renderPlaylist();

        if (autoPlay) {
            playAudio();
        }
    }

    function playAudio() {
        var tracks = getActiveTracks();
        if (tracks.length === 0) {
            showBanner('ยังไม่มีเพลงในรายการ กรุณาเพิ่มไฟล์ลงโฟลเดอร์ mp3 หรือเลือกไฟล์จากเครื่อง', 'info');
            return;
        }
        if (state.currentIndex < 0 || state.currentIndex >= tracks.length) {
            loadTrack(0, true);
            return;
        }
        if (!el.audio.src) {
            el.audio.src = tracks[state.currentIndex].url;
        }
        var promise = el.audio.play();
        if (promise && typeof promise.then === 'function') {
            promise.catch(function (err) {
                if (err && err.name === 'AbortError') return;
                setPlayingUI(false);
                if (err && err.name === 'NotAllowedError') {
                    showBanner('เบราว์เซอร์บล็อกการเล่นอัตโนมัติ กรุณากดปุ่ม Play อีกครั้ง', 'info');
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
        el.audio.pause();
        if (el.audio.readyState > 0) {
            el.audio.currentTime = 0;
        }
        el.currentTime.textContent = '00:00';
        el.seekBar.value = '0';
        updateRangeFill(el.seekBar, 0);
        setPlayingUI(false);
    }

    function playNext(fromEnded) {
        var tracks = getActiveTracks();
        var n = tracks.length;
        if (n === 0) return;

        if (fromEnded && state.loopMode === 'one') {
            el.audio.currentTime = 0;
            playAudio();
            return;
        }

        if (state.shuffle) {
            if (state.shuffleOrder.length !== n) {
                rebuildShuffleOrder(true);
            }
            if (state.shufflePos < state.shuffleOrder.length - 1) {
                state.shufflePos++;
                loadTrack(state.shuffleOrder[state.shufflePos], true);
            } else if (state.loopMode === 'all' || !fromEnded) {
                var lastTrackIdx = state.currentIndex;
                rebuildShuffleOrder(false, lastTrackIdx);
                loadTrack(state.shuffleOrder[0], true);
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
        loadTrack(nextIdx, true);
    }

    function playPrev() {
        var tracks = getActiveTracks();
        var n = tracks.length;
        if (n === 0) return;

        if (el.audio.currentTime > 3) {
            el.audio.currentTime = 0;
            return;
        }

        if (state.shuffle) {
            if (state.shuffleOrder.length !== n) {
                rebuildShuffleOrder(true);
            }
            if (state.shufflePos > 0) {
                state.shufflePos--;
                loadTrack(state.shuffleOrder[state.shufflePos], true);
            } else if (state.loopMode === 'all') {
                state.shufflePos = state.shuffleOrder.length - 1;
                loadTrack(state.shuffleOrder[state.shufflePos], true);
            } else {
                el.audio.currentTime = 0;
            }
            return;
        }

        var prevIdx = state.currentIndex - 1;
        if (prevIdx < 0) {
            if (state.loopMode === 'all') {
                prevIdx = n - 1;
            } else {
                el.audio.currentTime = 0;
                return;
            }
        }
        loadTrack(prevIdx, true);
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

    function switchSource(source) {
        if (source === state.activeSource) return;
        stopAudio();
        state.activeSource = source;
        state.currentIndex = -1;
        state.searchQuery = '';
        el.searchInput.value = '';
        hideBanner();

        var tracks = getActiveTracks();
        if (tracks.length > 0) {
            loadTrack(0, false);
        } else {
            el.audio.removeAttribute('src');
            el.audio.load();
            updateNowPlayingUI();
            updateMediaSession(null);
        }

        if (state.shuffle) {
            rebuildShuffleOrder(true);
        }
        renderAll();
    }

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
                title: meta.title,
                artist: meta.artist,
                folder: folder,
                sortKey: (relPath || file.name).toLowerCase(),
                url: URL.createObjectURL(file),
                isLocal: true
            });
        }

        if (added.length === 0) {
            showBanner('ไม่พบไฟล์เสียงที่รองรับ (รองรับ .mp3, .wav, .ogg, .m4a, .flac, .aac, .opus)', 'info');
            return;
        }

        added.sort(function (a, b) {
            return a.sortKey.localeCompare(b.sortKey, 'th');
        });

        var wasIdle = !state.isPlaying;
        var prevLocalCount = state.localTracks.length;
        state.localTracks = state.localTracks.concat(added);

        if (state.activeSource !== 'local') {
            stopAudio();
            state.activeSource = 'local';
            state.currentIndex = -1;
            state.searchQuery = '';
            el.searchInput.value = '';
        }

        if (state.shuffle) {
            rebuildShuffleOrder(true);
        }

        renderAll();

        if (prevLocalCount === 0) {
            loadTrack(0, wasIdle);
        } else if (state.currentIndex === -1) {
            loadTrack(0, false);
        }

        showBanner('เพิ่มเพลงจากเครื่องแล้ว ' + added.length + ' เพลง (เล่นในเครื่องทันที ไม่อัปโหลด)', 'info');
    }

    function removeLocalTrack(index) {
        if (state.activeSource !== 'local') return;
        if (index < 0 || index >= state.localTracks.length) return;

        var removed = state.localTracks[index];
        if (removed && removed.url) {
            URL.revokeObjectURL(removed.url);
        }

        var wasPlaying = state.isPlaying;
        state.localTracks.splice(index, 1);

        if (state.localTracks.length === 0) {
            stopAudio();
            el.audio.removeAttribute('src');
            el.audio.load();
            state.currentIndex = -1;
            state.shuffleOrder = [];
            state.shufflePos = -1;
            updateNowPlayingUI();
            updateMediaSession(null);
            renderAll();
            return;
        }

        if (index < state.currentIndex) {
            state.currentIndex--;
        } else if (index === state.currentIndex) {
            var nextIndex = Math.min(index, state.localTracks.length - 1);
            loadTrack(nextIndex, wasPlaying);
        }

        if (state.shuffle) {
            rebuildShuffleOrder(true);
        }

        renderAll();
    }

    function clearLocalTracks() {
        if (state.localTracks.length === 0) return;
        if (state.activeSource === 'local') {
            stopAudio();
            el.audio.removeAttribute('src');
            el.audio.load();
            state.currentIndex = -1;
            updateMediaSession(null);
        }
        state.localTracks.forEach(function (track) {
            if (track && track.url) {
                URL.revokeObjectURL(track.url);
            }
        });
        state.localTracks = [];
        if (state.shuffle && state.activeSource === 'local') {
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
                        for (var i = 0; i < entries.length; i++) {
                            collected.push(entries[i]);
                        }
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
            if (!entry) {
                resolve([]);
                return;
            }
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
                        nested.forEach(function (arr) {
                            flat = flat.concat(arr);
                        });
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
                Promise.all(entries.map(function (en) {
                    return traverseEntry(en, '');
                })).then(function (results) {
                    var flat = [];
                    results.forEach(function (arr) {
                        flat = flat.concat(arr);
                    });
                    addLocalFiles(flat);
                });
                return;
            }
        }

        if (dt.files && dt.files.length > 0) {
            addLocalFiles(dt.files);
        }
    }

    function updateNowPlayingUI() {
        var tracks = getActiveTracks();
        var isLocal = state.activeSource === 'local';
        el.trackSourcePill.textContent = isLocal ? 'ไฟล์ในเครื่อง' : 'Default MP3';

        if (state.currentIndex >= 0 && state.currentIndex < tracks.length) {
            var t = tracks[state.currentIndex];
            el.trackTitle.textContent = t.title;
            el.trackArtist.textContent = t.artist || t.folder || (isLocal ? 'Local Audio' : 'mp3/');
            document.title = t.title + ' - MP3 Web Player';
        } else {
            el.trackTitle.textContent = 'ยังไม่ได้เลือกเพลง';
            el.trackArtist.textContent = isLocal
                ? 'กดเลือกไฟล์/โฟลเดอร์ หรือลากไฟล์มาวางบนหน้านี้'
                : 'เพิ่มไฟล์ลงโฟลเดอร์ mp3 แล้วรัน publish.bat';
            document.title = 'MP3 Web Player';
        }
    }

    function renderControlsState() {
        var loopLabels = {
            off: 'วนซ้ำ: ปิด',
            all: 'วนซ้ำ: ทั้งรายการ',
            one: 'วนซ้ำ: เพลงเดียว'
        };
        el.btnLoop.classList.toggle('active', state.loopMode !== 'off');
        el.loopOneDot.classList.toggle('hidden', state.loopMode !== 'one');
        el.btnLoop.setAttribute('title', loopLabels[state.loopMode] + ' (L)');
        el.btnLoop.setAttribute('aria-label', loopLabels[state.loopMode]);
        el.chipLoop.textContent = loopLabels[state.loopMode];
        el.chipLoop.classList.toggle('on', state.loopMode !== 'off');

        el.btnShuffle.classList.toggle('active', state.shuffle);
        el.btnShuffle.setAttribute('aria-pressed', state.shuffle ? 'true' : 'false');
        el.chipShuffle.textContent = state.shuffle ? 'สุ่ม: เปิด' : 'สุ่ม: ปิด';
        el.chipShuffle.classList.toggle('on', state.shuffle);
    }

    function renderPlaylist() {
        var isLocal = state.activeSource === 'local';
        var tracks = getActiveTracks();
        var query = state.searchQuery.trim().toLowerCase();

        el.defaultCount.textContent = String(state.defaultTracks.length);
        el.localCount.textContent = String(state.localTracks.length);
        el.tabDefault.classList.toggle('active', !isLocal);
        el.tabLocal.classList.toggle('active', isLocal);
        el.tabDefault.setAttribute('aria-selected', !isLocal ? 'true' : 'false');
        el.tabLocal.setAttribute('aria-selected', isLocal ? 'true' : 'false');

        el.playlistHeading.textContent = isLocal
            ? 'รายการเพลง (ไฟล์ในเครื่อง)'
            : 'รายการเพลง (Default MP3)';
        el.playlistCount.textContent = String(tracks.length);
        el.btnClearLocal.classList.toggle('hidden', !isLocal || tracks.length === 0);

        if (isLocal) {
            el.playlistUpdated.textContent = 'ไฟล์ทั้งหมดเล่นจากเครื่องของคุณโดยตรง ไม่มีการอัปโหลด';
        } else if (state.defaultUpdatedAt) {
            var formatted = formatUpdatedAt(state.defaultUpdatedAt);
            el.playlistUpdated.textContent = formatted
                ? 'อัปเดตล่าสุด: ' + formatted
                : 'โหลดจากโฟลเดอร์ mp3/';
        } else {
            el.playlistUpdated.textContent = 'โหลดจากโฟลเดอร์ mp3/ (หรือลากไฟล์มาวางเพื่อฟังเพลงในเครื่อง)';
        }

        var filtered = [];
        for (var i = 0; i < tracks.length; i++) {
            var track = tracks[i];
            if (!query) {
                filtered.push({ track: track, index: i });
            } else {
                var hay = (track.title + ' ' + track.artist + ' ' + track.folder).toLowerCase();
                if (hay.indexOf(query) !== -1) {
                    filtered.push({ track: track, index: i });
                }
            }
        }

        el.playlistFilteredInfo.textContent = query
            ? 'พบ ' + filtered.length + ' / ' + tracks.length + ' เพลง'
            : '';

        el.trackList.innerHTML = '';

        if (filtered.length === 0) {
            el.trackList.classList.add('hidden');
            el.emptyState.classList.remove('hidden');
            if (tracks.length > 0 && query) {
                el.emptyTitle.textContent = 'ไม่พบเพลงที่ค้นหา';
                el.emptyDesc.textContent = 'ลองเปลี่ยนคำค้นหาใหม่อีกครั้ง';
            } else if (isLocal) {
                el.emptyTitle.textContent = 'ยังไม่มีเพลงจากเครื่อง';
                el.emptyDesc.textContent = 'กดปุ่ม "เลือกไฟล์", "เลือกโฟลเดอร์" หรือลากไฟล์เสียงมาวางบนหน้านี้';
            } else {
                el.emptyTitle.textContent = 'ยังไม่มีเพลงในโฟลเดอร์ mp3/';
                el.emptyDesc.innerHTML = 'วางไฟล์ <code>.mp3</code> ลงในโฟลเดอร์ <code>mp3/</code> แล้วรัน <code>publish.bat</code> หรือกดเลือกไฟล์/ลากวางจากเครื่องของคุณ';
            }
            return;
        }

        el.trackList.classList.remove('hidden');
        el.emptyState.classList.add('hidden');

        var frag = document.createDocumentFragment();
        filtered.forEach(function (item) {
            var track = item.track;
            var idx = item.index;
            var li = document.createElement('li');
            li.className = 'track-item' + (idx === state.currentIndex ? ' active' : '');
            li.setAttribute('data-index', String(idx));

            var num = document.createElement('span');
            num.className = 'track-num';
            num.textContent = idx === state.currentIndex && state.isPlaying ? '♪' : String(idx + 1);

            var info = document.createElement('div');
            info.className = 'track-info';

            var title = document.createElement('div');
            title.className = 'track-item-title';
            title.textContent = track.title;
            title.title = track.title;

            var sub = document.createElement('div');
            sub.className = 'track-item-sub';

            var artist = document.createElement('span');
            artist.className = 'track-item-artist';
            artist.textContent = track.artist || (isLocal ? 'ไฟล์ในเครื่อง' : 'Default MP3');
            sub.appendChild(artist);

            if (track.folder) {
                var folderBadge = document.createElement('span');
                folderBadge.className = 'folder-badge';
                folderBadge.textContent = track.folder;
                folderBadge.title = track.folder;
                sub.appendChild(folderBadge);
            }

            info.appendChild(title);
            info.appendChild(sub);

            var actions = document.createElement('div');
            actions.className = 'track-actions';

            if (isLocal) {
                var removeBtn = document.createElement('button');
                removeBtn.type = 'button';
                removeBtn.className = 'track-remove';
                removeBtn.title = 'ลบออกจากรายการ';
                removeBtn.setAttribute('aria-label', 'ลบเพลง ' + track.title);
                removeBtn.textContent = '×';
                removeBtn.addEventListener('click', function (ev) {
                    ev.stopPropagation();
                    removeLocalTrack(idx);
                });
                actions.appendChild(removeBtn);
            }

            li.appendChild(num);
            li.appendChild(info);
            li.appendChild(actions);

            li.addEventListener('click', function () {
                if (idx === state.currentIndex) {
                    togglePlay();
                } else {
                    loadTrack(idx, true);
                }
            });

            frag.appendChild(li);
        });

        el.trackList.appendChild(frag);
    }

    function renderAll() {
        updateNowPlayingUI();
        renderControlsState();
        renderPlaylist();
    }

    function bindEvents() {
        // Tabs
        el.tabDefault.addEventListener('click', function () { switchSource('default'); });
        el.tabLocal.addEventListener('click', function () { switchSource('local'); });

        // Alert close
        el.alertClose.addEventListener('click', hideBanner);

        // Player controls
        el.btnPlay.addEventListener('click', togglePlay);
        el.btnPrev.addEventListener('click', playPrev);
        el.btnNext.addEventListener('click', function () { playNext(false); });
        el.btnStop.addEventListener('click', stopAudio);
        el.btnLoop.addEventListener('click', cycleLoopMode);
        el.btnShuffle.addEventListener('click', toggleShuffle);
        el.btnMute.addEventListener('click', toggleMute);

        // Seek bar
        el.seekBar.addEventListener('input', function () {
            state.isSeeking = true;
            var dur = el.audio.duration;
            if (isFinite(dur) && dur > 0) {
                var val = parseFloat(el.seekBar.value);
                var target = (val / 100) * dur;
                el.currentTime.textContent = formatTime(target);
                updateRangeFill(el.seekBar, val / 100);
            }
        });

        el.seekBar.addEventListener('change', function () {
            var dur = el.audio.duration;
            if (isFinite(dur) && dur > 0) {
                var val = parseFloat(el.seekBar.value);
                el.audio.currentTime = (val / 100) * dur;
            }
            state.isSeeking = false;
        });

        // Volume bar
        el.volumeBar.addEventListener('input', function () {
            state.volume = parseFloat(el.volumeBar.value);
            if (state.volume > 0 && state.muted) {
                state.muted = false;
            }
            applyVolume();
            saveSettings();
        });

        // Local file / folder pickers
        el.btnAddFiles.addEventListener('click', function () {
            el.inputFiles.value = '';
            el.inputFiles.click();
        });
        el.btnAddFolder.addEventListener('click', function () {
            el.inputFolder.value = '';
            el.inputFolder.click();
        });
        el.btnClearLocal.addEventListener('click', clearLocalTracks);

        el.inputFiles.addEventListener('change', function () {
            if (el.inputFiles.files && el.inputFiles.files.length > 0) {
                addLocalFiles(el.inputFiles.files);
            }
        });
        el.inputFolder.addEventListener('change', function () {
            if (el.inputFolder.files && el.inputFolder.files.length > 0) {
                addLocalFiles(el.inputFolder.files);
            }
        });

        // Search
        el.searchInput.addEventListener('input', function () {
            state.searchQuery = el.searchInput.value;
            renderPlaylist();
        });

        // Audio element events
        el.audio.addEventListener('play', function () {
            setPlayingUI(true);
            renderPlaylist();
        });
        el.audio.addEventListener('pause', function () {
            setPlayingUI(false);
            renderPlaylist();
        });
        el.audio.addEventListener('loadedmetadata', function () {
            el.totalTime.textContent = formatTime(el.audio.duration);
        });
        el.audio.addEventListener('timeupdate', function () {
            if (state.isSeeking) return;
            var dur = el.audio.duration;
            var cur = el.audio.currentTime;
            el.currentTime.textContent = formatTime(cur);
            if (isFinite(dur) && dur > 0) {
                var ratio = cur / dur;
                el.seekBar.value = String(ratio * 100);
                updateRangeFill(el.seekBar, ratio);
                el.totalTime.textContent = formatTime(dur);
            }
        });
        el.audio.addEventListener('ended', function () {
            playNext(true);
        });
        el.audio.addEventListener('error', function () {
            var tracks = getActiveTracks();
            var name = (state.currentIndex >= 0 && tracks[state.currentIndex])
                ? tracks[state.currentIndex].title
                : 'ไฟล์เสียง';
            setPlayingUI(false);
            showBanner('ไม่สามารถเล่น "' + name + '" ได้ (ไฟล์อาจหายไปหรือรูปแบบเสียงไม่รองรับ)');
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
        document.addEventListener('dragleave', function (e) {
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
            } else if (key === 'ArrowLeft') {
                e.preventDefault();
                if (isFinite(el.audio.duration)) {
                    el.audio.currentTime = Math.max(0, el.audio.currentTime - 5);
                }
            } else if (key === 'ArrowRight') {
                e.preventDefault();
                if (isFinite(el.audio.duration)) {
                    el.audio.currentTime = Math.min(el.audio.duration, el.audio.currentTime + 5);
                }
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

        // Media Session handlers
        if ('mediaSession' in navigator) {
            try {
                navigator.mediaSession.setActionHandler('play', playAudio);
                navigator.mediaSession.setActionHandler('pause', pauseAudio);
                navigator.mediaSession.setActionHandler('stop', stopAudio);
                navigator.mediaSession.setActionHandler('previoustrack', playPrev);
                navigator.mediaSession.setActionHandler('nexttrack', function () { playNext(false); });
                navigator.mediaSession.setActionHandler('seekto', function (details) {
                    if (details && typeof details.seekTime === 'number' && isFinite(el.audio.duration)) {
                        el.audio.currentTime = Math.max(0, Math.min(el.audio.duration, details.seekTime));
                    }
                });
            } catch (err) {
                // Ignore unsupported action handlers
            }
        }
    }

    function init() {
        loadSettings();
        applyVolume();
        bindEvents();
        renderAll();
        loadDefaultPlaylist();
    }

    init();
})();
