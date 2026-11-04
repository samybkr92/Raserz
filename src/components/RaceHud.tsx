import React, { useEffect, useRef, useState } from 'react';
import { GameEngine } from '../game/engine';
import { podById } from '../data/powerups';
import { icon } from '../ui/icons';
import { fmtTime } from '../ui/hud';
import { CountryFlag, GameIcon } from './Icons';

interface RaceHudProps {
  engine: GameEngine;
}

export const RaceHud: React.FC<RaceHudProps> = ({ engine }) => {
  const lapValRef = useRef<HTMLSpanElement>(null);
  const lapLabelRef = useRef<HTMLDivElement>(null);
  const lapTotRef = useRef<HTMLSpanElement>(null);
  const posValRef = useRef<HTMLSpanElement>(null);
  const posSupRef = useRef<HTMLElement>(null);
  const posTotRef = useRef<HTMLSpanElement>(null);
  const timeRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  const sectorNameRef = useRef<HTMLSpanElement>(null);
  const lapProgressRef = useRef<HTMLDivElement>(null);
  const paceNoteRef = useRef<HTMLDivElement>(null);

  const slot0Ref = useRef<HTMLDivElement>(null);
  const slot0IconRef = useRef<HTMLSpanElement>(null);
  const slot0NameRef = useRef<HTMLSpanElement>(null);
  const slot0KeyRef = useRef<HTMLElement>(null);

  const slot1Ref = useRef<HTMLDivElement>(null);
  const slot1IconRef = useRef<HTMLSpanElement>(null);

  const modeBannerRef = useRef<HTMLDivElement>(null);
  const warnBannerRef = useRef<HTMLDivElement>(null);

  const speedValRef = useRef<HTMLSpanElement>(null);
  const gearValRef = useRef<HTMLSpanElement>(null);
  const driftLabelRef = useRef<HTMLSpanElement>(null);
  const rpmBarRef = useRef<HTMLDivElement>(null);

  const nitroCell0Ref = useRef<HTMLDivElement>(null);
  const nitroCell1Ref = useRef<HTMLDivElement>(null);
  const nitroCell2Ref = useRef<HTMLDivElement>(null);
  const nitroKeyRef = useRef<HTMLSpanElement>(null);

  const ultFillRef = useRef<HTMLDivElement>(null);
  const ultSubRef = useRef<HTMLSpanElement>(null);

  const armorFillRef = useRef<HTMLDivElement>(null);
  const armorGhostRef = useRef<HTMLDivElement>(null);
  const armorPctRef = useRef<HTMLSpanElement>(null);
  const mapCanvasRef = useRef<HTMLCanvasElement>(null);

  const msgRef = useRef<HTMLDivElement>(null);
  const countRef = useRef<HTMLDivElement>(null);
  const toastsRef = useRef<HTMLDivElement>(null);

  const [, forceUpdate] = useState(0);
  const armorGhostPct = useRef(100);
  const lastMsgAt = useRef(0);
  const lastCountAt = useRef(0);
  const lastToastIds = useRef('');
  const lastPaceHtml = useRef('');

  useEffect(() => {
    const unsubState = engine.subscribe(() => forceUpdate((n) => n + 1));

    let mapBounds: { minX: number; minZ: number; s: number; ox: number; oz: number } | null = null;
    let boundTrackId = '';

    const unsubFrame = engine.onHudFrame((dt, race, inputMode) => {
      const p = race.player;
      const t = race.track;
      const L = t.lapLength;
      const total = race.cfg.format === 'elimination' ? race.active.length : race.karts.length;
      const ord =
        p.place % 100 >= 11 && p.place % 100 <= 13
          ? 'th'
          : (['th', 'st', 'nd', 'rd'][p.place % 10] ?? 'th');
      const curLap = Math.min(Math.max(p.lapOf(L), 1), race.laps);

      const stage = !t.closed;
      if (lapValRef.current) {
        // A stage shows how far along the route you are instead of a lap count.
        lapValRef.current.textContent = p.finished
          ? 'FIN'
          : stage
            ? `${Math.round(Math.min(1, Math.max(0, p.raceDist / t.lapLength)) * 100)}`
            : race.cfg.format === 'elimination' ? `${Math.max(p.lapOf(L), 1)}` : `${curLap}`;
      }
      if (lapTotRef.current) {
        lapTotRef.current.textContent = p.finished || (!stage && race.cfg.format === 'elimination') ? '' : stage ? '%' : `/${race.laps}`;
      }
      if (lapLabelRef.current) lapLabelRef.current.textContent = stage ? 'STAGE' : 'LAP';

      if (posValRef.current) posValRef.current.textContent = `${p.place}`;
      if (posSupRef.current) posSupRef.current.textContent = ord.toUpperCase();
      if (posTotRef.current) posTotRef.current.textContent = `/${total}`;

      if (timeRef.current) timeRef.current.textContent = fmtTime(p.finished ? p.finishTime : race.time);

      // Street Sector & Lap Progress Bar
      const hitIdx = p.hit.index >= 0 ? p.hit.index : 0;
      const secIdx = t.sectorAt[hitIdx] ?? 0;
      const secName = t.sectors[secIdx]?.name ?? t.def.city;
      if (sectorNameRef.current) {
        const nextSecText = `S${secIdx + 1} · ${secName}`;
        if (sectorNameRef.current.textContent !== nextSecText) {
          sectorNameRef.current.textContent = nextSecText;
        }
      }
      if (lapProgressRef.current) {
        const lapFrac = Math.max(0, Math.min(1, ((p.raceDist % L) + L) % L / L));
        lapProgressRef.current.style.width = `${(lapFrac * 100).toFixed(1)}%`;
      }

      // Live Corner Pace-Note Callout (scans 15m..60m ahead)
      if (paceNoteRef.current) {
        let maxC = 0;
        let signChanges = 0;
        let prevSign = 0;
        let peakDist = 30;
        for (let d = 14; d <= 58; d += 6) {
          const c = t.curvature[t.indexAt(p.hit.s + d)] ?? 0;
          const sgn = Math.abs(c) > 0.012 ? Math.sign(c) : 0;
          if (sgn !== 0 && prevSign !== 0 && sgn !== prevSign) signChanges++;
          if (sgn !== 0) prevSign = sgn;
          if (Math.abs(c) > Math.abs(maxC)) {
            maxC = c;
            peakDist = d;
          }
        }
        const jumpAhead = t.jumpsS.find((j) => {
          const dd = t.deltaS(p.hit.s, j);
          return dd > 5 && dd < 55;
        });

        // Deep standing water on the player's side of the road (rainy tracks).
        const water = t.puddles.find((w) => {
          const dd = t.deltaS(p.hit.s, w.s);
          return w.deep > 0.75 && dd > 12 && dd < 60 && Math.abs(w.lat - p.hit.lateral) < w.w / 2 + 1.2;
        });

        let paceHtml = '';
        const absC = Math.abs(maxC);
        const dirLabel = maxC > 0 ? 'RIGHT' : 'LEFT';
        const arrow = maxC > 0 ? '>>' : '<<';
        if (jumpAhead !== undefined) {
          paceHtml = `<div class="inline-flex items-center gap-2 px-3 py-1 bg-black/95 border border-white/40 text-white font-hudnum text-xs font-extrabold tracking-[0.18em] uppercase shadow-lg"><span>^^ CREST JUMP</span><span class="text-white/80">${Math.round(t.deltaS(p.hit.s, jumpAhead))}M</span></div>`;
        } else if (water) {
          paceHtml = `<div class="inline-flex items-center gap-2 px-3 py-1 bg-black/95 border border-white/40 text-white font-hudnum text-xs font-extrabold tracking-[0.18em] uppercase shadow-lg"><span>~~ STANDING WATER ${water.lat > p.hit.lateral ? 'RIGHT' : 'LEFT'}</span><span class="text-white/80">${Math.round(t.deltaS(p.hit.s, water.s))}M</span></div>`;
        } else if (signChanges >= 1 && absC > 0.015) {
          paceHtml = `<div class="inline-flex items-center gap-2 px-3 py-1 bg-black/95 border border-white/40 text-white font-hudnum text-xs font-extrabold tracking-[0.18em] uppercase shadow-lg"><span>&lt;&gt; CHICANE ${dirLabel}</span><span class="text-white/80">${peakDist}M</span></div>`;
        } else if (absC > 0.032) {
          paceHtml = `<div class="inline-flex items-center gap-2 px-3.5 py-1 bg-black/95 border border-[#ff2b3d] text-[#ff2b3d] font-hudnum text-xs font-extrabold tracking-[0.18em] uppercase shadow-lg"><span>${arrow} HAIRPIN ${dirLabel}</span><span class="text-white">${peakDist}M</span></div>`;
        } else if (absC > 0.018) {
          paceHtml = `<div class="inline-flex items-center gap-2 px-3 py-1 bg-black/95 border border-white/40 text-white font-hudnum text-xs font-bold tracking-[0.16em] uppercase shadow-md"><span>${maxC > 0 ? '>' : '<'} APEX ${dirLabel}</span><span class="text-[#a2a7af]">${peakDist}M</span></div>`;
        }
        if (lastPaceHtml.current !== paceHtml) {
          lastPaceHtml.current = paceHtml;
          paceNoteRef.current.innerHTML = paceHtml;
        }
      }

      // Standings Tower (Top 6 with live gap)
      if (boardRef.current) {
        if (race.cfg.format === 'chrono') {
          if (boardRef.current.innerHTML !== '') boardRef.current.innerHTML = '';
        } else {
          const sorted = race.karts.slice().sort((a, b) => a.place - b.place);
          const leaderDist = sorted[0]?.raceDist ?? 0;
          const topList = sorted.slice(0, 6);
          if (!topList.some((k) => k.isPlayer)) {
            topList[topList.length - 1] = p;
          }
          let html = '';
          for (const k of topList) {
            const hex = '#' + k.driver.colors.paint.toString(16).padStart(6, '0');
            const label = (k.setup.tag ?? (k.setup.shadow ? 'Shadow' : k.driver.name)).slice(0, 10);
            const isMe = k.isPlayer;
            const gapM = Math.max(0, leaderDist - k.raceDist);
            const gapSec = (gapM / 28).toFixed(1);
            const statusText = k.eliminated
              ? 'OUT'
              : k.finished
                ? 'FIN'
                : k.place === 1
                  ? 'LDR'
                  : `+${gapSec}s`;
            html += `<div class="flex items-center justify-between gap-2 px-2.5 py-1 text-[11px] font-semibold tracking-wider border backdrop-blur-md ${
              isMe
                ? 'bg-white text-black border-white font-extrabold shadow-md'
                : 'bg-black/90 text-neutral-200 border-white/12'
            }">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="font-hudnum w-4 text-right ${isMe ? 'text-black font-extrabold' : 'text-neutral-400'}">${k.place}</span>
                <i class="w-1 h-3.5 shrink-0" style="background:${hex}"></i>
                <span class="truncate uppercase font-head text-xs tracking-wider">${label}</span>
              </div>
              <span class="font-hudnum text-[10px] tabular-nums ${isMe ? 'text-black font-bold' : 'text-neutral-400'}">${statusText}</span>
            </div>`;
          }
          if (boardRef.current.innerHTML !== html) {
            boardRef.current.innerHTML = html;
          }
        }
      }

      // Compact Tactical Pod Weapon Bar (adapts dynamically to PlayStation / Xbox / Switch / Keyboard)
      const padLbl = engine.input.labels;
      const keyPod = inputMode === 'gamepad' ? padLbl.pod : inputMode === 'touch' ? 'TAP' : 'E';
      const keyUlt = inputMode === 'gamepad' ? padLbl.ult : inputMode === 'touch' ? 'ULT' : 'Q';
      const keyNitro = inputMode === 'gamepad' ? padLbl.nitro : inputMode === 'touch' ? 'NOS' : 'SHIFT';

      if (slot0Ref.current && slot0IconRef.current && slot0NameRef.current) {
        if (!race.cfg.pods) {
          slot0Ref.current.style.display = 'none';
        } else {
          slot0Ref.current.style.display = 'flex';
          const podId = p.slots[0];
          const locked = p.has('itemlock');
          if (podId) {
            const def = podById(podId);
            const nextHtml = icon(def.id);
            if (slot0IconRef.current.innerHTML !== nextHtml) slot0IconRef.current.innerHTML = nextHtml;
            const hex = '#' + def.color.toString(16).padStart(6, '0');
            slot0IconRef.current.style.color = hex;
            slot0NameRef.current.textContent = locked ? 'JAMMED' : def.name;
            slot0NameRef.current.style.color = locked ? '#ff2b3d' : '#ffffff';
            slot0Ref.current.style.borderColor = locked ? '#ff2b3d' : hex;
            slot0Ref.current.style.opacity = '1';
          } else {
            if (slot0IconRef.current.innerHTML !== '') slot0IconRef.current.innerHTML = '';
            slot0NameRef.current.textContent = 'POD EMPTY';
            slot0NameRef.current.style.color = '#61666f';
            slot0Ref.current.style.borderColor = 'rgba(255,255,255,0.14)';
            slot0Ref.current.style.opacity = '0.65';
          }
          if (slot0KeyRef.current) {
            slot0KeyRef.current.textContent = podId && p.podCharge <= 0 && !locked ? keyPod : '';
          }
        }
      }

      if (slot1Ref.current && slot1IconRef.current) {
        const pod1 = p.slots[1];
        if (!race.cfg.pods || p.capacity < 2 || !pod1) {
          slot1Ref.current.style.display = 'none';
        } else {
          slot1Ref.current.style.display = 'grid';
          const def1 = podById(pod1);
          const nextHtml = icon(def1.id);
          if (slot1IconRef.current.innerHTML !== nextHtml) slot1IconRef.current.innerHTML = nextHtml;
          slot1IconRef.current.style.color = '#' + def1.color.toString(16).padStart(6, '0');
        }
      }

      // Mode Banner (Elimination / Chrono / Boss)
      if (modeBannerRef.current) {
        if (race.cfg.format === 'elimination' && race.phase === 'racing') {
          modeBannerRef.current.innerHTML = `<span class="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-[#0d0e10]/90 border border-[#ff2b3d]/60 font-head uppercase text-xs tracking-wider text-white">${icon('elimination')} ELIMINATION <b class="font-hudnum text-[#ff2b3d] text-sm">${Math.ceil(race.eliminationIn)}s</b></span>`;
        } else if (race.cfg.format === 'chrono') {
          const low = race.chronoLeft < 5;
          modeBannerRef.current.innerHTML = `<span class="inline-flex items-center gap-2 px-3.5 py-1 rounded-md bg-[#0d0e10]/90 border ${
            low ? 'border-[#ff2b3d] text-[#ff2b3d] animate-pulse' : 'border-white/30 text-white'
          } font-hudnum text-base font-bold">${icon('chrono')} ${race.chronoLeft.toFixed(1)}s</span>`;
        } else if (race.cfg.format === 'boss') {
          const boss = race.karts.find((k) => !k.isPlayer);
          if (boss) {
            modeBannerRef.current.innerHTML = `<span class="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-[#0d0e10]/90 border border-[#ff2b3d]/50 font-head uppercase text-xs tracking-wider text-white">${icon('boss')} VS <b class="text-[#ff2b3d]">${boss.driver.name}</b></span>`;
          }
        } else {
          modeBannerRef.current.innerHTML = '';
        }
      }

      // Incoming Warning Banner
      if (warnBannerRef.current) {
        const samy = race.karts.find((k) => k.driver.ultimate === 'time-stop' && !k.isPlayer);
        const incoming = race.entities.some(
          (e) => !e.dead && e.target === p && ['seeker', 'hackdrone'].includes(e.kind),
        );
        const nextWarn =
          samy && samy.ultWindup > 0
            ? `${icon('chrono')} TIME STOP IMMINENT — SHIELD NOW`
            : incoming
              ? `${icon('warning')} MISSILE LOCK DETECTED`
              : '';
        if (warnBannerRef.current.innerHTML !== nextWarn) {
          warnBannerRef.current.innerHTML = nextWarn;
        }
      }

      // Speedometer, Gear, & 12-LED RPM Shift Bar
      const kmh = Math.max(0, Math.round(p.speed * 3.6 * 1.18));
      if (speedValRef.current) speedValRef.current.textContent = `${kmh}`;
      const gearNum = Math.min(6, Math.max(1, Math.ceil(kmh / 38)));
      if (gearValRef.current) {
        const gear = p.speed < -0.5 ? 'R' : kmh < 4 ? 'N' : `${gearNum}`;
        gearValRef.current.textContent = gear;
      }

      // Calculate RPM within current gear for shift LEDs
      const gearMin = (gearNum - 1) * 38;
      const gearSpan = 38;
      const rpmFrac = kmh < 4 ? 0.08 : gearNum === 6 ? Math.min(1, (kmh - 170) / 60) : Math.max(0.18, Math.min(1, (kmh - gearMin) / gearSpan));
      if (rpmBarRef.current) {
        const children = rpmBarRef.current.children;
        const activeLeds = Math.round(rpmFrac * children.length);
        for (let i = 0; i < children.length; i++) {
          const el = children[i] as HTMLElement;
          if (i < activeLeds) {
            el.style.opacity = '1';
            el.style.background = i >= 9 ? '#ff2b3d' : '#f4f5f7';
          } else {
            el.style.opacity = '0.16';
            el.style.background = '#a2a7af';
          }
        }
      }

      if (driftLabelRef.current) {
        driftLabelRef.current.textContent =
          p.boostTime > 0
            ? 'BOOST'
            : p.drifting
              ? `DRIFT ${Math.max(1, p.driftLevel)}`
              : p.onRoad
                ? 'GRIP'
                : 'OFF-TRACK';
        driftLabelRef.current.style.color =
          p.boostTime > 0
            ? '#ff2b3d'
            : p.drifting
              ? '#f4f5f7'
              : p.onRoad
                ? '#f4f5f7'
                : '#ff2b3d';
      }

      // 3-Cell Segmented Nitro Bar
      const nFrac = Math.max(0, Math.min(1, p.nitro));
      const cells = [nitroCell0Ref.current, nitroCell1Ref.current, nitroCell2Ref.current];
      for (let c = 0; c < 3; c++) {
        const cell = cells[c];
        if (!cell) continue;
        const fill = Math.max(0, Math.min(1, (nFrac - c / 3) * 3));
        cell.style.width = `${(fill * 100).toFixed(0)}%`;
        cell.style.background = fill >= 0.99 ? '#f4f5f7' : '#a2a7af';
      }
      if (nitroKeyRef.current) {
        nitroKeyRef.current.textContent = `${Math.floor(nFrac * 3 + 0.01)}/3 ${keyNitro}`;
      }

      // Ultimate Bar
      const lapNow = Math.max(1, p.lapOf(L));
      const usedThisLap = p.ultLapUsed === lapNow;
      const ultPct = usedThisLap ? 0 : Math.floor(p.ult * 100);
      const ultReady = p.ult >= 1 && !usedThisLap && !p.finished;
      if (ultFillRef.current) {
        const w = p.ultTime > 0 ? (p.ultTime / 5) * 100 : ultPct;
        ultFillRef.current.style.width = `${Math.max(0, Math.min(100, w))}%`;
        ultFillRef.current.style.background = ultReady || p.ultTime > 0 ? '#ff2b3d' : '#61666f';
      }
      if (ultSubRef.current) {
        ultSubRef.current.textContent =
          p.ultTime > 0
            ? `ACTIVE ${p.ultTime.toFixed(1)}S`
            : usedThisLap
              ? 'NEXT LAP'
              : ultReady
                ? `READY [${keyUlt}]`
                : `${ultPct}%`;
        ultSubRef.current.style.color = ultReady || p.ultTime > 0 ? '#ff2b3d' : '#a2a7af';
      }

      // Armor Bar with Trailing Ghost Bar
      const armorPct = Math.max(0, Math.min(100, Math.round(100 - p.damage)));
      if (armorPct < armorGhostPct.current) {
        armorGhostPct.current = Math.max(armorPct, armorGhostPct.current - dt * 35);
      } else {
        armorGhostPct.current = armorPct;
      }
      if (armorFillRef.current) armorFillRef.current.style.width = `${armorPct}%`;
      if (armorGhostRef.current) armorGhostRef.current.style.width = `${armorGhostPct.current}%`;
      if (armorPctRef.current) armorPctRef.current.textContent = `${armorPct}%`;

      // Callout Messages & Countdown
      const ev = engine.hudEvents;
      if (msgRef.current) {
        if (ev.message && performance.now() - ev.message.at < 1500) {
          if (lastMsgAt.current !== ev.message.at) {
            lastMsgAt.current = ev.message.at;
            msgRef.current.textContent = ev.message.text;
            msgRef.current.style.color = ev.message.color ?? '#ffffff';
            msgRef.current.classList.remove('hidden');
          }
        } else {
          msgRef.current.classList.add('hidden');
        }
      }

      if (countRef.current) {
        if (ev.countdown !== null && performance.now() - ev.countdownAt < 850) {
          if (lastCountAt.current !== ev.countdownAt) {
            lastCountAt.current = ev.countdownAt;
            countRef.current.textContent = ev.countdown > 0 ? `${ev.countdown}` : 'GO!';
            countRef.current.style.color = ev.countdown > 0 ? '#ffffff' : '#ff2b3d';
            countRef.current.classList.remove('hidden');
          }
        } else {
          countRef.current.classList.add('hidden');
        }
      }

      if (toastsRef.current) {
        const ids = ev.toasts.map((toast) => toast.id).join(',');
        if (ids !== lastToastIds.current) {
          lastToastIds.current = ids;
          toastsRef.current.innerHTML = ev.toasts
            .map(
              (toast) =>
                `<div class="px-2.5 py-1 rounded-md bg-[#0d0e10]/90 border-l-2 border-[#ff2b3d] text-[11px] font-hudnum font-bold tracking-wider uppercase text-white shadow-md">${toast.text}</div>`,
            )
            .join('');
        }
      }

      // Tactical Radar Minimap
      const canvas = mapCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const pts = t.points;
          if (!mapBounds || boundTrackId !== t.def.id) {
            boundTrackId = t.def.id;
            let minX = Infinity,
              maxX = -Infinity,
              minZ = Infinity,
              maxZ = -Infinity;
            for (const pt of pts) {
              if (pt.x < minX) minX = pt.x;
              if (pt.x > maxX) maxX = pt.x;
              if (pt.z < minZ) minZ = pt.z;
              if (pt.z > maxZ) maxZ = pt.z;
            }
            const pad = 18;
            const span = Math.max(maxX - minX, maxZ - minZ) || 1;
            const s = (canvas.width - pad * 2) / span;
            const ox = (canvas.width - (maxX - minX) * s) * 0.5;
            const oz = (canvas.height - (maxZ - minZ) * s) * 0.5;
            mapBounds = { minX, minZ, s, ox, oz };
          }

          const { minX, minZ, s, ox, oz } = mapBounds;
          const mx = (x: number) => ox + (x - minX) * s;
          const mz = (z: number) => oz + (z - minZ) * s;

          ctx.clearRect(0, 0, canvas.width, canvas.height);

          // Outer track casing
          ctx.strokeStyle = 'rgba(244, 245, 247, 0.28)';
          ctx.lineWidth = 7;
          ctx.lineJoin = 'round';
          ctx.beginPath();
          pts.forEach((pt, i) => {
            if (i === 0) ctx.moveTo(mx(pt.x), mz(pt.z));
            else ctx.lineTo(mx(pt.x), mz(pt.z));
          });
          if (race.track.closed) ctx.closePath();
          ctx.stroke();

          // Inner asphalt ribbon
          ctx.strokeStyle = 'rgba(10, 10, 12, 0.95)';
          ctx.lineWidth = 4;
          ctx.stroke();

          // Start/Finish marker
          if (pts[0]) {
            ctx.fillStyle = '#f4f5f7';
            ctx.beginPath();
            ctx.arc(mx(pts[0].x), mz(pts[0].z), 4, 0, Math.PI * 2);
            ctx.fill();
          }

          // Rival dots
          for (const k of race.active) {
            if (k.isPlayer || k.has('cloak')) continue;
            ctx.fillStyle = '#' + k.driver.colors.paint.toString(16).padStart(6, '0');
            ctx.beginPath();
            ctx.arc(mx(k.pos.x), mz(k.pos.z), 3.2, 0, Math.PI * 2);
            ctx.fill();
          }

          // Player directional arrow
          const px = mx(p.pos.x);
          const pz = mz(p.pos.z);
          ctx.save();
          ctx.translate(px, pz);
          ctx.rotate(Math.atan2(Math.sin(p.heading), Math.cos(p.heading)));
          ctx.fillStyle = '#ff2b3d';
          ctx.strokeStyle = '#050506';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(0, -6);
          ctx.lineTo(4.5, 4.5);
          ctx.lineTo(0, 2);
          ctx.lineTo(-4.5, 4.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    });

    return () => {
      unsubState();
      unsubFrame();
    };
  }, [engine]);

  const race = engine.race;
  const drone = engine.droneIntro;

  // Pre-race Drone Broadcast Card
  if (drone && engine.mode === 'race') {
    return (
      <div className="fixed inset-0 pointer-events-none z-20">
        <div
          id="intro-card"
          className="fixed left-10 bottom-[calc(8vh+28px)] rz-hud-panel border-t-2 border-t-[#ff2b3d] px-6 py-4 flex flex-col gap-1 max-w-lg"
        >
          <div className="flex items-center gap-2 text-xs font-bold tracking-[0.24em] text-[#a2a7af] uppercase">
            <CountryFlag code={drone.flag} className="w-5 h-3.5" />
            <span>
              {drone.country} · {drone.city}
            </span>
          </div>
          <h2 className="font-head font-black text-4xl sm:text-5xl uppercase tracking-tight text-white leading-none">
            {drone.trackName}
          </h2>
          <div className="font-hudnum text-xs font-semibold tracking-[0.16em] uppercase text-neutral-300 mt-1">
            RASERZ STREET SERIES · {drone.laps} LAPS{drone.reverse ? ' · REVERSE CIRCUIT' : ''}
          </div>
        </div>
        <button
          type="button"
          onClick={() => engine.endDrone()}
          className="pointer-events-auto fixed right-10 bottom-[calc(8vh+28px)] rz-hud-panel hover:border-white px-4 py-2.5 font-hudnum text-xs font-bold tracking-[0.18em] uppercase text-white transition cursor-pointer"
        >
          Skip  ·  Space
        </button>
      </div>
    );
  }

  if (!race) return null;
  const driver = race.player.driver;

  return (
    <div id="hud" className="fixed inset-0 pointer-events-none z-10 select-none">
      {/* Top-Left Cluster: F1 Broadcast Timing Header + Live Gap Tower */}
      <div className="absolute left-4 top-3.5 flex flex-col gap-1.5">
        <div className="rz-hud-panel px-3.5 py-2 border-t-2 border-t-[#ff2b3d] flex items-center gap-4 shadow-xl">
          {/* Position */}
          <div className="flex items-baseline">
            <span className="text-[10px] font-hudnum font-bold text-[#a2a7af] mr-1">P</span>
            <span ref={posValRef} className="font-head font-black text-3xl sm:text-4xl text-white leading-none tabular-nums">
              1
            </span>
            <sup ref={posSupRef} className="text-[10px] font-bold text-[#a2a7af] ml-0.5 -top-2.5">
              ST
            </sup>
            <span ref={posTotRef} className="text-sm font-hudnum font-bold text-neutral-400 ml-1 tabular-nums">
              /12
            </span>
          </div>

          <div className="w-px h-7 bg-white/15" />

          {/* Lap */}
          <div>
            <div ref={lapLabelRef} className="text-[9px] font-bold tracking-[0.2em] text-neutral-400 uppercase leading-none">LAP</div>
            <div className="font-head font-extrabold leading-none mt-0.5 flex items-baseline">
              <span ref={lapValRef} className="text-2xl text-white tabular-nums">
                1
              </span>
              <span ref={lapTotRef} className="text-sm font-hudnum font-bold text-neutral-400 ml-0.5 tabular-nums">
                /{race.cfg.laps}
              </span>
            </div>
          </div>

          <div className="w-px h-7 bg-white/15" />

          {/* Race Clock */}
          <div>
            <div className="text-[9px] font-bold tracking-[0.2em] text-neutral-400 uppercase leading-none">TIME</div>
            <div ref={timeRef} className="font-hudnum text-sm font-bold text-white tabular-nums mt-0.5">
              0:00.00
            </div>
          </div>
        </div>

        {/* Live 6-Driver Gap Standings Tower */}
        <div ref={boardRef} className="hidden sm:flex flex-col gap-1 w-44" />

        {/* Toasts */}
        <div ref={toastsRef} className="flex flex-col gap-1 mt-0.5" />
      </div>

      {/* Top-Center Cluster: Real Street Sector Bar + Rally/GT Pace-Notes + Compact Pod Reticle */}
      <div className="absolute left-1/2 top-3.5 -translate-x-1/2 flex flex-col items-center gap-1.5">
        {/* Street Sector & Lap Progress Pill */}
        <div className="rz-hud-panel px-4 py-1.5 min-w-[230px] sm:min-w-[280px] flex flex-col gap-1 border border-white/15">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[9px] font-hudnum font-bold tracking-[0.2em] text-[#a2a7af] uppercase">
              {race.track.def.city}
            </span>
            <span
              ref={sectorNameRef}
              className="font-head font-bold text-xs tracking-[0.14em] text-white uppercase truncate max-w-[180px]"
            >
              S1 · MAIN STRAIGHT
            </span>
          </div>
          <div className="w-full h-1 bg-neutral-900 overflow-hidden">
            <div ref={lapProgressRef} className="h-full bg-[#f4f5f7] transition-all duration-75" style={{ width: '0%' }} />
          </div>
        </div>

        {/* Dynamic Corner Pace-Note Banner */}
        <div ref={paceNoteRef} className="min-h-[26px] flex items-center justify-center" />

        {/* Compact Tactical Weapon Pod Bar */}
        <div className="flex items-center gap-2">
          <div
            ref={slot0Ref}
            className="px-3 py-1 bg-black/95 border border-white/20 flex items-center gap-2 shadow-lg transition-all"
          >
            <span ref={slot0IconRef} className="w-5 h-5 grid place-items-center [&_.ic]:w-full [&_.ic]:h-full empty:hidden" />
            <span ref={slot0NameRef} className="font-hudnum text-[10px] font-bold tracking-[0.16em] uppercase text-neutral-400">
              POD EMPTY
            </span>
            <b
              ref={slot0KeyRef}
              className="px-1.5 py-0.5 bg-white text-black font-hudnum text-[9px] font-extrabold leading-none empty:hidden"
            />
          </div>

          <div
            ref={slot1Ref}
            className="w-7 h-7 bg-black/95 border border-white/20 grid place-items-center overflow-hidden shadow-md"
          >
            <span ref={slot1IconRef} className="w-4 h-4 grid place-items-center [&_.ic]:w-full [&_.ic]:h-full" />
          </div>
        </div>

        <div ref={modeBannerRef} />
      </div>

      {/* Top-Right Cluster: Minimal Utility Controls (Console Status, Camera, Audio, Pause) */}
      <div className="absolute right-4 top-3.5 flex items-center gap-1.5 pointer-events-auto">
        {(engine.input.padConnected || engine.input.mode === 'gamepad') && (
          <div className="rz-hud-panel px-2.5 h-8 hidden md:flex items-center gap-1.5 text-[10px] font-hudnum font-bold text-white border border-white/20">
            <span className="w-1.5 h-1.5 bg-[#f4f5f7] animate-pulse" />
            <span>{engine.input.padBrand === 'ps' ? 'PS controller' : engine.input.padBrand === 'switch' ? 'Switch Pro' : 'Xbox'}</span>
          </div>
        )}
        <button
          type="button"
          tabIndex={-1}
          title="Cycle Camera View [C / R3]"
          onClick={(e) => {
            e.currentTarget.blur();
            engine.cycleCameraMode();
          }}
          className="rz-hud-panel hover:border-white px-2.5 h-8 flex items-center gap-1.5 text-[11px] font-hudnum font-bold text-white cursor-pointer transition"
        >
          <span className="text-[#a2a7af]">[{engine.input.mode === 'gamepad' ? 'R3' : 'C'}]</span>
          <span className="uppercase">{engine.camMode}</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          title="Toggle Audio [M]"
          onClick={(e) => {
            e.currentTarget.blur();
            engine.setMuted(!engine.profile.settings.muted);
          }}
          className="rz-hud-panel hover:border-white w-8 h-8 grid place-items-center text-white cursor-pointer transition"
        >
          <GameIcon name={engine.profile.settings.muted ? 'volOff' : 'volOn'} className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          tabIndex={-1}
          title="Pause Race [P / ESC / START]"
          onClick={(e) => {
            e.currentTarget.blur();
            engine.pause();
          }}
          className="rz-hud-panel hover:border-white w-8 h-8 grid place-items-center text-white cursor-pointer transition"
        >
          <GameIcon name="pause" className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Center Viewport Warnings, Callouts & Countdown */}
      <div
        ref={warnBannerRef}
        className="absolute left-1/2 top-[22%] -translate-x-1/2 flex items-center gap-2 px-4 py-1.5 bg-[#ff2b3d] border border-white text-white font-head font-extrabold text-base uppercase tracking-wider shadow-xl empty:hidden animate-pulse"
      />
      <div
        ref={msgRef}
        className="hidden absolute left-1/2 top-[30%] -translate-x-1/2 -translate-y-1/2 font-head font-extrabold text-3xl sm:text-5xl uppercase tracking-wider whitespace-nowrap drop-shadow-[0_4px_16px_rgba(0,0,0,0.95)]"
      />
      <div
        ref={countRef}
        className="hidden absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 font-head font-extrabold text-8xl sm:text-9xl text-white drop-shadow-[0_8px_32px_rgba(0,0,0,0.95)]"
      />

      {/* Bottom-Left Tactical GPS Circuit Radar */}
      <div className="absolute left-4 bottom-4 rz-hud-panel p-1.5 hidden sm:block border border-white/15">
        <canvas ref={mapCanvasRef} width={148} height={148} className="w-[136px] h-[136px] block" />
      </div>

      {/* Bottom-Right Unified GT / Forza Digital Telemetry Cluster */}
      <div className="absolute right-4 bottom-4 w-60 sm:w-64 rz-hud-panel p-3 border-t-2 border-t-[#ff2b3d] shadow-2xl flex flex-col gap-2">
        {/* 12-LED RPM Shift Strip */}
        <div ref={rpmBarRef} className="grid grid-cols-12 gap-1 h-1.5">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div key={idx} className="bg-neutral-500 opacity-20 transition-opacity duration-75" />
          ))}
        </div>

        {/* Digital Speed + Gear Indicator Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-1.5">
            <span
              ref={speedValRef}
              className="font-hudnum font-extrabold text-4xl sm:text-5xl text-white leading-none tabular-nums tracking-tight"
            >
              0
            </span>
            <div className="flex flex-col">
              <span className="font-hudnum text-[10px] font-bold tracking-[0.2em] text-[#a2a7af] leading-none">
                KM/H
              </span>
              <span
                ref={driftLabelRef}
                className="font-hudnum text-[9px] font-bold tracking-[0.14em] text-white uppercase mt-1"
              >
                GRIP OPTIMAL
              </span>
            </div>
          </div>

          {/* Gear Box */}
          <div className="w-11 h-11 bg-black border border-white/25 flex flex-col items-center justify-center shrink-0">
            <span className="text-[8px] font-hudnum font-bold tracking-[0.18em] text-neutral-400 leading-none">
              GEAR
            </span>
            <span ref={gearValRef} className="font-hudnum font-extrabold text-xl text-[#a2a7af] leading-tight">
              1
            </span>
          </div>
        </div>

        {/* 3-Cell Segmented Nitro Bar */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[9px] font-hudnum font-bold tracking-[0.16em] uppercase">
            <span className="text-[#a2a7af] flex items-center gap-1">
              <GameIcon name="flame" className="w-3 h-3" /> NITRO
            </span>
            <span ref={nitroKeyRef} className="text-neutral-300">
              1/3 SHIFT
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1 h-2">
            <div className="bg-neutral-950 overflow-hidden border border-white/15">
              <div ref={nitroCell0Ref} className="h-full bg-[#f4f5f7]" style={{ width: '100%' }} />
            </div>
            <div className="bg-neutral-950 overflow-hidden border border-white/15">
              <div ref={nitroCell1Ref} className="h-full bg-[#f4f5f7]" style={{ width: '0%' }} />
            </div>
            <div className="bg-neutral-950 overflow-hidden border border-white/15">
              <div ref={nitroCell2Ref} className="h-full bg-[#f4f5f7]" style={{ width: '0%' }} />
            </div>
          </div>
        </div>

        {/* Driver Signature Ultimate Bar */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[9px] font-hudnum font-bold tracking-[0.16em] uppercase">
            <span className="text-white truncate max-w-[130px]">{driver.ultimateName}</span>
            <span ref={ultSubRef} className="text-[#a2a7af]">
              0%
            </span>
          </div>
          <div className="w-full h-1.5 bg-neutral-950 overflow-hidden border border-white/15">
            <div ref={ultFillRef} className="h-full bg-[#f4f5f7] transition-all duration-75" style={{ width: '0%' }} />
          </div>
        </div>

        {/* Chassis Armor Integrity Bar */}
        <div className="flex items-center gap-2 pt-0.5 border-t border-white/10">
          <GameIcon name="shield" className="w-3.5 h-3.5 text-white shrink-0" />
          <div className="relative flex-1 h-1.5 bg-neutral-950 overflow-hidden">
            <div
              ref={armorGhostRef}
              className="absolute inset-y-0 left-0 bg-[#ff2b3d]/75 transition-all duration-150"
              style={{ width: '100%' }}
            />
            <div ref={armorFillRef} className="relative h-full bg-[#f4f5f7]" style={{ width: '100%' }} />
          </div>
          <span ref={armorPctRef} className="font-hudnum text-[9px] font-bold text-neutral-300 w-7 text-right tabular-nums">
            100%
          </span>
        </div>
      </div>
    </div>
  );
};
