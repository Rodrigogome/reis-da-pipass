import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  getModelId,
  type KiteCustomizationConfig,
  type StickId,
} from '../game/kiteCustomization';
import { buildBrazilianKite, type BrazilianKiteInstance } from '../game/kiteModel';

interface KitePreview3DProps {
  config: KiteCustomizationConfig;
  frameOnly: boolean;
  whiteSilkPreview: boolean;
  highlightStick: StickId | null;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export const KitePreview3D: React.FC<KitePreview3DProps> = ({
  config,
  frameOnly,
  whiteSilkPreview,
  highlightStick,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const kiteRef = useRef<BrazilianKiteInstance | null>(null);

  const orbitRef = useRef({ yaw: 0.28, pitch: 0.14, dist: 1.85 });
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
  });
  const [viewAngleLabel, setViewAngleLabel] = useState<'Frente' | 'Verso' | '3D'>('3D');

  const renderNow = () => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return;

    const { yaw, pitch, dist } = orbitRef.current;
    const clampedPitch = Math.max(-1.25, Math.min(1.25, pitch));
    const cosP = Math.cos(clampedPitch);
    camera.position.set(
      Math.sin(yaw) * cosP * dist,
      Math.sin(clampedPitch) * dist,
      Math.cos(yaw) * cosP * dist,
    );
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  };

  // Mount Three.js preview viewport once
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const isSoftware = detectSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftware,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(isSoftware ? 1 : Math.min(window.devicePixelRatio || 1, 2));

    const w = el.clientWidth || 420;
    const h = el.clientHeight || 420;
    renderer.setSize(w, h);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('data-testid', 'shop-preview-canvas');
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x162230);

    // Subtle reference workshop grid behind/below kite
    const grid = new THREE.GridHelper(3.2, 16, 0x334155, 0x223044);
    grid.position.y = -0.82;
    scene.add(grid);

    const camera = new THREE.PerspectiveCamera(42, w / h, 0.05, 30);

    // Three-point studio lighting so front & back faces are clearly visible
    const keyLight = new THREE.DirectionalLight(0xfff7e6, 2.1);
    keyLight.position.set(2.2, 2.8, 3.0);
    scene.add(keyLight);

    const backLight = new THREE.DirectionalLight(0xbae6fd, 1.45);
    backLight.position.set(-2.0, 1.4, -3.2);
    scene.add(backLight);

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x475569, 1.15);
    scene.add(hemi);

    rendererRef.current = renderer;
    sceneRef.current = scene;
    cameraRef.current = camera;

    const ro = new ResizeObserver(() => {
      const nw = el.clientWidth;
      const nh = el.clientHeight;
      if (nw > 0 && nh > 0) {
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
        renderNow();
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      if (kiteRef.current) {
        scene.remove(kiteRef.current.group);
        kiteRef.current.dispose();
        kiteRef.current = null;
      }
      grid.geometry.dispose();
      (grid.material as THREE.Material).dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === el) {
        el.removeChild(renderer.domElement);
      }
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
    };
  }, []);

  // Rebuild 3D kite mesh whenever frame geometry, silk, shapes, or highlight stick change
  useEffect(() => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    if (!scene || !renderer) return;

    if (kiteRef.current) {
      scene.remove(kiteRef.current.group);
      kiteRef.current.dispose();
      kiteRef.current = null;
    }

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const kite = buildBrazilianKite({
      scale: 1.55,
      maxAnisotropy: maxAniso,
      castShadow: false,
      customization: config,
      frameOnly,
      whiteSilkPreview,
      highlightStick,
    });
    scene.add(kite.group);
    kiteRef.current = kite;
    renderNow();
  }, [config, frameOnly, whiteSilkPreview, highlightStick]);

  const setPresetView = (preset: 'front' | 'back' | 'side' | 'reset') => {
    if (preset === 'front') {
      orbitRef.current.yaw = 0;
      orbitRef.current.pitch = 0.05;
      setViewAngleLabel('Frente');
    } else if (preset === 'back') {
      orbitRef.current.yaw = Math.PI;
      orbitRef.current.pitch = 0.05;
      setViewAngleLabel('Verso');
    } else if (preset === 'side') {
      orbitRef.current.yaw = Math.PI * 0.48;
      orbitRef.current.pitch = 0.08;
      setViewAngleLabel('3D');
    } else {
      orbitRef.current = { yaw: 0.28, pitch: 0.14, dist: 1.85 };
      setViewAngleLabel('3D');
    }
    renderNow();
  };

  const adjustZoom = (delta: number) => {
    orbitRef.current.dist = Math.max(1.0, Math.min(3.5, orbitRef.current.dist + delta));
    renderNow();
  };

  return (
    <div className="relative w-full h-full min-h-[260px] rounded-xl overflow-hidden border-2 border-[#334155] bg-[#162230] select-none">
      <div
        ref={mountRef}
        className="w-full h-full cursor-grab active:cursor-grabbing touch-none"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = { active: true, x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current.active) return;
          const dx = e.clientX - dragRef.current.x;
          const dy = e.clientY - dragRef.current.y;
          dragRef.current.x = e.clientX;
          dragRef.current.y = e.clientY;
          orbitRef.current.yaw -= dx * 0.012;
          orbitRef.current.pitch = Math.max(
            -1.2,
            Math.min(1.2, orbitRef.current.pitch + dy * 0.01),
          );
          setViewAngleLabel('3D');
          renderNow();
        }}
        onPointerUp={(e) => {
          dragRef.current.active = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onWheel={(e) => {
          e.preventDefault();
          adjustZoom(e.deltaY > 0 ? 0.16 : -0.16);
        }}
      />

      {/* Top badge */}
      <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded bg-[#0F172A]/85 border border-[#EAB308]/50 text-[11px] font-bold text-[#FDE68A] pointer-events-none">
        {frameOnly
          ? getModelId(config) === 'tradicional'
            ? 'Armação 3D (3 Varetas)'
            : 'Armação Traseira (2 Varetas Fixas)'
          : whiteSilkPreview
          ? 'Seda Branca'
          : 'Prévia do Modelo'}
        {viewAngleLabel !== '3D' ? ` · ${viewAngleLabel}` : ' · 3D'}
      </div>

      {/* Bottom Camera Controls */}
      <div className="absolute bottom-2.5 inset-x-2.5 flex flex-wrap items-center justify-between gap-1.5 pointer-events-auto">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPresetView('front')}
            className="px-2 py-1 rounded bg-[#0F172A]/90 hover:bg-[#1E293B] border border-[#475569] text-[11px] font-bold text-white cursor-pointer"
          >
            Frente
          </button>
          <button
            type="button"
            onClick={() => setPresetView('back')}
            className="px-2 py-1 rounded bg-[#0F172A]/90 hover:bg-[#1E293B] border border-[#475569] text-[11px] font-bold text-white cursor-pointer"
          >
            Verso
          </button>
          <button
            type="button"
            onClick={() => setPresetView('side')}
            className="px-2 py-1 rounded bg-[#0F172A]/90 hover:bg-[#1E293B] border border-[#475569] text-[11px] font-bold text-white cursor-pointer"
          >
            Lado
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Aproximar câmera"
            onClick={() => adjustZoom(-0.22)}
            className="w-7 h-7 rounded bg-[#0F172A]/90 hover:bg-[#1E293B] border border-[#475569] text-xs font-black text-white cursor-pointer"
          >
            +
          </button>
          <button
            type="button"
            aria-label="Afastar câmera"
            onClick={() => adjustZoom(0.22)}
            className="w-7 h-7 rounded bg-[#0F172A]/90 hover:bg-[#1E293B] border border-[#475569] text-xs font-black text-white cursor-pointer"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => setPresetView('reset')}
            className="px-2 py-1 rounded bg-[#0F172A]/90 hover:bg-[#1E293B] border border-[#475569] text-[11px] font-bold text-[#FDE68A] cursor-pointer"
          >
            Resetar
          </button>
        </div>
      </div>
    </div>
  );
};
