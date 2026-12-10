import React, { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  CircleMarker,
  MapContainer,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { ExternalLink, Navigation } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

const DAVANGERE_QUERY =
  'Davanagere City Corporation, Railway Station Opposite, Old PB Road, Davangere, Karnataka 577002, India';

const DIRECTIONS_URL =
  'https://www.google.com/maps/dir/?api=1&destination=Davanagere+City+Corporation+Railway+Station+Opposite+Old+PB+Road+Davangere+Karnataka+577002+India';
const PLACE_SEARCH_URL =
  'https://www.google.com/maps/search/?api=1&query=Davanagere+City+Corporation+Old+PB+Road+Davangere+577002';
const DAVANGERE_CENTER: [number, number] = [14.4644, 75.9218];

type Coordinates = { lat: number; lng: number };

const MapClickHandler: React.FC<{
  enabled: boolean;
  onPinSelect?: (coords: Coordinates) => void;
}> = ({ enabled, onPinSelect }) => {
  useMapEvents({
    click(event) {
      if (enabled && onPinSelect) {
        onPinSelect({
          lat: Number(event.latlng.lat.toFixed(6)),
          lng: Number(event.latlng.lng.toFixed(6)),
        });
      }
    },
  });
  return null;
};

const RecenterMap: React.FC<{ center: [number, number] }> = ({ center }) => {
  const map = useMap();
  useEffect(() => {
    map.setView(center, map.getZoom(), { animate: false });
  }, [center[0], center[1], map]);
  return null;
};

const OpenStreetMapFallback: React.FC<{
  interactivePinMode?: boolean;
  selectedPin?: Coordinates | null;
  onPinSelect?: (coords: Coordinates) => void;
  message: string;
}> = ({ interactivePinMode = false, selectedPin, onPinSelect, message }) => {
  const center: [number, number] = selectedPin
    ? [selectedPin.lat, selectedPin.lng]
    : DAVANGERE_CENTER;

  return (
    <div className="space-y-3">
      <div className="h-[340px] w-full overflow-hidden rounded-xl border border-[#D3DFEE]">
        <MapContainer
          center={center}
          zoom={15}
          scrollWheelZoom={false}
          className={`h-full w-full ${interactivePinMode ? 'cursor-crosshair' : ''}`}
        >
          <RecenterMap center={center} />
          <MapClickHandler enabled={interactivePinMode} onPinSelect={onPinSelect} />
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <CircleMarker
            center={DAVANGERE_CENTER}
            radius={8}
            pathOptions={{ color: '#10203B', fillColor: '#162B4D', fillOpacity: 0.9 }}
          >
            <Popup>Davanagere city area. The marker is approximate.</Popup>
          </CircleMarker>
          {selectedPin && (
            <CircleMarker
              center={[selectedPin.lat, selectedPin.lng]}
              radius={9}
              pathOptions={{ color: '#0E3E2D', fillColor: '#165941', fillOpacity: 1 }}
            >
              <Popup>Selected report location</Popup>
            </CircleMarker>
          )}
        </MapContainer>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#D3DFEE] bg-[#EBF2FC] px-4 py-3">
        <p className="min-w-0 flex-1 text-xs text-[#4A5B73]">{message}</p>
        <div className="flex shrink-0 items-center gap-2">
          <a
            href={PLACE_SEARCH_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D3DFEE] bg-white px-3 py-1.5 text-xs font-semibold text-[#162B4D] hover:bg-[#F3F6FA]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Google Maps
          </a>
          <a
            href={DIRECTIONS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-[#162B4D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#10203B]"
          >
            <Navigation className="h-3.5 w-3.5" />
            {interactivePinMode ? 'Get directions' : 'Directions'}
          </a>
        </div>
      </div>
    </div>
  );
};

interface ResolvedPlace {
  id: string;
  displayName: string;
  formattedAddress: string;
  location: { lat: number; lng: number };
  googleMapsURI: string;
}

const DavangereMapInner: React.FC<{
  interactivePinMode?: boolean;
  selectedPin?: { lat: number; lng: number } | null;
  onPinSelect?: (coords: { lat: number; lng: number }) => void;
}> = ({ interactivePinMode = false, selectedPin, onPinSelect }) => {
  const { t } = useLanguage();
  const placesLib = useMapsLibrary('places');
  const [resolvedPlace, setResolvedPlace] = useState<ResolvedPlace | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(true);

  const inFlightRef = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!placesLib) return;
    if (lastFetchedKeyRef.current === DAVANGERE_QUERY) return;

    let cancelled = false;
    const runLookup = async () => {
      if (inFlightRef.current && inFlightRef.current.key === DAVANGERE_QUERY) {
        await inFlightRef.current.promise;
        return;
      }

      const promise = (async () => {
        try {
          const { places } = await placesLib.Place.searchByText({
            textQuery: DAVANGERE_QUERY,
            fields: ['displayName', 'formattedAddress', 'location', 'googleMapsURI', 'id'],
            maxResultCount: 1,
          });
          if (cancelled) return;
          lastFetchedKeyRef.current = DAVANGERE_QUERY;
          if (places && places.length > 0 && places[0].location) {
            const p = places[0];
            setResolvedPlace({
              id: p.id || 'davangere-city-corp',
              displayName: p.displayName || 'Davanagere City Corporation',
              formattedAddress: p.formattedAddress || t('brand.address'),
              location: {
                lat: p.location!.lat(),
                lng: p.location!.lng(),
              },
              googleMapsURI: p.googleMapsURI || PLACE_SEARCH_URL,
            });
          } else {
            setLookupError('Location could not be resolved from Places API.');
          }
        } catch (err) {
          if (cancelled) return;
          lastFetchedKeyRef.current = DAVANGERE_QUERY;
          setLookupError(err instanceof Error ? err.message : 'Unable to load Google Maps place details.');
        } finally {
          inFlightRef.current = null;
        }
      })();

      inFlightRef.current = { key: DAVANGERE_QUERY, promise };
      await promise;
    };

    void runLookup();
    return () => {
      cancelled = true;
    };
  }, [placesLib, t]);

  if (lookupError) {
    return (
      <OpenStreetMapFallback
        interactivePinMode={interactivePinMode}
        selectedPin={selectedPin}
        onPinSelect={onPinSelect}
        message={`Google Maps could not load place details. Showing an approximate OpenStreetMap view. ${lookupError}`}
      />
    );
  }

  if (!resolvedPlace) {
    return (
      <div className="h-[340px] rounded-xl border border-[#D3DFEE] bg-[#EBF2FC]/70 flex items-center justify-center text-sm text-[#4A5B73]">
        Loading Davangere City Corporation map via Google Maps Places...
      </div>
    );
  }

  const center = selectedPin || resolvedPlace.location;

  return (
    <div className="space-y-3">
      <div className="h-[360px] w-full rounded-xl overflow-hidden border border-slate-200">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={center}
          defaultZoom={16}
          gestureHandling="cooperative"
          onClick={(ev) => {
            if (interactivePinMode && onPinSelect && ev.detail.latLng) {
              onPinSelect({
                lat: Number(ev.detail.latLng.lat.toFixed(6)),
                lng: Number(ev.detail.latLng.lng.toFixed(6)),
              });
            }
          }}
        >
          <AdvancedMarker
            position={resolvedPlace.location}
            title={resolvedPlace.displayName}
            onClick={() => setInfoOpen((v) => !v)}
          >
            <Pin background="#162B4D" borderColor="#10203B" glyphColor="#EBF2FC" />
          </AdvancedMarker>

          {interactivePinMode && selectedPin && (
            <AdvancedMarker position={selectedPin} title="Selected Civic Issue Pin">
              <Pin background="#165941" borderColor="#0E3E2D" glyphColor="#E9F6F0" />
            </AdvancedMarker>
          )}

          {!interactivePinMode && infoOpen && (
            <InfoWindow
              position={resolvedPlace.location}
              onCloseClick={() => setInfoOpen(false)}
            >
              <div className="p-1 max-w-[230px]">
                <p className="font-semibold text-[#1A2639] text-sm">
                  {resolvedPlace.displayName}
                </p>
                <p className="text-xs text-[#4A5B73] mt-1">{resolvedPlace.formattedAddress}</p>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>

      {!interactivePinMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#EBF2FC] border border-[#D3DFEE] rounded-lg px-4 py-3">
          <div className="text-xs text-[#4A5B73]">
            <span className="font-semibold text-[#1A2639]">{resolvedPlace.displayName}:</span>{' '}
            {resolvedPlace.formattedAddress}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={resolvedPlace.googleMapsURI}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#D3DFEE] bg-white text-[#162B4D] rounded-md hover:bg-[#F3F6FA] whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {t('landing.openInMaps')}
            </a>
            <a
              href={DIRECTIONS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#162B4D] text-white rounded-md hover:bg-[#10203B] whitespace-nowrap"
            >
              <Navigation className="w-3.5 h-3.5" />
              {t('landing.getDirections')}
            </a>
          </div>
        </div>
      )}
    </div>
  );
};

export const GoogleMapsSection: React.FC<{
  interactivePinMode?: boolean;
  selectedPin?: { lat: number; lng: number } | null;
  onPinSelect?: (coords: { lat: number; lng: number }) => void;
}> = ({ interactivePinMode = false, selectedPin, onPinSelect }) => {
  const { t } = useLanguage();
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  if (!apiKey) {
    return (
      <OpenStreetMapFallback
        interactivePinMode={interactivePinMode}
        selectedPin={selectedPin}
        onPinSelect={onPinSelect}
        message={`Interactive map is using OpenStreetMap because VITE_GOOGLE_MAPS_API_KEY is not set. The map shows an approximate Davangere city location. ${t('brand.address')}`}
      />
    );
  }

  return (
    <APIProvider apiKey={apiKey} region="IN">
      <DavangereMapInner
        interactivePinMode={interactivePinMode}
        selectedPin={selectedPin}
        onPinSelect={onPinSelect}
      />
    </APIProvider>
  );
};
