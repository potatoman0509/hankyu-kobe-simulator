import React, { useEffect, useMemo, useRef } from 'react';
import { RAILWAY_ROUTES } from '../data/routes';
import { STATIONS } from '../data/stations';
import {
  compute5kmUnionContourSegments,
  COVERAGE_WORLD_BOUNDS,
} from '../geo/coverage';
import type { SimUiSnapshot } from '../world/SimulatorEngine';

interface MiniMapProps {
  snapshot: SimUiSnapshot;
  onClickWorld: (x: number, z: number) => void;
}

const WIDTH = 264;
const HEIGHT = 188;
const PAD = 12;

export const MiniMap: React.FC<MiniMapProps> = ({ snapshot, onClickWorld }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const contourSegments = useMemo(() => compute5kmUnionContourSegments(520), []);

  const transform = useMemo(() => {
    const spanX = COVERAGE_WORLD_BOUNDS.maxX - COVERAGE_WORLD_BOUNDS.minX;
    const spanZ = COVERAGE_WORLD_BOUNDS.maxZ - COVERAGE_WORLD_BOUNDS.minZ;
    const scale = Math.min((WIDTH - PAD * 2) / spanX, (HEIGHT - PAD * 2) / spanZ);
    const offsetX = (WIDTH - spanX * scale) * 0.5;
    const offsetY = (HEIGHT - spanZ * scale) * 0.5;

    const toPx = (wx: number, wz: number) => ({
      px: offsetX + (wx - COVERAGE_WORLD_BOUNDS.minX) * scale,
      py: offsetY + (wz - COVERAGE_WORLD_BOUNDS.minZ) * scale,
    });
    const toWorld = (px: number, py: number) => ({
      x: COVERAGE_WORLD_BOUNDS.minX + (px - offsetX) / scale,
      z: COVERAGE_WORLD_BOUNDS.minZ + (py - offsetY) / scale,
    });
    return { toPx, toWorld };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    // Background
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // 1. 5km union boundary contour
    if (snapshot.showUnion5km) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (const [a, b] of contourSegments) {
        const pa = transform.toPx(a.x, a.z);
        const pb = transform.toPx(b.x, b.z);
        ctx.moveTo(pa.px, pa.py);
        ctx.lineTo(pb.px, pb.py);
      }
      ctx.stroke();
    }

    // 2. All 4 railway routes
    for (const route of RAILWAY_ROUTES) {
      ctx.strokeStyle = route.colorHex;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      route.waypoints.forEach((wp, i) => {
        const p = transform.toPx(wp.world.x, wp.world.z);
        if (i === 0) ctx.moveTo(p.px, p.py);
        else ctx.lineTo(p.px, p.py);
      });
      ctx.stroke();
    }

    // 3. Major stations
    ctx.fillStyle = '#e2e8f0';
    for (const st of STATIONS) {
      if (!st.isMajorHub) continue;
      const p = transform.toPx(st.world.x, st.world.z);
      ctx.beginPath();
      ctx.arc(p.px, p.py, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. All active trains
    for (const t of snapshot.trains) {
      const p = transform.toPx(t.worldX, t.worldZ);
      const isFocused = snapshot.focusedTrain?.id === t.id;
      ctx.fillStyle = isFocused
        ? '#facc15'
        : t.livery === 'hankyu'
          ? '#f472b6'
          : t.livery === 'hanshin'
            ? '#fb923c'
            : t.livery === 'sanyo'
              ? '#f87171'
              : '#34d399';
      ctx.beginPath();
      ctx.arc(p.px, p.py, isFocused ? 4.2 : 2.6, 0, Math.PI * 2);
      ctx.fill();
      if (isFocused) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    // 5. Camera crosshair
    const cp = transform.toPx(snapshot.cameraX, snapshot.cameraZ);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cp.px - 6, cp.py);
    ctx.lineTo(cp.px + 6, cp.py);
    ctx.moveTo(cp.px, cp.py - 6);
    ctx.lineTo(cp.px, cp.py + 6);
    ctx.stroke();
  }, [snapshot, contourSegments, transform]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * WIDTH;
    const py = ((e.clientY - rect.top) / rect.height) * HEIGHT;
    const w = transform.toWorld(px, py);
    onClickWorld(w.x, w.z);
  };

  return (
    <div
      className="fixed bottom-3 right-3 z-20 hidden lg:block bg-white/95 border border-solid-gray-300 rounded-12 shadow-lg overflow-hidden"
      aria-label="広域5km圏ミニマップ"
    >
      <div className="px-2.5 py-1 bg-solid-gray-50 border-b border-solid-gray-300 flex items-center justify-between text-[11px] text-solid-gray-800">
        <span className="font-bold">全線・5km圏マップ（クリック移動）</span>
        <span className="font-mono-num text-solid-gray-600">{snapshot.nearestStationName}付近</span>
      </div>
      <canvas
        ref={canvasRef}
        width={WIDTH}
        height={HEIGHT}
        onClick={handleClick}
        className="block cursor-crosshair"
        title="クリックした位置へカメラを移動します"
      />
    </div>
  );
};
