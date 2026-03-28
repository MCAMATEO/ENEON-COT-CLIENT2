const emailjs = require('@emailjs/nodejs');

// ═══════════════════════════════════════════
// CONSTANTES — NUNCA VISIBLES AL CLIENTE
// ═══════════════════════════════════════════
const C = {
  acrilico3mm:       9.25,
  acrilico10mm:      30.55,
  corteLaser3mm:     0.38,
  corteRouter10mm:   5.3405,
  cintaledCOB:       90,
  ledModulo:         2900,
  insumosFijos:      10000,
  factorImprevistos: 1.10,
};

const MOBBase = { '10':20000, '15-20':25000, '20-40':35000, '40-60':45000, '60-80':55000 };
const logPts  = { '10':1, '15-20':2, '20-40':5, '40-60':10, '60-80':20 };
const mDific  = { recta:6, curva:12, cursiva:20, isotipo:30 };
const mLuz    = { '10':0.5, '15-20':1, '20-40':1.5, '40-60':2, '60-80':2.5 };

// ═══════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════
function fCOP(v) {
  return '$ ' + Math.round(v).toLocaleString('es-CO');
}

function calcLog(tam, nl) {
  const pts = (logPts[tam] || 1) * nl;
  return pts <= 5 ? 25000 : pts <= 15 ? 50000 : pts <= 30 ? 75000 : 100000;
}

// ═══════════════════════════════════════════
// FÓRMULAS DE CÁLCULO
// ═══════════════════════════════════════════
function calcSolidlux({ area, perimetro, numLetras, tam, tipoAviso }) {
  const P_mm = perimetro * 10;
  const P_cm = perimetro;

  let mat = tipoAviso === 'A' ? area * (C.acrilico10mm + C.acrilico3mm)
          : tipoAviso === 'B' ? area * (C.acrilico10mm * 2)
          : area * (C.acrilico10mm * 2 + C.acrilico3mm);

  const luz = P_cm * C.cintaledCOB;

  let cc = tipoAviso === 'A' ? (P_mm * 2) * C.corteRouter10mm + P_mm * C.corteLaser3mm
         : tipoAviso === 'B' ? (P_mm * 2) * C.corteRouter10mm * 2
         : (P_mm * 2) * C.corteRouter10mm * 2 + P_mm * C.corteLaser3mm;

  const corte = Math.max(50000, cc);
  const MOB   = Math.max(100000, numLetras * (MOBBase[tam] || 25000));
  const ins   = numLetras * C.insumosFijos;
  const log   = calcLog(tam, numLetras);
  const pb    = ((mat + luz + corte + MOB + ins) * C.factorImprevistos) / 0.6;

  return { precioFinal: pb + log, precioBase: pb, mat, luz, corte, MOB, ins, log };
}

function calcBoldlux({ area, perimetro, numLetras, tam, dificultad }) {
  const P_mm = perimetro * 10;
  const P_cm = perimetro;

  const mat   = (area * C.acrilico3mm) * 2;
  const cant  = (P_cm * 6) * C.acrilico3mm * (mDific[dificultad] || 6);
  const luz   = P_cm * C.cintaledCOB * (mLuz[tam] || 1);
  const corte = Math.max(50000, (P_mm * 3) * C.corteLaser3mm);
  const MOB   = Math.max(100000, (numLetras * (MOBBase[tam] || 25000)) + (cant * 0.15));
  const ins   = numLetras * C.insumosFijos;
  const log   = calcLog(tam, numLetras);
  const pb    = ((mat + cant + luz + corte + MOB + ins) * C.factorImprevistos) / 0.6;

  return { precioFinal: pb + log, precioBase: pb, mat, cantonera: cant, luz, corte, MOB, ins, log };
}

function calc3DPrintlux(params) {
  const bold = calcBoldlux(params);
  const pb   = bold.precioBase * 0.83;
  return { ...bold, precioBase: pb, precioFinal: pb + bold.log };
}

function calcEasybox({ area, ancho, alto, perimetro }) {
  const P_cm = perimetro;
  const lm   = Math.max(ancho, alto);

  const est  = (P_cm * 244) + (area * 1.264) + 10084;
  const mods = (ancho > 100 && alto > 100) ? Math.ceil(P_cm / 15) * 4 : Math.ceil(lm / 15) * 2;
  const cLED = mods * C.ledModulo;
  const inst = cLED / 3;
  const tela = 792 + (70400 * (area / 10000)) + (9320 * (P_cm / 100));
  const MOB  = Math.max(150000, area * 20) + ((P_cm / 100) * 2500);
  const log  = lm <= 100 ? 25000 : lm <= 150 ? 50000 : lm <= 220 ? 75000 : 100000;
  const pb   = ((est + cLED + inst + tela + MOB) * C.factorImprevistos) / 0.7;

  return { precioFinal: pb + log, precioBase: pb, est, cLED, inst, tela, MOB, log, mods };
}

