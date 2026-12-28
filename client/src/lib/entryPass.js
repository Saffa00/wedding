/**
 * Renders a high-resolution (1080x1520) Digital Family Entry Pass PNG
 * using the exact backend-generated QR code image.
 */
export async function renderFamilyEntryPass({ familyName, qrDataUrl }) {
  const W = 1080;
  const H = 1520;

  if (document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }

  const qrImg = await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load QR code image."));
    img.src = qrDataUrl;
  });

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  const EMERALD_DARK = "#073628";
  const EMERALD = "#0B4D3A";
  const GOLD = "#C9A961";
  const GOLD_LIGHT = "#E6D29E";
  const IVORY = "#FBF8F1";

  // 1. Emerald gradient background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, EMERALD);
  bg.addColorStop(0.55, EMERALD_DARK);
  bg.addColorStop(1, "#05261C");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle corner radial glow
  const glow = ctx.createRadialGradient(W / 2, 260, 40, W / 2, 260, 620);
  glow.addColorStop(0, "rgba(201, 169, 97, 0.14)");
  glow.addColorStop(1, "rgba(201, 169, 97, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 2. Outer & inner champagne gold border frames
  const roundRect = (x, y, w, h, r) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  };

  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 4;
  roundRect(36, 36, W - 72, H - 72, 42);
  ctx.stroke();

  ctx.strokeStyle = "rgba(201, 169, 97, 0.45)";
  ctx.lineWidth = 2;
  roundRect(54, 54, W - 108, H - 108, 32);
  ctx.stroke();

  // 3. Top branding: BERCHELLE
  ctx.textAlign = "center";
  ctx.fillStyle = GOLD_LIGHT;
  ctx.font = "600 62px 'Cormorant Garamond', Georgia, serif";
  ctx.fillText("B E R C H E L L E", W / 2, 148);

  // Subtitle
  ctx.fillStyle = "rgba(251, 248, 241, 0.88)";
  ctx.font = "500 28px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText("Wedding Reception – Celebrating Bernard & Michelle", W / 2, 198);

  // Gold divider with diamond
  ctx.strokeStyle = "rgba(201, 169, 97, 0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(210, 238);
  ctx.lineTo(W / 2 - 26, 238);
  ctx.moveTo(W / 2 + 26, 238);
  ctx.lineTo(W - 210, 238);
  ctx.stroke();

  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(W / 2, 226);
  ctx.lineTo(W / 2 + 12, 238);
  ctx.lineTo(W / 2, 250);
  ctx.lineTo(W / 2 - 12, 238);
  ctx.closePath();
  ctx.fill();

  // 4. FAMILY ENTRY PASS pill
  const pillW = 340;
  const pillH = 48;
  ctx.fillStyle = "rgba(201, 169, 97, 0.16)";
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  roundRect((W - pillW) / 2, 276, pillW, pillH, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = GOLD_LIGHT;
  ctx.font = "700 22px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText("FAMILY ENTRY PASS", W / 2, 308);

  // 5. Prominent Family Name (auto-fit)
  const displayFamily = String(familyName || "FAMILY").trim().toUpperCase();
  let famFontSize = 68;
  ctx.font = `700 ${famFontSize}px 'Cormorant Garamond', Georgia, serif`;
  while (ctx.measureText(displayFamily).width > W - 180 && famFontSize > 40) {
    famFontSize -= 4;
    ctx.font = `700 ${famFontSize}px 'Cormorant Garamond', Georgia, serif`;
  }
  ctx.fillStyle = IVORY;
  ctx.fillText(displayFamily, W / 2, 408);

  // ONE QR CODE – ENTIRE FAMILY
  ctx.fillStyle = GOLD;
  ctx.font = "700 24px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText("ONE QR CODE – ENTIRE FAMILY", W / 2, 456);

  // 6. Clean white QR card with generous quiet zone
  const cardSize = 560;
  const cardX = (W - cardSize) / 2;
  const cardY = 496;

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = "#FFFFFF";
  roundRect(cardX, cardY, cardSize, cardSize, 36);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 4;
  roundRect(cardX, cardY, cardSize, cardSize, 36);
  ctx.stroke();

  // Draw backend QR code centered with 48px white quiet zone
  const qrPad = 44;
  const qrSize = cardSize - qrPad * 2;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrImg, cardX + qrPad, cardY + qrPad, qrSize, qrSize);
  ctx.imageSmoothingEnabled = true;

  // 7. Event Details Card
  const infoX = 110;
  const infoY = 1106;
  const infoW = W - 220;
  const infoH = 228;

  ctx.fillStyle = "rgba(251, 248, 241, 0.08)";
  ctx.strokeStyle = "rgba(201, 169, 97, 0.45)";
  ctx.lineWidth = 2;
  roundRect(infoX, infoY, infoW, infoH, 28);
  ctx.fill();
  ctx.stroke();

  // Date & Time row
  ctx.fillStyle = GOLD_LIGHT;
  ctx.font = "600 20px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText("DATE & TIME", W / 2, infoY + 46);

  ctx.fillStyle = IVORY;
  ctx.font = "600 32px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText("31 December 2026  •  6:00 PM", W / 2, infoY + 90);

  // Subtle horizontal separator
  ctx.strokeStyle = "rgba(201, 169, 97, 0.25)";
  ctx.beginPath();
  ctx.moveTo(infoX + 60, infoY + 116);
  ctx.lineTo(infoX + infoW - 60, infoY + 116);
  ctx.stroke();

  // Venue
  ctx.fillStyle = GOLD_LIGHT;
  ctx.font = "600 20px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText("VENUE", W / 2, infoY + 154);

  ctx.fillStyle = IVORY;
  ctx.font = "600 32px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText("Sussex Village, Ocean View", W / 2, infoY + 198);

  // 8. Footer instruction
  ctx.fillStyle = "rgba(251, 248, 241, 0.9)";
  ctx.font = "500 25px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText("Please present this QR code at the reception entrance.", W / 2, 1404);

  return canvas.toDataURL("image/png");
}
