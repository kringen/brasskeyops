import React, { useEffect, useState } from 'react';
import { Mission } from '../types';

interface MissionSceneCardProps {
  mission: Mission;
}

const SCENE_META: Record<string, { sector: string; coords: string; caption: string }> = {
  barn_radio: {
    sector: 'SECTOR CAEN-NORD // SAFEHOUSE BARN',
    coords: '49°11′N 00°22′W · 0215 HRS',
    caption: 'B2 SUITCASE TRANSCEIVER · BATTERY POWER',
  },
  normandy_coast: {
    sector: 'SECTOR OMAHA-EST // CHANNEL CLIFFS',
    coords: '49°22′N 00°52′W · 0340 HRS',
    caption: 'HF IONOSPHERIC SQUALL · HEAVY QRN',
  },
  lysander_drop: {
    sector: 'SECTOR FALAISE // LZ NIGHTJAR',
    coords: '48°53′N 00°12′W · 0110 HRS',
    caption: 'RAF LYSANDER MK.III · SUPPLY PARACHUTE DROP',
  },
  railway_sabotage: {
    sector: 'SECTOR LISIEUX // VIADUCT 4B',
    coords: '49°08′N 00°14′E · 0405 HRS',
    caption: 'WEHRMACHT DF TRIANGULATION ACTIVE',
  },
  cipher_bunker: {
    sector: 'SECTOR CHERBOURG // ATLANTIC WALL',
    coords: '49°38′N 01°37′W · 0045 HRS',
    caption: 'ENCIPHERED TACTICAL INTERCEPT',
  },
  otp_safehouse: {
    sector: 'SECTOR PARIS-IV // ATTIC GARRET',
    coords: '48°51′N 02°21′E · 2350 HRS',
    caption: 'SILK ONE-TIME PAD · BURN AFTER USE',
  },
};

export const MissionSceneCard: React.FC<MissionSceneCardProps> = ({ mission }) => {
  const imageList =
    mission.images && mission.images.length > 0
      ? mission.images
      : mission.image
        ? [mission.image]
        : [];

  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    setActiveIdx(0);
  }, [mission.id]);

  if (imageList.length === 0) {
    return null;
  }

  const sceneKey = mission.scene || 'barn_radio';
  const meta = SCENE_META[sceneKey] ?? SCENE_META.barn_radio;
  const currentImg = imageList[Math.min(activeIdx, imageList.length - 1)];

  return (
    <div className="scene-card">
      <img src={currentImg} alt={mission.title} className="scene-img" />

      <div className="scene-overlay-top">
        <span className="scene-stamp">CLASSIFIED // SOE RECON</span>
        <span className="scene-coords">
          {mission.frequency_mhz ? `${mission.frequency_mhz.toFixed(3)} MHz · ` : ''}
          {meta.coords}
        </span>
      </div>

      {imageList.length > 1 && (
        <div className="scene-nav">
          <button
            type="button"
            className="btn scene-nav-btn"
            onClick={() =>
              setActiveIdx((i) => (i - 1 + imageList.length) % imageList.length)
            }
            aria-label="Previous mission image"
          >
            ◀
          </button>
          <span className="scene-coords">
            {activeIdx + 1} / {imageList.length}
          </span>
          <button
            type="button"
            className="btn scene-nav-btn"
            onClick={() => setActiveIdx((i) => (i + 1) % imageList.length)}
            aria-label="Next mission image"
          >
            ▶
          </button>
        </div>
      )}

      <div className="scene-overlay-bottom">
        <div className="scene-sector">{meta.sector}</div>
        <div className="scene-caption">{meta.caption}</div>
      </div>
    </div>
  );
};