// ═══════════════════════════════════════════
// DISPATCHER
// ═══════════════════════════════════════════
function calcAll(body) {
  const { producto, ancho, alto, perimetro, numLetras, tam, tipoAviso, dificultad, perimetroEasy } = body;
  const area = ancho * alto;

  if (producto === 'solidlux')   return calcSolidlux({ area, perimetro, numLetras, tam, tipoAviso });
  if (producto === 'boldlux')    return calcBoldlux({ area, perimetro, numLetras, tam, dificultad });
  if (producto === '3dprintlux') return calc3DPrintlux({ area, perimetro, numLetras, tam, dificultad });
  if (producto === 'easybox')    return calcEasybox({ area, ancho, alto, perimetro: perimetroEasy });
  return null;
}

// ═══════════════════════════════════════════
// INTEGRACIONES (claves desde env vars)
// ═══════════════════════════════════════════
async function sendEmails(body, r, pLabel) {
  const serviceId  = process.env.EMAILJS_SERVICE_ID;
  const pubKey     = process.env.EMAILJS_PUBLIC_KEY;
  const privKey    = process.env.EMAILJS_PRIVATE_KEY;
  const tplCliente = process.env.EMAILJS_TPL_CLIENTE;
  const tplAdmin   = process.env.EMAILJS_TPL_ADMIN;

  if (!serviceId || !pubKey || !privKey) {
    console.warn('EmailJS env vars not configured — skipping emails');
    return;
  }

  const params = {
    nombre:   body.nombre,
    empresa:  body.empresa || '—',
    email:    body.email,
    telefono: body.telefono,
    proyecto: body.proyecto,
    producto: pLabel,
    ancho:    body.ancho,
    alto:     body.alto,
    precio:   fCOP(r.precioFinal),
  };

  await emailjs.send(serviceId, tplCliente, params, { publicKey: pubKey, privateKey: privKey });
  await emailjs.send(serviceId, tplAdmin, { ...params, desglose: JSON.stringify(r, null, 2) }, { publicKey: pubKey, privateKey: privKey });
}

async function sendWebhook(body, r, pLabel) {
  const webhookUrl = process.env.MAKE_WEBHOOK_URL;
  if (!webhookUrl) {
    console.warn('MAKE_WEBHOOK_URL not configured — skipping webhook');
    return;
  }

  await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      Fecha:       new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' }),
      Nombre:      body.nombre,
      Empresa:     body.empresa || '—',
      Email:       body.email,
      Telefono:    body.telefono,
      Proyecto:    body.proyecto,
      Producto:    pLabel,
      Ancho:       body.ancho,
      Alto:        body.alto,
      Perimetro:   body.perimetro || body.perimetroEasy || '—',
      Precio:      Math.round(r.precioFinal),
      Material:    r.mat       || 0,
      Cantonera:   r.cantonera || 0,
      Luz:         r.luz       || 0,
      Corte:       r.corte     || 0,
      MOB:         r.MOB       || 0,
      Insumos:     r.ins       || 0,
      Logistica:   r.log       || 0,
      PrecioBase:  r.precioBase|| 0,
      Estructura:  r.est       || 0,
      Tela:        r.tela      || 0,
      CostoLED:    r.cLED      || 0,
      Instalacion: r.inst      || 0,
      ModulosLED:  r.mods      || 0,
    }),
  });
}

// ═══════════════════════════════════════════
// HANDLER PRINCIPAL
// ═══════════════════════════════════════════
const pNames = {
  solidlux:   'SOLIDlux',
  boldlux:    'BOLDlux',
  '3dprintlux': '3DPRINTlux',
  easybox:    'EASYBOX',
};

exports.handler = async (event) => {
  // CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: {
        'Access-Control-Allow-Origin':  '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
      body: '',
    };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  try {
    const body = JSON.parse(event.body);
    const r = calcAll(body);

    if (!r) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ error: 'Datos insuficientes para calcular' }),
      };
    }

    const pLabel = pNames[body.producto] || body.producto;

    // Disparar integraciones en paralelo — no bloquean la respuesta
    // Solo si hay datos de contacto (cotización final, no live calc)
    if (body.nombre && body.email) {
      Promise.allSettled([
        sendEmails(body, r, pLabel).catch(e => console.error('Email error:', e)),
        sendWebhook(body, r, pLabel).catch(e => console.error('Webhook error:', e)),
      ]);
    }

    // Devolver SOLO el precio — sin desglose ni datos internos
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
      body: JSON.stringify({ precio: Math.round(r.precioFinal) }),
    };

  } catch (err) {
    console.error('Function error:', err);
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ error: 'Error interno' }),
    };
  }
};
