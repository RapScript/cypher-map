/**
 * MapManager handles the creation and management of an interactive map displaying
 * location data from GeoJSON files. It integrates with Leaflet for map rendering,
 * supports clustering, custom markers, and category filtering.
 */
class MapManager {

    /**
     * Creates a new MapManager instance and initializes the interactive map.
     * 
     * @param {string} mapElementId - The ID of the HTML element where the map will be rendered
     * @param {Object} options - Configuration options for the map
     * @param {boolean} [options.showLocateButton=false] - Show user location button
     * @param {boolean} [options.showCategorySelection=true] - Show category dropdown
     * @param {number} [options.clusterBelowZoom] - Zoom level threshold for marker clustering
     * @param {Function} [options.onDataReady] - Callback function called after data loads with categories array
     * @param {boolean} [options.useCustomMarkers=false] - Use custom marker images from properties
     * @param {boolean} [options.isFullScreen=false] - Enable full-screen map mode
     * @param {string} [options.mapBoxKey] - API key for Mapbox (enables Mapbox tiles)
     * @param {string} [options.mapBoxStyle] - Mapbox style ID for custom map styling
     * @param {string} [dataFolder='../data/'] - Path to data folder containing images and GeoJSON files
     * 
     * @throws {Error} If the map element does not exist in the DOM
     */
    constructor(mapElementId, options = {}, dataFolder = '') {
        // Apply options.
        this.clusterZoom = options.clusterBelowZoom
        this.showLocateButton = (options.showLocateButton === true)
        this.showCategorySelection = options.showCategorySelection
        this.onDataReady = options.onDataReady
        this.useCustomMarkers = (options.useCustomMarkers === true)

        // Initialize members.
        this.categories = new Array();
        this.currentCategory = 'all'
        this.map = undefined
        this.markerLayer = undefined
        this.activeMarker = undefined
        this.keyboardMarkers = []
        this.useClustering = (this.clusterZoom !== undefined && typeof (this.clusterZoom) == 'number')
        // GeoJSON data parsed from .geojson file.
        this.geoJson = undefined
        this.dataFolder = dataFolder

        // Add loading layer DOM.
        let mapContainer = document.getElementById(mapElementId)
        mapContainer.classList.add('lh-mp-ctnr')
        mapContainer.innerHTML = '<div id="loading"><svg height="100" width="100" class="spinner"><circle cx="50" cy="50" r="20" class="inner-circle" /></svg></div>'

        this.map = this.createMap(mapElementId, options);
        this.map.on('zoomend', () => this.updateMarkerSizes());
    }

