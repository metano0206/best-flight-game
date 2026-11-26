// aircraft.js — the aeroplane itself, drawn in screen space from a
// chase camera: a cream-and-teal propeller tourer with lit wingtip
// lights, a glass canopy and a blurred spinning prop. It banks and
// pitches with the flight model, and shudders in turbulence.

// Draw the plane centred at (cx, cy). `time` drives the prop blur and
// the beacon; in screenshot scenes it is a fixed value, so the render
// is deterministic.
export function drawAircraft(ctx, cx, cy, plane, time) {
  // Turbulence: a quick small shudder riding on a slow, gentle drift,
  // so the airframe feels pushed around rather than vibrated in place.
  const shakeX =
    plane.shake > 0.05 ? Math.sin(time * 47) * 4.2 * plane.shake + Math.sin(time * 1.7) * 2.6 * plane.shake : 0;
  const shakeY =
    plane.shake > 0.05 ? Math.cos(time * 39) * 3.0 * plane.shake + Math.cos(time * 1.3) * 2.0 * plane.shake : 0;
  ctx.save();
  ctx.translate(cx + shakeX, cy + shakeY + plane.pitch * 130);
  ctx.rotate(plane.bank * 0.82);
  const s = 1.02; // overall scale of the airframe on screen
  ctx.scale(s, s);

  drawMainWing(ctx);
  drawTailplane(ctx);
  drawFuselage(ctx, time);
  drawExhaust(ctx, plane, time);
  drawCanopy(ctx);
  drawPropeller(ctx, time);
  drawGear(ctx);
  drawLights(ctx, time);
  ctx.restore();
}

// The broad main wing, slight dihedral, teal tips.
function drawMainWing(ctx) {
  const grad = ctx.createLinearGradient(-150, 0, 150, 0);
  grad.addColorStop(0, '#177e7a');
  grad.addColorStop(0.18, '#f2ead6');
  grad.addColorStop(0.5, '#faf5e4');
  grad.addColorStop(0.82, '#f2ead6');
  grad.addColorStop(1, '#177e7a');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-152, 26); // left tip, swept a touch forward
  ctx.lineTo(-30, 6);
  ctx.lineTo(30, 6);
  ctx.lineTo(152, 26);
  ctx.lineTo(146, 44);
  ctx.lineTo(28, 30);
  ctx.lineTo(-28, 30);
  ctx.lineTo(-146, 44);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,50,30,0.35)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // A bright leading edge so the wing's line catches the sun and the
  // aeroplane reads before any of its smaller effects do.
  ctx.strokeStyle = 'rgba(255,252,238,0.6)';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(-152, 26);
  ctx.lineTo(-30, 6);
  ctx.lineTo(30, 6);
  ctx.lineTo(152, 26);
  ctx.stroke();
  // Aileron hinge lines.
  ctx.strokeStyle = 'rgba(60,50,30,0.25)';
  ctx.beginPath();
  ctx.moveTo(-138, 33);
  ctx.lineTo(-60, 22);
  ctx.moveTo(60, 22);
  ctx.lineTo(138, 33);
  ctx.stroke();
}

// Tailplane and fin, behind the wing from the chase camera.
function drawTailplane(ctx) {
  ctx.fillStyle = '#efe7d0';
  ctx.beginPath();
  ctx.moveTo(-64, 74);
  ctx.lineTo(-10, 62);
  ctx.lineTo(10, 62);
  ctx.lineTo(64, 74);
  ctx.lineTo(58, 86);
  ctx.lineTo(-58, 86);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,50,30,0.3)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // Fin with the teal flash.
  ctx.fillStyle = '#177e7a';
  ctx.beginPath();
  ctx.moveTo(-5, 66);
  ctx.lineTo(0, 30);
  ctx.lineTo(5, 66);
  ctx.closePath();
  ctx.fill();
}

// Fuselage: from the tail cone (near the camera, low) to the nose
// (far, high). Cream with a teal cheatline.
function drawFuselage(ctx, time) {
  const body = ctx.createLinearGradient(0, 88, 0, -58);
  body.addColorStop(0, '#d9cfb2');
  body.addColorStop(0.45, '#f7f1dc');
  body.addColorStop(1, '#fffaf0');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-13, 88); // tail base
  ctx.quadraticCurveTo(-17, 30, -13, -6);
  ctx.quadraticCurveTo(-10, -42, 0, -52); // nose top
  ctx.quadraticCurveTo(10, -42, 13, -6);
  ctx.quadraticCurveTo(17, 30, 13, 88);
  ctx.quadraticCurveTo(0, 96, -13, 88);
  ctx.closePath();
  ctx.fill();
  // Form shading: a cool wash down the shadow side, then a pale rim
  // of skylight along that same edge, so the cream body separates
  // from bright sky and dark weather alike.
  const shade = ctx.createLinearGradient(-14, 0, 16, 0);
  shade.addColorStop(0, 'rgba(70,90,120,0)');
  shade.addColorStop(0.72, 'rgba(70,90,120,0.05)');
  shade.addColorStop(1, 'rgba(70,90,120,0.20)');
  ctx.fillStyle = shade;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,250,230,0.4)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(168,208,248,0.55)';
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(10.5, -40);
  ctx.quadraticCurveTo(16.5, 20, 12.5, 84);
  ctx.stroke();
  // Cheatline stripe.
  ctx.fillStyle = 'rgba(23,126,122,0.85)';
  ctx.beginPath();
  ctx.moveTo(-14.5, 34);
  ctx.lineTo(14.5, 34);
  ctx.lineTo(13.5, 46);
  ctx.lineTo(-13.5, 46);
  ctx.closePath();
  ctx.fill();
  void time;
}

