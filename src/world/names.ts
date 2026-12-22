import * as THREE from 'three';
import type { Team } from './sampan.ts';
import { ABOVE } from './water.ts';

/** Small name plate above a rival. */
export function plate(team: Team): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 96;
  const g = c.getContext('2d')!;
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const draw = () => {
    g.clearRect(0, 0, 384, 96);
    g.font = '700 60px "League Spartan Variable", "Arial Narrow", sans-serif';
    // Long names of players get smaller letters.
    const full = g.measureText(team.name).width;
    if (full > 324) g.font = `700 ${Math.floor((60 * 324) / full)}px "League Spartan Variable", "Arial Narrow", sans-serif`;
    const wide = Math.min(372, g.measureText(team.name).width + 48);
    g.fillStyle = team.hull;
    g.fillRect(192 - wide / 2, 6, wide, 72);
    g.beginPath();
    g.moveTo(180, 78);
    g.lineTo(192, 94);
    g.lineTo(204, 78);
    g.fill();
    g.fillStyle = team.trim;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(team.name, 192, 47);
    map.needsUpdate = true;
  };
  draw();
  void document.fonts.load('700 60px "League Spartan Variable"', team.name).then(draw, () => {});
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
  s.scale.set(2.3, 0.575, 1);
  s.layers.set(ABOVE);
  s.renderOrder = 5;
  return s;
}