    createMap(mapElementId, { mapBoxKey, mapBoxStyle, isFullScreen }) {

        const windowHeight = window.innerHeight
        const mapHeight = document.getElementById(mapElementId).clientHeight

        const map = L.map(mapElementId, {
            zoomControl: false,
            keyboard: false,
            scrollWheelZoom: isFullScreen || (mapHeight / windowHeight) < 0.85,
            dragging: isFullScreen || !L.Browser.mobile,
            tap: isFullScreen || !L.Browser.mobile,
        }).setView([51.3396955, 12.3730747], 13);
        const mapContainer = document.getElementById(mapElementId);
        if (mapContainer) mapContainer.setAttribute('tabindex', '-1');

        L.control.zoom({ position: 'bottomleft' }).addTo(map)

        if (mapBoxKey !== undefined && typeof (mapBoxKey) == 'string' && mapBoxKey.length > 0) {
            // Use Mapbox if key is provided.
            const mapboxAttribution = 'Data by <a href="http://rapscript.de/" target="_blank">rapscript.de</a> | ' +
                '<a href="https://github.com/RapScript/cypher-map" target="_blank">Code</a> on GitHub' +
                '<br>Map data &copy; <a href="https://www.openstreetmap.org/" target="_blank">OpenStreetMap</a> contributors, ' +
                '<a href="https://creativecommons.org/licenses/by-sa/2.0/" target="_blank">CC-BY-SA</a>, ' +
                'Imagery © <a href="https://www.mapbox.com/" target="_blank">Mapbox</a>'
            const retinaPart = (window.devicePixelRatio > 1) ? '@2x' : ''
            const useCustomStyle = (mapBoxStyle !== undefined && typeof (mapBoxStyle) == 'string' && mapBoxStyle.length > 0)

            L.tileLayer('https://api.mapbox.com/styles/v1/{id}/tiles/{z}/{x}/{y}' + retinaPart + '?access_token={accessToken}', {
                attribution: mapboxAttribution,
                maxZoom: 18,
                id: (useCustomStyle ? mapBoxStyle : 'mapbox/streets-v11'),
                tileSize: 512,
                zoomOffset: -1,
                accessToken: mapBoxKey,
            }).addTo(map);
        } else {
            // Use OpenStreetMap as fallback.
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png?{foo}', {
                foo: 'bar',
                attribution: 'Map data &copy; <a href="https://www.openstreetmap.org/">OpenStreetMap</a> contributors, <a href="https://creativecommons.org/licenses/by-sa/2.0/">CC-BY-SA</a>'
            }).addTo(map);
        }

        if (this.showLocateButton) {
            CypherMapDOMHelper.loadScript('https://cdn.jsdelivr.net/npm/leaflet.locatecontrol@0.71.1/dist/L.Control.Locate.min.js', () => {
                L.control.locate({ position: 'bottomleft', showCompass: false }).addTo(map);
            })
        }

        return map
    }

    formatWeekdays(weekdays) {
        const weekdayMap = {
            mon: 'Lunedì',
            tue: 'Martedì',
            wed: 'Mercoledì',
            thu: 'Giovedì',
            fri: 'Venerdì',
            sat: 'Sabato',
            sun: 'Domenica'
        };
        return weekdays.map(d => weekdayMap[d] || d).join(', ');
    }

    formatSocialLink(url) {
        try {
            const parsed = new URL(url);
            const hostname = parsed.hostname.replace('www.', '');
            const account = parsed.pathname.split('/').filter(s => s.length > 0)[0];

            let service = hostname;
            if (hostname === 'instagram.com') service = 'Insta';

            return account ?
                service + ': <a href="' + url + '" target="_blank">@' + account + '</a>' :
                '<a href="' + url + '" target="_blank">' + service + '</a>';
        } catch (e) {
            return '<a href="' + url + '" target="_blank">' + url + '</a>';
        }
    }

    formatAddress(address) {
        return address.replace(', ', '<br>')
    }

    escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, (ch) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[ch]);
    }

    socialAccount(url) {
        try {
            const parsed = new URL(url);
            return parsed.pathname.split('/').filter(s => s.length > 0)[0] || '';
        } catch (e) {
            return '';
        }
    }

    buildDetailHtml(p) {
        const name = this.escapeHtml(p.name);
        const avatar = (p.url && p.id)
            ? '<img class="muretto-popup-avatar" src="images/avatars/' + encodeURIComponent(p.id) + '.jpg" alt="" onerror="this.style.display=\'none\'">'
            : '';
        let html = '<div class="muretto-popup">';
        html += '<div class="muretto-popup-top">';
        html += '<div class="muretto-popup-head">';
        html += '<h3 class="muretto-popup-name">' + name + '</h3>';
        if (p.city || (p.weekdays && p.weekdays.length > 0)) {
            html += '<div class="muretto-popup-meta">';
            html += avatar;
            html += '<div class="muretto-popup-meta-text">';
            if (p.city) {
                html += '<p class="muretto-popup-city"><i class="fas fa-map-marker-alt"></i><span>' + this.escapeHtml(p.city) + '</span></p>';
            }
            if (p.weekdays && p.weekdays.length > 0) {
                html += '<div class="muretto-popup-days">';
                html += p.weekdays.map(day => '<span class="muretto-popup-day">' + this.escapeHtml(this.formatWeekdays([day])) + '</span>').join('');
                html += '</div>';
            }
            html += '</div></div>';
        }
        html += '</div></div>';
        if (p.address) {
            html += '<p class="muretto-popup-address">' + this.formatAddress(this.escapeHtml(p.address)) + '</p>';
        }
        if (p.url) {
            const account = this.socialAccount(p.url);
            const linkLabel = 'Instagram di ' + p.name + (p.city ? ', ' + p.city : '');
            html += '<a class="muretto-popup-link" href="' + this.escapeHtml(p.url) + '" target="_blank" rel="noopener" aria-label="' + this.escapeHtml(linkLabel) + '">';
            html += '<i class="fab fa-instagram" aria-hidden="true"></i><span class="muretto-popup-link-text">';
            html += '<span class="muretto-popup-link-label">Instagram</span>';
            if (account) html += '<span class="muretto-popup-link-handle">@' + this.escapeHtml(account) + '</span>';
            html += '</span></a>';
        }
        html += '</div>';
        return html;
    }

    bindNameTooltip(marker, name) {
        marker.unbindTooltip();
        marker.bindTooltip(name, {
            offset: [0, 0],
            direction: 'bottom',
            opacity: 1,
            className: 'muretto-name-tooltip',
            interactive: false
        });
    }

    onEachMapFeature(feature, layer) {
        if (!feature.properties || !feature.properties.name) return;

        layer.bindPopup(this.buildDetailHtml(feature.properties), {
            offset: [0, -30],
            className: 'muretto-detail-popup',
            minWidth: 0,
            maxWidth: 1000,
            autoPanPadding: [18, 18]
        });
    }

    pinIconOptions(markerFilename, zoom) {
        let iconOptions = { iconUrl: this.dataFolder + 'images/' + markerFilename };
        if (this.useCustomMarkers && markerFilename.indexOf('markers/') === 0) {
            if (zoom <= 5) {
                iconOptions.iconSize = [24, 31];
                iconOptions.iconAnchor = [12, 31];
            } else if (zoom === 6) {
                iconOptions.iconSize = [32, 40];
                iconOptions.iconAnchor = [16, 40];
            } else {
                iconOptions.iconSize = [44, 56];
                iconOptions.iconAnchor = [22, 56];
            }
        } else {
            iconOptions.iconSize = [38, 38];
            iconOptions.iconAnchor = [19, 38];
            iconOptions.shadowUrl = this.dataFolder + 'images/shadow.svg';
            iconOptions.shadowSize = [7, 7];
            iconOptions.shadowAnchor = [3.5, 5];
        }
        return iconOptions;
    }

    updateMarkerSizes() {
        if (!this.markerLayer || typeof this.markerLayer.eachLayer !== 'function') return;
        const zoom = this.map.getZoom();
        this.markerLayer.eachLayer((layer) => {
            if (layer._pinFilename && layer.setIcon) {
                layer.setIcon(L.icon(this.pinIconOptions(layer._pinFilename, zoom)));
            }
        });
    }

    getVisibleMarkers() {
        if (!this.markerLayer || typeof this.markerLayer.getLayers !== 'function') return [];
        return this.markerLayer.getLayers().filter((layer) => layer instanceof L.Marker && layer.getElement());
    }

    getOrderedMarkers() {
        const markers = this.getVisibleMarkers().slice();
        markers.sort((a, b) => {
            const aLatLng = a.getLatLng();
            const bLatLng = b.getLatLng();
            const aBand = Math.round(aLatLng.lat);
            const bBand = Math.round(bLatLng.lat);
            if (aBand !== bBand) return bBand - aBand;
            if (aLatLng.lng !== bLatLng.lng) return aLatLng.lng - bLatLng.lng;
            if (aLatLng.lat !== bLatLng.lat) return bLatLng.lat - aLatLng.lat;
            return (a._a11yBaseLabel || '').localeCompare(b._a11yBaseLabel || '', 'it');
        });
        return markers;
    }

    setActiveMarker(marker) {
        if (!marker) return;
        this.activeMarker = marker;
        this.getVisibleMarkers().forEach((layer) => {
            const el = layer.getElement();
            if (!el) return;
            el.setAttribute('tabindex', layer === marker ? '0' : '-1');
        });
    }

    getAdjacentMarker(fromMarker, key) {
        const markers = this.keyboardMarkers && this.keyboardMarkers.length ? this.keyboardMarkers : this.getOrderedMarkers();
        if (markers.length < 2) return null;
        let index = markers.indexOf(fromMarker);
        if (index === -1) index = 0;
        const forward = key === 'ArrowRight' || key === 'ArrowDown';
        const nextIndex = forward
            ? (index + 1) % markers.length
            : (index - 1 + markers.length) % markers.length;
        return markers[nextIndex];
    }

    setupKeyboardNavigation() {
        document.body.classList.remove('muretto-marker-focused');
        const markers = this.getOrderedMarkers();
        this.keyboardMarkers = markers;
        markers.forEach((marker, index) => {
            const el = marker.getElement();
            if (!el) return;
            const baseLabel = marker._a11yBaseLabel || el.getAttribute('aria-label') || '';
            const label = baseLabel + ', ' + (index + 1) + ' di ' + markers.length;
            marker._a11yFullLabel = label;
            el.setAttribute('aria-label', label);
            el.setAttribute('alt', label);
            el.setAttribute('tabindex', '-1');
        });
        if (markers.length > 0) {
            this.setActiveMarker(markers[0]);
        } else {
            this.activeMarker = undefined;
        }
    }

    moveMarkerFocus(fromMarker, key) {
        if (!this.map) return;
        const next = this.getAdjacentMarker(fromMarker, key);
        if (!next) return;
        const el = next.getElement();
        if (!el) return;
        this.setActiveMarker(next);
        el.focus({ preventScroll: true });
        if (typeof this.map.panInside === 'function') {
            this.map.panInside(next.getLatLng(), { padding: [60, 60], animate: false });
        } else {
            this.map.panTo(next.getLatLng(), { animate: false });
        }
    }

    moveDetailFocus(fromMarker, key) {
        if (!this.map) return;
        const next = this.getAdjacentMarker(fromMarker, key);
        if (!next) return;
        this._suppressPopupRefocus = true;
        this.setActiveMarker(next);
        next.openPopup();
        if (typeof this.map.panInside === 'function') {
            this.map.panInside(next.getLatLng(), { padding: [80, 80], animate: false });
        } else {
            this.map.panTo(next.getLatLng(), { animate: false });
        }
        setTimeout(() => { this._suppressPopupRefocus = false; }, 250);
    }

    handleMarkerKeydown(event, marker) {
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            event.stopPropagation();
            this.moveMarkerFocus(marker, event.key);
            return;
        }
        if (event.key === ' ' || event.key === 'Spacebar') {
            event.preventDefault();
            event.stopPropagation();
            marker.openPopup();
        }
    }

    renderMapMarker(geoJsonPoint, coordinatate) {
        const markerFilename = (this.useCustomMarkers ? geoJsonPoint.properties.image : 'marker_mic.svg')
        const zoom = this.map ? this.map.getZoom() : 7;
        const icon = L.icon(this.pinIconOptions(markerFilename, zoom));
        const props = geoJsonPoint.properties;
        const name = props.name;
        const days = Array.isArray(props.weekdays) ? props.weekdays.join(', ') : '';
        const markerLabel = [name, props.city, days].filter(Boolean).join(', ');
        const marker = L.marker(coordinatate, { icon: icon, keyboard: true, alt: markerLabel });
        marker._a11yBaseLabel = markerLabel;
        this.bindNameTooltip(marker, name);
        marker.on('add', () => {
            const el = marker.getElement();
            if (!el) return;
            el.setAttribute('role', 'button');
            el.setAttribute('aria-label', markerLabel);
            el.setAttribute('aria-haspopup', 'dialog');
            el.setAttribute('aria-expanded', 'false');
            el.setAttribute('tabindex', '-1');
            el.addEventListener('focus', () => {
                this.setActiveMarker(marker);
                document.body.classList.add('muretto-marker-focused');
            });
            el.addEventListener('blur', () => {
                setTimeout(() => {
                    const active = document.activeElement;
                    if (!active || !active.classList || !active.classList.contains('leaflet-marker-icon')) {
                        document.body.classList.remove('muretto-marker-focused');
                    }
                }, 0);
            });
            el.addEventListener('keydown', (event) => this.handleMarkerKeydown(event, marker));
        });
        marker.on('click', () => {
            marker.unbindTooltip();
        });
        marker.on('popupopen', (event) => {
            marker.closeTooltip();
            const popupEl = event.popup.getElement();
            const markerEl = marker.getElement();
            if (!popupEl) return;
            popupEl.setAttribute('role', 'dialog');
            popupEl.setAttribute('aria-modal', 'false');
            popupEl.setAttribute('aria-label', marker._a11yFullLabel || markerLabel);
            popupEl.setAttribute('tabindex', '-1');
            const closeBtn = popupEl.querySelector('.leaflet-popup-close-button');
            if (closeBtn) closeBtn.setAttribute('aria-label', 'Chiudi dettagli');
            if (markerEl) markerEl.setAttribute('aria-expanded', 'true');
            const handlePopupKeydown = (keyEvent) => {
                if (keyEvent.key === 'Escape') {
                    keyEvent.preventDefault();
                    keyEvent.stopPropagation();
                    marker.closePopup();
                    return;
                }
                if (keyEvent.key === 'ArrowRight' || keyEvent.key === 'ArrowDown' || keyEvent.key === 'ArrowLeft' || keyEvent.key === 'ArrowUp') {
                    keyEvent.preventDefault();
                    keyEvent.stopPropagation();
                    this.moveDetailFocus(marker, keyEvent.key);
                    return;
                }
                if (keyEvent.key !== 'Tab') return;
                const focusable = Array.from(popupEl.querySelectorAll('a[href], button, [tabindex]:not([tabindex="-1"])'))
                    .filter((el) => el.offsetParent !== null);
                if (focusable.length === 0) return;
                const first = focusable[0];
                const last = focusable[focusable.length - 1];
                const active = document.activeElement;
                if (keyEvent.shiftKey && (active === first || active === popupEl)) {
                    keyEvent.preventDefault();
                    last.focus();
                } else if (!keyEvent.shiftKey && active === last) {
                    keyEvent.preventDefault();
                    first.focus();
                }
            };
            popupEl.addEventListener('keydown', handlePopupKeydown);
            popupEl.addEventListener('popupremove', () => {
                popupEl.removeEventListener('keydown', handlePopupKeydown);
            }, { once: true });
            document.body.classList.remove('muretto-marker-focused');
            popupEl.focus({ preventScroll: true });
            this._suppressPopupRefocus = false;
        });
        marker.on('popupclose', (event) => {
            this.bindNameTooltip(marker, name);
            const popupEl = event.popup && event.popup.getElement ? event.popup.getElement() : null;
            const markerEl = marker.getElement();
            if (markerEl) markerEl.setAttribute('aria-expanded', 'false');
            if (!this._suppressPopupRefocus && popupEl && (popupEl.contains(document.activeElement) || document.activeElement === document.body)) {
                if (markerEl) markerEl.focus({ preventScroll: true });
            }
        });
        if (this.useCustomMarkers && markerFilename.indexOf('markers/') === 0) {
            marker._pinFilename = markerFilename;
        }
        return marker;
    }

    setMarkerLayer(layer, map, zoomToSelection = false) {

        if (this.markerLayer !== undefined) {
            map.removeLayer(this.markerLayer)
        }

        if (this.useClustering) {

            const addClusterLayer = (layer, map) => {
                const markers = L.markerClusterGroup({
                    disableClusteringAtZoom: this.clusterZoom
                });
                markers.addLayer(layer)
                this.markerLayer = markers
                map.addLayer(markers)
                this.setupKeyboardNavigation()
            }

            if (L.markerClusterGroup === undefined) {
                CypherMapDOMHelper.loadScript('https://unpkg.com/leaflet.markercluster@1.4.1/dist/leaflet.markercluster.js', () => {
                    addClusterLayer(layer, map)
                })
            } else {
                addClusterLayer(layer, map)
            }
        } else {
            layer.addTo(map)
            this.markerLayer = layer
        }

        if (zoomToSelection) {
            map.fitBounds(L.featureGroup([this.markerLayer]).getBounds())
        }
        if (!this.useClustering) {
            this.setupKeyboardNavigation()
        }
    }

    applyFilter(filterCategory, zoomToSelection = false) {

        const geoLayer = L.geoJSON(this.geoJson, {
            onEachFeature: (feature, layer) => this.onEachMapFeature(feature, layer),
            pointToLayer: (point, coord) => this.renderMapMarker(point, coord),
            filter: function (feature, layer) {
                return (feature.info.categories.includes(filterCategory) || filterCategory == 'all')
            }
        })

        this.setMarkerLayer(geoLayer, this.map, zoomToSelection)
    }

    selectCategory(selectedCategory) {
        this.applyFilter(selectedCategory, true)
        this.currentCategory = selectedCategory
    }

    applyGeoData(data) {

        this.geoJson = JSON.parse(data);
        const features = this.geoJson['features'];

        // Collect categories.
        for (const featIndex in features) {
            const info = new LocationInfo(features[featIndex]['properties'])
            features[featIndex]['info'] = info

            for (const catIndex in info.categories) {
                const category = info.categories[catIndex]
                if (!this.categories.includes(category)) {
                    this.categories.push(category)
                }
            }
        }
        this.categories = new Array('Lunedì','Martedì','Mercoledì','Giovedì','Venerdì','Sabato','Domenica')

        console.log(this.categories);

        if (this.showCategorySelection !== false && this.categories.length > 0) {
            // Create category selection control.
            const control = L.control({ position: 'topright' });
            control.onAdd = (map) => {
                const div = L.DomUtil.create('div', 'command');

                let categorySelection = '<form><label class="sr-only" for="category-selection">Filtra per giorno</label><div class="select-wrapper fa fa-angle-down"><select id="category-selection" name="category">'
                categorySelection += '<option value="all">Tutti i giorni</option>'
                for (const catId in this.categories) {
                    let category = this.categories[catId]
                    categorySelection += '<option value="' + category + '">' + this.formatWeekdays([category]) + '</option>'
                }
                categorySelection += '</select></div></form>'

                div.innerHTML = categorySelection;
                return div;
            };
            control.addTo(this.map);
            document
                .getElementById('category-selection')
                .addEventListener('change', (event) => this.selectCategory(event.target.value), false);
        }

        this.applyFilter('all', true);

        // Remove loading overlay.
        const loading = document.getElementById('loading')
        if (loading) loading.remove()

        const status = document.getElementById('map-status')
        if (status) {
            status.textContent = features.length + ' muretti caricati. Usa Tab per entrare nella mappa. Frecce per scorrere i marker. Invio per aprire i dettagli. Esc per chiudere.'
        }

        // Call handler.
        if (this.onDataReady !== undefined && typeof (this.onDataReady) == 'function') {
            this.onDataReady(this.categories)
        }
    }
}
