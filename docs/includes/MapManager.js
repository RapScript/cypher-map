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
            scrollWheelZoom: isFullScreen || (mapHeight / windowHeight) < 0.85,
            dragging: isFullScreen || !L.Browser.mobile,
            tap: isFullScreen || !L.Browser.mobile,
        }).setView([51.3396955, 12.3730747], 13);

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
            html += '<a class="muretto-popup-link" href="' + this.escapeHtml(p.url) + '" target="_blank" rel="noopener">';
            html += '<i class="fab fa-instagram"></i><span class="muretto-popup-link-text">';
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

    renderMapMarker(geoJsonPoint, coordinatate) {
        const markerFilename = (this.useCustomMarkers ? geoJsonPoint.properties.image : 'marker_mic.svg')
        const zoom = this.map ? this.map.getZoom() : 7;
        const icon = L.icon(this.pinIconOptions(markerFilename, zoom));
        const marker = L.marker(coordinatate, { icon: icon });
        const name = geoJsonPoint.properties.name;
        this.bindNameTooltip(marker, name);
        marker.on('click', () => {
            marker.unbindTooltip();
        });
        marker.on('popupopen', () => {
            marker.closeTooltip();
        });
        marker.on('popupclose', () => {
            this.bindNameTooltip(marker, name);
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

                let categorySelection = '<form><div class="select-wrapper fa fa-angle-down"><select id="category-selection" name="category">'
                categorySelection += '<option value="all">tutti</option>'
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
        document.getElementById('loading').remove()

        // Call handler.
        if (this.onDataReady !== undefined && typeof (this.onDataReady) == 'function') {
            this.onDataReady(this.categories)
        }
    }
}
