/**
 * Dhaka Boat Club IPTV Portal - Frontend Application Logic
 */

document.addEventListener('DOMContentLoaded', () => {
  // --- State Management ---
  let channels = [];
  let categories = new Set();
  let selectedCategory = 'ALL';
  let searchQuery = '';
  let activeChannel = null;
  let favorites = JSON.parse(localStorage.getItem('dbcl_iptv_favorites') || '[]');
  let showOnlyFavorites = false;
  let useProxy = localStorage.getItem('dbcl_iptv_use_proxy') === 'true';
  let autoReconnect = true;
  let hlsInstance = null;
  let mpegtsPlayer = null;
  let reconnectTimeout = null;

  // --- DOM Elements ---
  const videoElement = document.getElementById('video-element');
  const videoPlayerWrapper = document.getElementById('video-player-wrapper');
  const playerLoader = document.getElementById('player-loader');
  const playerError = document.getElementById('player-error');
  const errorMessage = document.getElementById('error-message');
  const retryStreamBtn = document.getElementById('retry-stream-btn');
  const errorProxyToggleBtn = document.getElementById('error-proxy-toggle-btn');
  const bigPlayBtn = document.getElementById('big-play-btn');
  
  const playPauseBtn = document.getElementById('play-pause-btn');
  const volumeBtn = document.getElementById('volume-btn');
  const volumeSlider = document.getElementById('volume-slider');
  const proxyBadgeBtn = document.getElementById('proxy-badge-btn');
  const pipBtn = document.getElementById('pip-btn');
  const theaterBtn = document.getElementById('theater-btn');
  const fullscreenBtn = document.getElementById('fullscreen-btn');
  const streamStatusText = document.getElementById('stream-status-text');

  const playerChannelLogo = document.getElementById('player-channel-logo');
  const playerChannelName = document.getElementById('player-channel-name');
  const playerChannelGroup = document.getElementById('player-channel-group');

  const metaChannelLogo = document.getElementById('meta-channel-logo');
  const metaChannelName = document.getElementById('meta-channel-name');
  const metaChannelGroup = document.getElementById('meta-channel-group');
  const metaStreamUrl = document.getElementById('meta-stream-url');
  const metaFavoriteBtn = document.getElementById('meta-favorite-btn');

  const proxySwitch = document.getElementById('proxy-switch');
  const reconnectSwitch = document.getElementById('reconnect-switch');

  const categoriesList = document.getElementById('categories-list');
  const channelsList = document.getElementById('channels-list');
  const totalChannelsCount = document.getElementById('total-channels-count');
  const searchInput = document.getElementById('search-input');
  const clearSearchBtn = document.getElementById('clear-search-btn');

  const playlistSelect = document.getElementById('playlist-select');
  const customPlaylistInputs = document.getElementById('custom-playlist-inputs');
  const playlistUrlInput = document.getElementById('playlist-url-input');
  const loadUrlBtn = document.getElementById('load-url-btn');
  const playlistFileInput = document.getElementById('playlist-file-input');

  const favoritesFilterBtn = document.getElementById('favorites-filter-btn');
  const themeToggle = document.getElementById('theme-toggle');
  const sidebar = document.getElementById('sidebar');
  const mainContent = document.getElementById('main-content');
  const hideSidebarBtn = document.getElementById('hide-sidebar-btn');
  const showSidebarBtn = document.getElementById('show-sidebar-btn');

  // --- Initialize ---
  initApp();

  function initApp() {
    // Set initial toggle states
    proxySwitch.checked = useProxy;
    updateProxyUI();
    
    // Load default playlist
    loadPlaylist('/playlist.m3u');

    // Event Listeners
    setupEventListeners();
  }

  // --- Playlist Loading & Parsing ---
  async function loadToffeePlaylist() {
    showLoader(true);
    showError(false);
    clearReconnect();

    try {
      const url = "https://raw.githubusercontent.com/Gtajisan/Toffee-Auto-Update-Playlist/main/toffee_channel_data.json";
      const response = await fetch(url);
      if (!response.ok) throw new Error('Failed to fetch Toffee playlist.');
      const data = await response.json();
      
      channels = [];
      categories = new Set();
      
      const channelsData = data.channels || [];
      channelsData.forEach(channel => {
        const category = (channel.category || 'TOFFEE').toUpperCase();
        categories.add(category);
        
        channels.push({
          id: btoa(channel.link).replace(/=/g, ''),
          name: channel.name,
          logo: channel.logo || 'https://bugsfreeweb.github.io/LiveTVCollector/BugsfreeLogo/default-logo.png',
          group: category,
          url: channel.link,
          headers: channel.headers || {} // Store headers
        });
      });
      
      totalChannelsCount.textContent = channels.length;
      selectedCategory = 'ALL';
      renderCategories();
      filterAndRenderChannels();
      
      if (channels.length > 0) {
        selectChannel(channels[0]);
      }
    } catch (error) {
      console.error('Error loading Toffee playlist:', error);
      channelsList.innerHTML = `
        <div class="empty-state">
          <i class="fa-solid fa-triangle-exclamation" style="color: var(--danger)"></i>
          <p>Failed to load Toffee playlist. Make sure you are connected to the internet.</p>
        </div>
      `;
      showLoader(false);
    }
  }

  async function loadPlaylist(source) {
    showLoader(true);
    showError(false);
    
    try {
      let m3uText = '';
      if (source.startsWith('http') || source.startsWith('/')) {
        const response = await fetch(source);
        if (!response.ok) throw new Error('Failed to fetch playlist.');
        m3uText = await response.text();
      } else {
        m3uText = source; // Raw text from file upload
      }

      parseM3U(m3uText);
      renderCategories();
      filterAndRenderChannels();
      
      // Auto-play first channel on initial load
      if (channels.length > 0) {
        selectChannel(channels[0]);
      }
    } catch (error) {
      console.error('Error loading playlist:', error);
      channelsList.innerHTML = `
        <div class="empty-state">
          <i class="fa-solid fa-triangle-exclamation" style="color: var(--danger)"></i>
          <p>Failed to load playlist. Make sure the file exists and is valid.</p>
        </div>
      `;
      showLoader(false);
    }
  }

  function parseM3U(m3uText) {
    channels = [];
    categories = new Set();
    
    const lines = m3uText.split('\n');
    let currentChannel = null;
    let currentHeaders = {};

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      if (line.startsWith('#EXTINF:')) {
        currentChannel = {};
        currentHeaders = {}; // Reset headers for new channel
        
        // Parse logo (tvg-logo)
        const logoMatch = line.match(/tvg-logo="([^"]+)"/i);
        currentChannel.logo = logoMatch ? logoMatch[1] : '';

        // Parse group/category (group-title)
        const groupMatch = line.match(/group-title="([^"]+)"/i);
        currentChannel.group = groupMatch ? groupMatch[1].toUpperCase() : 'GENERAL';
        categories.add(currentChannel.group);

        // Parse channel name (everything after the last comma)
        const commaIndex = line.lastIndexOf(',');
        currentChannel.name = commaIndex !== -1 ? line.substring(commaIndex + 1).trim() : 'Unknown Channel';
      } 
      else if (line.startsWith('#EXTVLCOPT:http-user-agent=')) {
        const ua = line.replace('#EXTVLCOPT:http-user-agent=', '').trim();
        currentHeaders['User-Agent'] = ua;
      }
      else if (line.startsWith('#EXTHTTP:')) {
        try {
          const httpJson = JSON.parse(line.replace('#EXTHTTP:', '').trim());
          currentHeaders = { ...currentHeaders, ...httpJson };
        } catch (e) {
          console.error('Error parsing #EXTHTTP JSON:', e.message);
        }
      }
      else if (line.startsWith('http') && currentChannel) {
        currentChannel.url = line;
        currentChannel.headers = currentHeaders; // Associate headers with the channel
        // Unique ID based on URL
        currentChannel.id = btoa(currentChannel.url).replace(/=/g, '');
        channels.push(currentChannel);
        currentChannel = null;
        currentHeaders = {};
      }
    }

    totalChannelsCount.textContent = channels.length;
  }

  // --- UI Rendering ---
  function renderCategories() {
    categoriesList.innerHTML = '';
    
    // Add "ALL" category
    const allPill = createCategoryPill('ALL', channels.length, selectedCategory === 'ALL');
    categoriesList.appendChild(allPill);

    // Sort and render other categories
    const sortedCategories = Array.from(categories).sort();
    sortedCategories.forEach(cat => {
      const count = channels.filter(c => c.group === cat).length;
      const pill = createCategoryPill(cat, count, selectedCategory === cat);
      categoriesList.appendChild(pill);
    });
  }

  function createCategoryPill(name, count, isActive) {
    const pill = document.createElement('div');
    pill.className = `category-pill ${isActive ? 'active' : ''}`;
    pill.innerHTML = `<span>${name}</span> <span class="count-badge">${count}</span>`;
    pill.addEventListener('click', () => {
      document.querySelectorAll('.category-pill').forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      selectedCategory = name;
      filterAndRenderChannels();
    });
    return pill;
  }

  function filterAndRenderChannels() {
    channelsList.innerHTML = '';

    const filtered = channels.filter(channel => {
      // Category filter
      const matchesCategory = selectedCategory === 'ALL' || channel.group === selectedCategory;
      
      // Search filter
      const matchesSearch = channel.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                            channel.group.toLowerCase().includes(searchQuery.toLowerCase());
      
      // Favorites filter
      const matchesFavorites = !showOnlyFavorites || favorites.includes(channel.id);

      return matchesCategory && matchesSearch && matchesFavorites;
    });

    if (filtered.length === 0) {
      channelsList.innerHTML = `
        <div class="empty-state">
          <i class="fa-solid fa-magnifying-glass"></i>
          <p>No channels found matching your criteria.</p>
        </div>
      `;
      return;
    }

    filtered.forEach(channel => {
      const isFav = favorites.includes(channel.id);
      const isActive = activeChannel && activeChannel.id === channel.id;
      
      const item = document.createElement('div');
      item.className = `channel-item ${isActive ? 'active' : ''}`;
      item.innerHTML = `
        <div class="channel-logo-wrapper">
          <img src="${channel.logo || 'https://bugsfreeweb.github.io/LiveTVCollector/BugsfreeLogo/default-logo.png'}" 
               alt="${channel.name}" 
               onerror="this.src='https://bugsfreeweb.github.io/LiveTVCollector/BugsfreeLogo/default-logo.png'">
        </div>
        <div class="channel-info">
          <div class="channel-name">${channel.name}</div>
          <div class="channel-group">${channel.group}</div>
        </div>
        <button class="fav-star-btn ${isFav ? 'favorited' : ''}" title="Favorite">
          <i class="${isFav ? 'fa-solid' : 'fa-regular'} fa-heart"></i>
        </button>
      `;

      // Click to play
      item.addEventListener('click', (e) => {
        // Don't trigger play if clicking the favorite button
        if (e.target.closest('.fav-star-btn')) return;
        selectChannel(channel);
        // Close sidebar on mobile after selecting a channel
        if (window.innerWidth <= 1024 && typeof toggleSidebar === 'function') {
          toggleSidebar(false);
        }
      });

      // Favorite toggle
      const favBtn = item.querySelector('.fav-star-btn');
      favBtn.addEventListener('click', () => {
        toggleFavorite(channel, favBtn);
      });

      channelsList.appendChild(item);
    });
  }

  // --- Player Controllers ---
  function selectChannel(channel) {
    activeChannel = channel;
    
    // Highlight active channel in sidebar
    document.querySelectorAll('.channel-item').forEach(item => item.classList.remove('active'));
    const activeItem = Array.from(document.querySelectorAll('.channel-item')).find(item => 
      item.querySelector('.channel-name').textContent === channel.name
    );
    if (activeItem) activeItem.classList.add('active');

    // Update Player Header Info
    playerChannelName.textContent = channel.name;
    playerChannelGroup.textContent = channel.group;
    playerChannelLogo.src = channel.logo || 'https://bugsfreeweb.github.io/LiveTVCollector/BugsfreeLogo/default-logo.png';

    // Update Meta Details Panel
    metaChannelName.textContent = channel.name;
    metaChannelGroup.textContent = channel.group;
    metaChannelLogo.src = channel.logo || 'https://bugsfreeweb.github.io/LiveTVCollector/BugsfreeLogo/default-logo.png';
    metaStreamUrl.textContent = 'Secured DBCL Feed';
    
    const isFav = favorites.includes(channel.id);
    metaFavoriteBtn.className = `favorite-btn ${isFav ? 'favorited' : ''}`;
    metaFavoriteBtn.innerHTML = `<i class="${isFav ? 'fa-solid' : 'fa-regular'} fa-heart"></i>`;

    playStream(channel.url);
  }

  function getYouTubeId(url) {
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
    const match = url.match(regExp);
    return (match && match[2].length === 11) ? match[2] : null;
  }

  function playStream(url) {
    showLoader(true);
    showError(false);
    clearReconnect();

    const youtubeId = getYouTubeId(url);
    const youtubePlayer = document.getElementById('youtube-player');

    if (youtubeId) {
      destroyPlayers();
      videoElement.classList.add('hidden');
      youtubePlayer.classList.remove('hidden');
      youtubePlayer.src = `https://www.youtube.com/embed/${youtubeId}?autoplay=1&mute=0&rel=0&modestbranding=1`;
      showLoader(false);
      streamStatusText.textContent = 'Playing YouTube';
      return;
    } else {
      if (youtubePlayer) {
        youtubePlayer.classList.add('hidden');
        if (youtubePlayer.src !== 'about:blank') {
          youtubePlayer.src = 'about:blank';
        }
      }
      videoElement.classList.remove('hidden');
    }

    let playUrl = url;
    const hasHeaders = activeChannel && activeChannel.headers && Object.keys(activeChannel.headers).length > 0;
    
    // Check if the stream is an HLS stream (or a webpage stream that resolves to HLS)
    const isHls = url.split('?')[0].endsWith('.m3u8') || url.includes('.m3u8') || url.includes('durbin') || url.includes('/watch/');

    // Force proxy for raw Xtream Codes streams/MPEG-TS to bypass CORS
    if (useProxy || hasHeaders || !isHls) {
      let proxyUrl = `${window.location.origin}/proxy?url=${encodeURIComponent(url)}`;
      if (hasHeaders) {
        proxyUrl += `&headers=${encodeURIComponent(JSON.stringify(activeChannel.headers))}`;
      }
      playUrl = proxyUrl;
    }

    streamStatusText.textContent = (useProxy || hasHeaders || !isHls) ? 'Proxying Stream...' : 'Loading Stream...';

    // Clean up old instances
    destroyPlayers();

    if (isHls) {
      // Play HLS using hls.js
      if (Hls.isSupported()) {
        hlsInstance = new Hls({
          maxMaxBufferLength: 10,
          enableWorker: true,
          lowLatencyMode: true
        });
        
        hlsInstance.loadSource(playUrl);
        hlsInstance.attachMedia(videoElement);

        hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
          videoElement.play()
            .then(() => {
              showLoader(false);
              streamStatusText.textContent = 'Playing';
            })
            .catch(e => {
              console.warn('Auto-play blocked or failed:', e);
              showLoader(false);
              videoPlayerWrapper.classList.add('paused');
            });
        });

        hlsInstance.on(Hls.Events.ERROR, (event, data) => {
          if (data.fatal) {
            switch (data.type) {
              case Hls.ErrorTypes.NETWORK_ERROR:
                console.error('Fatal network error encountered, trying to recover...', data);
                hlsInstance.startLoad();
                handlePlaybackError('Network error: The stream server is unreachable or CORS blocked.');
                break;
              case Hls.ErrorTypes.MEDIA_ERROR:
                console.error('Fatal media error encountered, trying to recover...', data);
                hlsInstance.recoverMediaError();
                break;
              default:
                handlePlaybackError('Playback error: Stream could not be parsed.');
                destroyPlayers();
                break;
            }
          }
        });
      } 
      // Fallback to native HLS (Safari / iOS)
      else if (videoElement.canPlayType('application/vnd.apple.mpegurl')) {
        videoElement.src = playUrl;
        const playNative = () => {
          videoElement.play()
            .then(() => {
              showLoader(false);
              streamStatusText.textContent = 'Playing';
            })
            .catch(e => {
              showLoader(false);
              videoPlayerWrapper.classList.add('paused');
            });
        };
        const handleNativeError = () => {
          handlePlaybackError('Native player error: The stream is offline or CORS-restricted.');
        };
        videoElement.addEventListener('loadedmetadata', playNative, { once: true });
        videoElement.addEventListener('error', handleNativeError, { once: true });
      } else {
        handlePlaybackError('Your browser does not support HLS playback.');
        showLoader(false);
      }
    } else {
      // Play raw MPEG-TS using mpegts.js
      if (mpegts.isSupported()) {
        mpegtsPlayer = mpegts.createPlayer({
          type: 'mpegts',
          url: playUrl,
          isLive: true
        }, {
          enableWorker: true,
          enableStashBuffer: false, // low latency
          liveBufferLatencyChaser: true
        });

        mpegtsPlayer.attachMediaElement(videoElement);
        mpegtsPlayer.load();
        
        mpegtsPlayer.play()
          .then(() => {
            showLoader(false);
            streamStatusText.textContent = 'Playing';
          })
          .catch(e => {
            console.warn('MPEG-TS play failed:', e);
            showLoader(false);
            videoPlayerWrapper.classList.add('paused');
          });

        mpegtsPlayer.on(mpegts.Events.ERROR, (type, detail, info) => {
          console.error('MPEG-TS Player Error:', type, detail, info);
          handlePlaybackError('MPEG-TS Error: The stream is offline or connection was reset.');
          destroyPlayers();
        });
      } else {
        handlePlaybackError('Your browser does not support MPEG-TS playback.');
        showLoader(false);
      }
    }
  }

  function destroyPlayers() {
    if (hlsInstance) {
      hlsInstance.destroy();
      hlsInstance = null;
    }
    if (mpegtsPlayer) {
      mpegtsPlayer.destroy();
      mpegtsPlayer = null;
    }
    videoElement.src = '';
    
    const youtubePlayer = document.getElementById('youtube-player');
    if (youtubePlayer && youtubePlayer.src !== 'about:blank') {
      youtubePlayer.src = 'about:blank';
    }
  }

  function handlePlaybackError(message) {
    showLoader(false);
    showError(true, message);
    streamStatusText.textContent = 'Error';
    
    if (autoReconnect && activeChannel) {
      console.log('Attempting automatic reconnect in 5 seconds...');
      clearReconnect();
      reconnectTimeout = setTimeout(() => {
        streamStatusText.textContent = 'Reconnecting...';
        playStream(activeChannel.url);
      }, 5000);
    }
  }

  function clearReconnect() {
    if (reconnectTimeout) {
      clearTimeout(reconnectTimeout);
      reconnectTimeout = null;
    }
  }

  function changeChannel(direction) {
    if (channels.length === 0) return;
    let currentIndex = -1;
    if (activeChannel) {
      currentIndex = channels.findIndex(c => c.id === activeChannel.id);
    }
    
    let nextIndex = 0;
    if (direction === 'next') {
      nextIndex = currentIndex + 1;
      if (nextIndex >= channels.length) nextIndex = 0;
    } else {
      nextIndex = currentIndex - 1;
      if (nextIndex < 0) nextIndex = channels.length - 1;
    }
    
    selectChannel(channels[nextIndex]);
    
    // Scroll the active channel into view in the sidebar
    setTimeout(() => {
      const activeItem = Array.from(document.querySelectorAll('.channel-item')).find(item => 
        item.querySelector('.channel-name').textContent === channels[nextIndex].name
      );
      if (activeItem) {
        activeItem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 100);
  }

  // --- Custom Controls Interactivity ---
  function togglePlayPause() {
    if (videoElement.paused) {
      videoElement.play()
        .then(() => {
          videoPlayerWrapper.classList.remove('paused');
          playPauseBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
        })
        .catch(err => console.log('Play failed:', err));
    } else {
      videoElement.pause();
      videoPlayerWrapper.classList.add('paused');
      playPauseBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
    }
  }

  function updateVolume() {
    videoElement.volume = volumeSlider.value;
    videoElement.muted = volumeSlider.value == 0;
    
    if (videoElement.muted) {
      volumeBtn.innerHTML = '<i class="fa-solid fa-volume-xmark"></i>';
    } else if (videoElement.volume < 0.5) {
      volumeBtn.innerHTML = '<i class="fa-solid fa-volume-low"></i>';
    } else {
      volumeBtn.innerHTML = '<i class="fa-solid fa-volume-high"></i>';
    }
  }

  function adjustVolume(amount) {
    let newVol = parseFloat(volumeSlider.value) + amount;
    newVol = Math.max(0, Math.min(1, newVol));
    volumeSlider.value = newVol;
    updateVolume();
  }

  function toggleMute() {
    videoElement.muted = !videoElement.muted;
    if (videoElement.muted) {
      volumeBtn.innerHTML = '<i class="fa-solid fa-volume-xmark"></i>';
      volumeSlider.value = 0;
    } else {
      volumeBtn.innerHTML = '<i class="fa-solid fa-volume-high"></i>';
      volumeSlider.value = videoElement.volume || 1;
    }
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      videoPlayerWrapper.requestFullscreen()
        .then(() => {
          fullscreenBtn.innerHTML = '<i class="fa-solid fa-compress"></i>';
        })
        .catch(err => console.error('Error enabling fullscreen:', err));
    } else {
      document.exitFullscreen();
      fullscreenBtn.innerHTML = '<i class="fa-solid fa-expand"></i>';
    }
  }

  function togglePictureInPicture() {
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture();
    } else if (document.pictureInPictureEnabled) {
      videoElement.requestPictureInPicture()
        .catch(err => console.error('Error entering PiP:', err));
    }
  }

  function toggleTheaterMode() {
    mainContent.classList.toggle('theater-mode');
    theaterBtn.innerHTML = mainContent.classList.contains('theater-mode') 
      ? '<i class="fa-solid fa-table-columns"></i>' 
      : '<i class="fa-solid fa-rectangle-ad"></i>';
    
    // Trigger window resize to adjust video size
    window.dispatchEvent(new Event('resize'));
  }

  // --- Favorites Management ---
  function toggleFavorite(channel, btnElement) {
    const index = favorites.indexOf(channel.id);
    if (index === -1) {
      favorites.push(channel.id);
      if (btnElement) {
        btnElement.classList.add('favorited');
        btnElement.querySelector('i').className = 'fa-solid fa-heart';
      }
    } else {
      favorites.splice(index, 1);
      if (btnElement) {
        btnElement.classList.remove('favorited');
        btnElement.querySelector('i').className = 'fa-regular fa-heart';
      }
    }
    
    localStorage.setItem('dbcl_iptv_favorites', JSON.stringify(favorites));
    
    // Update meta favorite button if it's the currently active channel
    if (activeChannel && activeChannel.id === channel.id) {
      const isFav = favorites.includes(channel.id);
      metaFavoriteBtn.className = `favorite-btn ${isFav ? 'favorited' : ''}`;
      metaFavoriteBtn.innerHTML = `<i class="${isFav ? 'fa-solid' : 'fa-regular'} fa-heart"></i>`;
    }

    if (showOnlyFavorites) {
      filterAndRenderChannels();
    }
  }

  // --- Setting Handlers ---
  function updateProxyUI() {
    proxySwitch.checked = useProxy;
    if (useProxy) {
      proxyBadgeBtn.classList.add('active');
      proxyBadgeBtn.querySelector('.btn-text').textContent = 'Proxy: On';
    } else {
      proxyBadgeBtn.classList.remove('active');
      proxyBadgeBtn.querySelector('.btn-text').textContent = 'Proxy: Off';
    }
    localStorage.setItem('dbcl_iptv_use_proxy', useProxy);
  }

  // --- Helper UI States ---
  function showLoader(show) {
    if (show) {
      playerLoader.classList.remove('hidden');
    } else {
      playerLoader.classList.add('hidden');
    }
  }

  function showError(show, message = '') {
    if (show) {
      playerError.classList.remove('hidden');
      if (message) errorMessage.textContent = message;
    } else {
      playerError.classList.add('hidden');
    }
  }

  // --- Event Listeners Setup ---
  function setupEventListeners() {
    // Video click to play/pause
    videoElement.addEventListener('click', togglePlayPause);
    bigPlayBtn.addEventListener('click', togglePlayPause);
    playPauseBtn.addEventListener('click', togglePlayPause);
    
    // Video playback state change icons
    videoElement.addEventListener('play', () => {
      videoPlayerWrapper.classList.remove('paused');
      playPauseBtn.innerHTML = '<i class="fa-solid fa-pause"></i>';
    });
    videoElement.addEventListener('pause', () => {
      videoPlayerWrapper.classList.add('paused');
      playPauseBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
    });

    // Volume controls
    volumeSlider.addEventListener('input', updateVolume);
    volumeBtn.addEventListener('click', toggleMute);

    // Fullscreen, PiP, Theater
    fullscreenBtn.addEventListener('click', toggleFullscreen);
    pipBtn.addEventListener('click', togglePictureInPicture);
    theaterBtn.addEventListener('click', toggleTheaterMode);

    // Listen for fullscreen change to update icon
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) {
        fullscreenBtn.innerHTML = '<i class="fa-solid fa-expand"></i>';
      } else {
        fullscreenBtn.innerHTML = '<i class="fa-solid fa-compress"></i>';
      }
    });

    // Proxy Controls
    proxyBadgeBtn.addEventListener('click', () => {
      useProxy = !useProxy;
      updateProxyUI();
      if (activeChannel) playStream(activeChannel.url);
    });

    proxySwitch.addEventListener('change', (e) => {
      useProxy = e.target.checked;
      updateProxyUI();
      if (activeChannel) playStream(activeChannel.url);
    });

    reconnectSwitch.addEventListener('change', (e) => {
      autoReconnect = e.target.checked;
      if (!autoReconnect) clearReconnect();
    });

    // Retry Buttons
    retryStreamBtn.addEventListener('click', () => {
      if (activeChannel) playStream(activeChannel.url);
    });

    errorProxyToggleBtn.addEventListener('click', () => {
      useProxy = true;
      updateProxyUI();
      if (activeChannel) playStream(activeChannel.url);
    });

    // Meta Favorite
    metaFavoriteBtn.addEventListener('click', () => {
      if (activeChannel) {
        toggleFavorite(activeChannel);
        // Find and toggle class of the element in list
        filterAndRenderChannels();
      }
    });

    // Sidebar Toggle
    const sidebarOverlay = document.getElementById('sidebar-overlay');
    
    window.toggleSidebar = function(visible) {
      if (visible) {
        sidebar.classList.add('open');
        sidebar.classList.remove('collapsed');
        sidebarOverlay.classList.add('active');
      } else {
        sidebar.classList.remove('open');
        sidebar.classList.add('collapsed');
        sidebarOverlay.classList.remove('active');
      }
    }

    hideSidebarBtn.addEventListener('click', () => window.toggleSidebar(false));
    showSidebarBtn.addEventListener('click', () => window.toggleSidebar(true));
    sidebarOverlay.addEventListener('click', () => window.toggleSidebar(false));

    // Favorites Filter Toggle
    favoritesFilterBtn.addEventListener('click', () => {
      showOnlyFavorites = !showOnlyFavorites;
      favoritesFilterBtn.classList.toggle('active');
      favoritesFilterBtn.querySelector('span').textContent = showOnlyFavorites ? 'All Channels' : 'Favorites';
      favoritesFilterBtn.querySelector('i').className = showOnlyFavorites ? 'fa-solid fa-tv' : 'fa-solid fa-heart';
      filterAndRenderChannels();
    });

    // Search Box
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      if (searchQuery) {
        clearSearchBtn.classList.remove('hidden');
      } else {
        clearSearchBtn.classList.add('hidden');
      }
      filterAndRenderChannels();
    });

    clearSearchBtn.addEventListener('click', () => {
      searchInput.value = '';
      searchQuery = '';
      clearSearchBtn.classList.add('hidden');
      filterAndRenderChannels();
    });

    // Theme Toggle
    themeToggle.addEventListener('click', () => {
      document.body.classList.toggle('light-theme');
      const isLight = document.body.classList.contains('light-theme');
      themeToggle.innerHTML = isLight ? '<i class="fa-solid fa-sun"></i>' : '<i class="fa-solid fa-moon"></i>';
    });

    // Playlist Selector
    playlistSelect.addEventListener('change', (e) => {
      customPlaylistInputs.classList.add('hidden');
      if (e.target.value === 'custom') {
        customPlaylistInputs.classList.remove('hidden');
      } else if (e.target.value === 'toffee') {
        loadToffeePlaylist();
      } else if (e.target.value === 'sports') {
        loadPlaylist('/playlist2.m3u');
      } else if (e.target.value === 'akash_ayna') {
        loadPlaylist('/playlist3.m3u');
      } else if (e.target.value === 'fifa_sports') {
        loadPlaylist('/playlist4.m3u');
      } else if (e.target.value === 'sunplex') {
        loadPlaylist('/playlist5.m3u');
      } else if (e.target.value === 'iptv_org') {
        loadPlaylist('https://iptv-org.github.io/iptv/index.m3u');
      } else {
        loadPlaylist('/playlist.m3u');
      }
    });

    // Load custom playlist from URL
    loadUrlBtn.addEventListener('click', () => {
      const url = playlistUrlInput.value.trim();
      if (url) {
        loadPlaylist(url);
      }
    });

    playlistUrlInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        const url = playlistUrlInput.value.trim();
        if (url) loadPlaylist(url);
      }
    });

    // Load custom playlist from file upload
    playlistFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = function(evt) {
          loadPlaylist(evt.target.result);
        };
        reader.readAsText(file);
      }
    });

    // Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
      // Ignore shortcuts when user is typing in inputs
      if (document.activeElement.tagName === 'INPUT') return;

      switch (e.key) {
        case ' ':
          e.preventDefault();
          togglePlayPause();
          break;
        case 'm':
        case 'M':
          toggleMute();
          break;
        case 'f':
        case 'F':
          toggleFullscreen();
          break;
        case 't':
        case 'T':
          toggleTheaterMode();
          break;
        case 'ArrowUp':
          e.preventDefault();
          adjustVolume(0.05);
          break;
        case 'ArrowDown':
          e.preventDefault();
          adjustVolume(-0.05);
          break;
      }
    });

    // Mouse movement inside player to show/hide controls (anti-flicker)
    let mouseTimeout;
    videoPlayerWrapper.addEventListener('mousemove', () => {
      videoPlayerWrapper.classList.remove('inactive');
      clearTimeout(mouseTimeout);
      mouseTimeout = setTimeout(() => {
        if (!videoElement.paused) {
          videoPlayerWrapper.classList.add('inactive');
        }
      }, 3000);
    });

    videoPlayerWrapper.addEventListener('mouseleave', () => {
      if (!videoElement.paused) {
        videoPlayerWrapper.classList.add('inactive');
      }
    });

    // --- Virtual TV Remote Event Listeners ---
    const remoteToggleBtn = document.getElementById('remote-toggle-btn');
    const virtualRemote = document.getElementById('virtual-remote');
    const closeRemoteBtn = document.getElementById('close-remote-btn');

    // Toggle Remote Panel
    remoteToggleBtn.addEventListener('click', () => {
      virtualRemote.classList.toggle('active');
    });

    closeRemoteBtn.addEventListener('click', () => {
      virtualRemote.classList.remove('active');
    });

    // Power (Stop Feed)
    document.getElementById('remote-power').addEventListener('click', () => {
      destroyPlayers();
      showLoader(false);
      showError(false);
      streamStatusText.textContent = 'Disconnected';
      playerChannelName.textContent = 'Feed Stopped';
      metaChannelName.textContent = 'Feed Stopped';
    });

    // Proxy Toggle
    document.getElementById('remote-proxy').addEventListener('click', () => {
      useProxy = !useProxy;
      updateProxyUI();
      if (activeChannel) playStream(activeChannel.url);
    });

    // Mute Toggle
    document.getElementById('remote-mute').addEventListener('click', toggleMute);

    // D-Pad OK (Play/Pause)
    document.getElementById('remote-ok').addEventListener('click', togglePlayPause);

    // D-Pad Up / Channel Up (Previous Channel)
    document.getElementById('remote-up').addEventListener('click', () => changeChannel('prev'));
    document.getElementById('remote-ch-up').addEventListener('click', () => changeChannel('prev'));

    // D-Pad Down / Channel Down (Next Channel)
    document.getElementById('remote-down').addEventListener('click', () => changeChannel('next'));
    document.getElementById('remote-ch-down').addEventListener('click', () => changeChannel('next'));

    // D-Pad Left / Volume Down
    document.getElementById('remote-left').addEventListener('click', () => adjustVolume(-0.1));
    document.getElementById('remote-vol-down').addEventListener('click', () => adjustVolume(-0.1));

    // D-Pad Right / Volume Up
    document.getElementById('remote-right').addEventListener('click', () => adjustVolume(0.1));
    document.getElementById('remote-vol-up').addEventListener('click', () => adjustVolume(0.1));

    // Menu (Toggle Sidebar)
    document.getElementById('remote-menu').addEventListener('click', () => {
      const isCollapsed = sidebar.classList.contains('collapsed');
      window.toggleSidebar(isCollapsed);
    });

    // Favorite Toggle
    document.getElementById('remote-fav').addEventListener('click', () => {
      if (activeChannel) {
        toggleFavorite(activeChannel);
        filterAndRenderChannels();
      }
    });

    // Theater Mode Toggle
    document.getElementById('remote-theater').addEventListener('click', toggleTheaterMode);
  }
});