// The glasshouse: dark glossy canopy with a sky highlight, a broad
// specular sweep and a hard little sun glint near the crown.
function drawCanopy(ctx) {
  const glass = ctx.createLinearGradient(0, 8, 0, -34);
  glass.addColorStop(0, '#20303e');
  glass.addColorStop(0.6, '#3f6076');
  glass.addColorStop(1, '#9fc6dd');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(-10.5, 10);
  ctx.quadraticCurveTo(-11, -22, 0, -30);
  ctx.quadraticCurveTo(11, -22, 10.5, 10);
  ctx.quadraticCurveTo(0, 16, -10.5, 10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.ellipse(-3.5, -14, 2.6, 8, 0.25, 0, Math.PI * 2);
  ctx.fill();
  // Specular sweep across the crown, and the glint itself.
  ctx.fillStyle = 'rgba(235,248,255,0.5)';
  ctx.beginPath();
  ctx.ellipse(1.5, -24, 5.5, 2.2, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = '#eaf7ff';
  ctx.shadowBlur = 7;
  ctx.beginPath();
  ctx.arc(3.2, -25.5, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Propeller at the nose: a translucent blur disc and two blade streaks.
function drawPropeller(ctx, time) {
  const cy = -56;
  const r = 34;
  const grad = ctx.createRadialGradient(0, cy, 2, 0, cy, r);
  grad.addColorStop(0, 'rgba(40,40,40,0.28)');
  grad.addColorStop(0.8, 'rgba(40,40,40,0.13)');
  grad.addColorStop(1, 'rgba(40,40,40,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, cy, r, r * 0.92, 0, 0, Math.PI * 2);
  ctx.fill();
  const ang = time * 40;
  ctx.strokeStyle = 'rgba(30,30,30,0.4)';
  ctx.lineWidth = 3.4;
  for (const off of [0, Math.PI]) {
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(Math.cos(ang + off) * r * 0.94, cy + Math.sin(ang + off) * r * 0.86);
    ctx.stroke();
  }
  // A faint arc where the blade tips sweep, catching the light.
  ctx.strokeStyle = 'rgba(240,244,248,0.10)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, cy, r * 0.97, r * 0.9, 0, Math.PI * 1.15, Math.PI * 1.65);
  ctx.stroke();
  // Spinner.
  ctx.fillStyle = '#b3392f';
  ctx.beginPath();
  ctx.ellipse(0, cy, 6.5, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();
}

// Exhaust shimmer: faint heat puffs trailing from the cowling under
// the tail, denser the harder the engine works. Offsets ride on the
// clock, so a frozen screenshot still shows one fixed wisp pattern.
function drawExhaust(ctx, plane, time) {
  const strength = 0.25 + plane.throttle * 0.75;
  for (let i = 0; i < 3; i++) {
    const phase = (time * 2.4 + i * 0.37) % 1;
    const x = Math.sin(time * 9 + i * 2.4) * 3;
    const y = 66 + phase * 30;
    const r = 3 + phase * 7;
    ctx.fillStyle = `rgba(200,205,200,${0.08 * strength * (1 - phase)})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.8, r, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Fixed gear: two wheels tucked under the fuselage.
function drawGear(ctx) {
  ctx.strokeStyle = '#4a4438';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-9, 72);
  ctx.lineTo(-16, 88);
  ctx.moveTo(9, 72);
  ctx.lineTo(16, 88);
  ctx.stroke();
  ctx.fillStyle = '#22252a';
  for (const x of [-17, 17]) {
    ctx.beginPath();
    ctx.ellipse(x, 92, 6, 7.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Navigation lights: red port, green starboard, white tail beacon.
// Each lamp wears a small halo — kept modest, so the lamps accent the
// airframe instead of competing with it and the gates.
function drawLights(ctx, time) {
  const blink = Math.sin(time * 4.2) > 0.55;
  const dot = (x, y, color, r) => {
    const halo = ctx.createRadialGradient(x, y, 0.5, x, y, r * 2.4);
    halo.addColorStop(0, color + '44');
    halo.addColorStop(1, color + '00');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  };
  dot(-150, 34, '#ff4b3e', 3.2);
  dot(150, 34, '#39e75f', 3.2);
  if (blink) dot(0, 28, '#ffffff', 2.6);
}
